// 可灵平台 — CLI 适配器（OpenCLI 浏览器桥接）
// 通过 OpenCLI 命令操作浏览器（复用用户的 Chrome 登录态）
// 核心理念：用户已有可灵网页版登录态（Chrome Cookie），无需额外配置 API Key
//
// 接口：
//   submitTextToVideo / submitImageToVideo / pollAndDownload / fetchCreditBalance
//   isConfigured / ensureConfigured / resetLoginCheck

import { execSync } from "child_process";
import { join } from "path";
import { existsSync, mkdirSync, readdirSync, statSync, renameSync, writeFileSync, unlinkSync } from "fs";
import * as os from "os";

// ============================================================
// 常量（可按需覆盖）
// ============================================================

const DAEMON_URL = "http://localhost:19825";
const OPENCLI_CMD = process.platform === "win32" ? "npx.cmd --yes @jackwener/opencli" : "npx --yes @jackwener/opencli";
const SESSION = "kling";
const DOWNLOADS_DIR = join(os.homedir(), "Downloads");
const KLING_VIDEO_NEW = "https://klingai.com/app/video/new";
const KLING_HOME = "https://klingai.com";

// ============================================================
// OpenCLI Daemon API（直接 HTTP 调用，绕过 shell 限制）
// ============================================================

/**
 * 向 OpenCLI daemon 发送命令（HTTP POST /command）
 * 通过 JSON body 传递参数，无命令行长度限制
 */
async function daemonCommand(action: string, params: Record<string, unknown> = {}): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);

  try {
    const res = await fetch(`${DAEMON_URL}/command`, {
      method: "POST",
      headers: { "X-OpenCLI": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ id: Date.now().toString(), action, ...params }),
      signal: controller.signal,
    });
    const result = await res.json();
    if (!result.ok) throw new Error(result.error || "Daemon command failed");
    return result.data;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 在浏览器中执行 JS 代码（通过 daemon exec action）
 * 完全绕过 shell，无代码大小限制
 */
async function browserEval<T = any>(code: string, timeoutMs = 30000): Promise<T> {
  const data = await daemonCommand("exec", { code, session: SESSION, surface: "browser" });
  try {
    return typeof data === "string" ? JSON.parse(data) : data;
  } catch {
    return data as unknown as T;
  }
}

/**
 * 导航到 URL（通过 daemon navigate action）
 */
async function browserNavigate(url: string): Promise<void> {
  await daemonCommand("navigate", { url, session: SESSION, surface: "browser" });
}

/**
 * 上传文件到 input（通过 daemon set-file-input action）
 * 支持多文件一次性上传（用于首尾帧双图）
 */
async function browserUpload(selector: string, ...filePaths: string[]): Promise<void> {
  await daemonCommand("set-file-input", { selector, files: filePaths, session: SESSION, surface: "browser" });
}

/**
 * CDP 原生鼠标点击（绕过 Vue 事件系统，触发真实 DOM 事件）
 */
async function cdpClick(x: number, y: number): Promise<void> {
  await daemonCommand("cdp", {
    cdpMethod: "Input.dispatchMouseEvent",
    cdpParams: { type: "mousePressed", x, y, button: "left", clickCount: 1 },
  });
  await daemonCommand("cdp", {
    cdpMethod: "Input.dispatchMouseEvent",
    cdpParams: { type: "mouseReleased", x, y, button: "left", clickCount: 1 },
  });
}

/**
 * 在浏览器中执行 JS 并返回解析结果
 */
async function execJson<T = any>(code: string): Promise<T> {
  const data = await daemonCommand("exec", { code: `JSON.stringify(${code})`, session: SESSION, surface: "browser" });
  try { return JSON.parse(data); } catch { return data as unknown as T; }
}

/**
 * 设置视频参数：打开弹窗 → 选 720p → 拖滑块到最短时长 → 关弹窗 → 关智能分镜和音画同步
 * 全部使用 CDP 原生点击（Vue 组件需要用 CDP 触发）
 */
export async function applyVideoParams(duration: number, resolution: string): Promise<void> {
  // 1. CDP 点击设置栏左边区域打开弹窗
  const bar = await execJson<DOMRect>(`document.querySelector(".setting-collect-box").getBoundingClientRect()`);
  await cdpClick(bar.x + 100, bar.y + bar.height / 2);
  await sleep(1200);

  // 2. 拖滑块到最左（最短时长 = 3s）
  const rw = await execJson<DOMRect>(`document.querySelector(".el-slider__runway").getBoundingClientRect()`);
  await cdpClick(rw.x + 2, rw.y + rw.height / 2);
  await sleep(400);

  // 3. 选分辨率（720p）
  const r720 = await execJson<{x:number,y:number}>(`(function(){var e=Array.from(document.querySelectorAll("*")).find(el=>el.textContent.trim()==="720p"&&el.offsetParent&&el.getBoundingClientRect().top<2000);return e?{x:e.getBoundingClientRect().x+e.getBoundingClientRect().width/2,y:e.getBoundingClientRect().y+e.getBoundingClientRect().height/2}:null})()`);
  if (r720) { await cdpClick(r720.x, r720.y); await sleep(300); }

  // 4. 点击弹窗外关闭
  await cdpClick(10, 500);
  await sleep(500);

  // 5. 关闭音画同步（CDP click — 新页面默认 ON，需原生事件关掉）
  const audioSwitch = await execJson<{x:number,y:number}|null>(
    `(function(){var e=document.querySelector("[class*=setting-switch]");if(!e)return null;var r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`
  );
  if (audioSwitch) { await cdpClick(audioSwitch.x, audioSwitch.y); await sleep(200); }

  // 6. 智能分镜默认 OFF，无需操作
}

// 同步版本的回退 — 仅用于 isConfigured 等快速命令
function runOpencli(args: string, timeoutMs = 30000): string {
  const cmd = `${OPENCLI_CMD} ${args}`;
  const result = execSync(cmd, {
    timeout: timeoutMs, encoding: "utf-8",
    stdio: ["pipe", "pipe", "pipe"], input: "",
  });
  return result?.trim() || "";
}

// ============================================================
// 工具函数
// ============================================================

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 等待下载目录中出现指定前缀的新文件
 * @param prefix 文件名前缀（如 "kling_"）
 * @param timeoutMs 最长等待时间
 * @returns 文件完整路径，超时返回 null
 */
async function waitForDownload(prefix: string, timeoutMs = 90000): Promise<string | null> {
  const startTime = Date.now();

  while (Date.now() - startTime < timeoutMs) {
    try {
      const files = readdirSync(DOWNLOADS_DIR)
        .filter(
          (f) =>
            (f.startsWith(prefix) || f.includes("kling") || f.includes("Kling")) &&
            (f.endsWith(".mp4") || f.endsWith(".zip") || f.endsWith(".png") || f.endsWith(".jpg"))
        )
        .map((f) => ({
          name: f,
          path: join(DOWNLOADS_DIR, f),
          time: statSync(join(DOWNLOADS_DIR, f)).mtimeMs,
        }))
        .sort((a, b) => b.time - a.time);

      const recent = files.find((f) => Date.now() - f.time < 15000);
      if (recent) {
        await sleep(1500);
        return recent.path;
      }
    } catch {
      // 忽略异常继续重试
    }
    await sleep(3000);
  }

  return null;
}

// ============================================================
// 浏览器 Eval 脚本 — 文本生视频
// ============================================================

/**
 * 点击"添加 首尾帧图"激活图生视频模式
 */
function activateFrameModeEval(): string {
  return `(async()=>{const btns=Array.from(document.querySelectorAll('*'));const fb=btns.find(el=>{const t=(el.textContent||'').trim();return t.includes('添加')&&(t.includes('首尾帧')||t.includes('帧图'))});if(fb){fb.click();await new Promise(r=>setTimeout(r,2000));return{activated:true}}return{activated:false,error:'未找到按钮'}})()`;
}

/**
 * 设置分辨率 + 时长 + 填提示词 + 点生成（不上传图片）
 * 参数设置已通过 CDP 单独完成，此 eval 只填提示词和点击生成
 */
function buildTextOnlySubmitEval(prompt: string): string {
  const safePrompt = JSON.stringify(prompt);
  return `(async()=>{try{const p=${safePrompt};\n`
+ `const ed=document.querySelector('.ProseMirror,[contenteditable=true]');if(!ed)return JSON.stringify({error:'no editor'});ed.focus();ed.innerHTML='<p>'+p.replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</p>';ed.dispatchEvent(new InputEvent('input',{bubbles:true,composed:true}));await new Promise(r=>setTimeout(r,1500));\n`
+ `const gb=Array.from(document.querySelectorAll('button')).find(b=>{const t=(b.textContent||'').replace(/\\s+/g,'');return t.includes('生成')});if(!gb||gb.disabled)return JSON.stringify({error:'no generate btn'});gb.click();return JSON.stringify({taskId:Date.now().toString(),status:'submitted'})}catch(e){return JSON.stringify({error:e.message})}})()`;
}

// ============================================================
// 浏览器 Eval 脚本 — 状态轮询
// ============================================================

/**
 * 检查当前页面中视频生成是否完成
 * 返回 { status: "SUCCEEDED" | "RUNNING" | "FAILED" | "PENDING" }
 */
function buildStatusCheckEval(): string {
  return `(async()=>{try{const body=document.body.innerText;const hasFail=/生成失败|failed|FAILED/i.test(body);const hasDone=/生成完成|completed|SUCCEEDED/i.test(body);const hasGen=/生成中|generating|RUNNING/i.test(body);const videos=document.querySelectorAll('video[src]');const hasNewVid=Array.from(videos).some(v=>v.readyState>=2&&v.duration>0);if(hasFail)return JSON.stringify({status:'FAILED'});if(hasDone||hasNewVid)return JSON.stringify({status:'SUCCEEDED'});if(hasGen)return JSON.stringify({status:'RUNNING'});return JSON.stringify({status:'PENDING'})}catch(e){return JSON.stringify({error:e.message})}})()`;
}

// ============================================================
// 浏览器 Eval 脚本 — 触发下载
// ============================================================

/**
 * 点击下载按钮并选择"视频"选项
 */
function buildDownloadClickEval(): string {
  return `(async()=>{try{const wrappers=document.querySelectorAll('.video-container-wrapper');if(!wrappers.length)return JSON.stringify({error:'未找到视频容器'});const w=wrappers[0];const cbs=w.querySelectorAll('.control-btn');if(!cbs.length)return JSON.stringify({error:'未找到操作按钮'});const dlBtn=cbs[cbs.length-1];dlBtn.click();await new Promise(r=>setTimeout(r,800));const opts=Array.from(document.querySelectorAll('[class*="download-option"],[class*="dropdown-item"],li,div')).filter(el=>{const t=(el.textContent||'').trim();return t==='视频'||t==='Video'||t==='下载视频'});if(opts.length){opts[0].click();return JSON.stringify({status:'download_clicked'})}const allEls=Array.from(document.querySelectorAll('*'));const vidOpt=allEls.find(el=>{const t=(el.textContent||'').trim();return t==='视频'&&el.offsetParent!==null});if(vidOpt){vidOpt.click();return JSON.stringify({status:'download_clicked'})}return JSON.stringify({error:'未找到"视频"下载选项'})}catch(e){return JSON.stringify({error:e.message})}})()`;
}

// ============================================================
// 浏览器 Eval 脚本 — 积分余额
// ============================================================

/**
 * 抓取可灵网页版积分余额
 */
function buildBalanceEval(): string {
  return `(async()=>{try{const el=document.querySelector('.point-box .value');if(el){const t=el.textContent.trim();const v=parseInt(t.replace(/[,，]/g,''),10);if(!isNaN(v))return JSON.stringify({balance:v})}const sels=['[class*="points"]','[class*="credit"]','[class*="quota"]','[class*="balance"]'];for(const sel of sels){const e=document.querySelector(sel);if(!e||!e.textContent)continue;const m=e.textContent.trim().replace(/[,，]/g,'').match(/(\\d+)/);if(m){const v=parseInt(m[1],10);if(v>0)return JSON.stringify({balance:v})}}return JSON.stringify({balance:null})}catch(e){return JSON.stringify({error:e.message})}})()`;
}

// ============================================================
// 公开接口 — 视频提交
// ============================================================

/**
 * 提交文生视频任务
 * 打开可灵视频创作页，填入 prompt 并点击生成
 */
export async function submitTextToVideo(params: {
  prompt: string;
  duration?: number;
  resolution?: string;
  mode?: "std" | "pro";
}): Promise<{ taskId: string }> {
  const prompt = params.prompt?.trim();
  if (!prompt) throw new Error("prompt 不能为空");

  await browserNavigate(KLING_VIDEO_NEW);
  await sleep(8000);

  const resolution = params.resolution || "720p";
  const duration = params.duration || 5;
  await applyVideoParams(duration, resolution);

  const result = await browserEval<{ taskId?: string; error?: string }>(
    buildTextOnlySubmitEval(prompt), 30000
  );
  if (result.error) throw new Error(`提交失败: ${result.error}`);
  if (!result.taskId) throw new Error("提交失败: 未获取到任务ID");
  return { taskId: result.taskId };
}

/**
 * 图生视频（含首尾帧支持）
 * 打开可灵视频创作页，上传图片 + 填入 prompt + 点击生成
 */
export async function submitImageToVideo(params: {
  prompt: string;
  imageBase64: string;
  /** 尾帧图 base64（可选，提供则进入首尾帧模式） */
  imageTailBase64?: string;
  duration?: number;
  resolution?: string;
  mode?: "std" | "pro";
}): Promise<{ taskId: string }> {
  const prompt = params.prompt?.trim() || "";
  if (!params.imageBase64) throw new Error("imageBase64 不能为空");
  const hasTail = !!params.imageTailBase64;

  function bufFromB64(b64: string): Buffer {
    return Buffer.from(b64, "base64");
  }
  const imgBuffer = bufFromB64(params.imageBase64);
  let tailBuffer: Buffer | null = hasTail ? bufFromB64(params.imageTailBase64!) : null;

  const tmpDir = join(process.cwd(), "tmp");
  if (!existsSync(tmpDir)) mkdirSync(tmpDir, { recursive: true });
  const tmpFile = join(tmpDir, `kling_i2v_first_${Date.now()}.jpg`);
  const tmpTailFile = hasTail ? join(tmpDir, `kling_i2v_last_${Date.now()}.jpg`) : null;
  writeFileSync(tmpFile, imgBuffer);
  if (tmpTailFile && tailBuffer) writeFileSync(tmpTailFile, tailBuffer);

  try {
    await browserNavigate(KLING_VIDEO_NEW);
    await sleep(8000);

    // 点击"添加 首尾帧图"激活图片模式
    const activateResult = await browserEval<{ activated?: boolean; error?: string }>(
      activateFrameModeEval(), 15000
    );
    if (activateResult.error) throw new Error(`激活图片模式失败: ${activateResult.error}`);
    await sleep(2000);

    // 上传图片（input multiple=true，首尾帧一次性传）
    if (hasTail && tmpTailFile) {
      await browserUpload("input[type=file]", tmpFile, tmpTailFile);
    } else {
      await browserUpload("input[type=file]", tmpFile);
    }
    await sleep(3000);

    const resolution = params.resolution || "720p";
    const duration = params.duration || 5;
    await applyVideoParams(duration, resolution);

    const evalCode = buildTextOnlySubmitEval(prompt);
    const result = await browserEval<{ taskId?: string; error?: string }>(evalCode, 30000);

    if (result.error) throw new Error(`提交失败: ${result.error}`);
    if (!result.taskId) throw new Error("提交失败: 未获取到任务ID");

    return { taskId: result.taskId };
  } finally {
    try { unlinkSync(tmpFile); } catch {}
    if (tmpTailFile) try { unlinkSync(tmpTailFile); } catch {}
  }
}

// ============================================================
// 公开接口 — 轮询 + 下载
// ============================================================

/**
 * 轮询等待视频生成完成，然后触发下载
 *
 * 流程：
 *   1. 轮询页面状态（最多 5 分钟，每 15 秒一次）
 *   2. 生成完成后点击下载按钮
 *   3. 等待浏览器下载文件到 ~/Downloads
 *   4. 移动文件到目标目录
 */
export async function pollAndDownload(
  taskId: string,
  downloadDir?: string
): Promise<{
  status: "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED";
  urls?: string[];
  localPaths?: string[];
  error?: string;
}> {
  const targetDir = downloadDir || join(process.cwd(), "downloads");
  ensureDir(targetDir);

  // --- 阶段 1: 轮询等待生成完成 ---
  const MAX_POLLS = 20; // 20 * 15s = 5 分钟
  const POLL_INTERVAL = 15000;

  let finalStatus = "PENDING";

  for (let i = 0; i < MAX_POLLS; i++) {
    await sleep(POLL_INTERVAL);

    try {
      const statusCode = buildStatusCheckEval();
      const statusResult = await browserEval<{
        status?: string;
        error?: string;
      }>(statusCode, 15000);

      if (statusResult.status === "SUCCEEDED") {
        finalStatus = "SUCCEEDED";
        break;
      }
      if (statusResult.status === "FAILED") {
        return {
          status: "FAILED",
          error: statusResult.error || "视频生成失败",
        };
      }
      if (statusResult.status === "RUNNING") {
        finalStatus = "RUNNING";
        continue;
      }
      finalStatus = "PENDING";
    } catch (err: any) {
      if (i >= 3) {
        return {
          status: "FAILED",
          error: `状态检查失败: ${err.message}`,
        };
      }
    }
  }

  if (finalStatus !== "SUCCEEDED") {
    return {
      status: "FAILED",
      error: `轮询超时（${MAX_POLLS * POLL_INTERVAL / 1000}秒），视频未在预期时间内完成`,
    };
  }

  // --- 阶段 2: 触发浏览器下载 ---
  try {
    const dlEvalCode = buildDownloadClickEval();
    const dlResult = await browserEval<{ status?: string; error?: string }>(dlEvalCode, 15000);

    if (dlResult.error) {
      return {
        status: "FAILED",
        error: `下载触发失败: ${dlResult.error}`,
      };
    }
  } catch (err: any) {
    return {
      status: "FAILED",
      error: `下载触发异常: ${err.message}`,
    };
  }

  // --- 阶段 3: 等待文件出现在 Downloads 目录 ---
  const downloadedPath = await waitForDownload("kling_", 120000);

  if (!downloadedPath) {
    return {
      status: "FAILED",
      error: "下载超时：浏览器未在预期时间内完成文件下载",
    };
  }

  // --- 阶段 4: 移动文件到目标目录 ---
  try {
    const filename = downloadedPath.replace(/\\/g, "/").split("/").pop() || "kling_video.mp4";
    const destPath = join(targetDir, filename);
    renameSync(downloadedPath, destPath);

    return {
      status: "SUCCEEDED",
      localPaths: [destPath],
    };
  } catch {
    return {
      status: "SUCCEEDED",
      localPaths: [downloadedPath],
    };
  }
}

/**
 * 检查视频生成状态（单次检查，不循环）
 * 用于分阶段接入：前端轮询时每次只做一次检查
 */
export async function checkVideoStatus(): Promise<{
  status: "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED";
  error?: string;
}> {
  try {
    const statusCode = buildStatusCheckEval();
    const statusResult = await browserEval<{ status?: string; error?: string }>(statusCode, 15000);
    return {
      status: (statusResult.status as any) || "PENDING",
      error: statusResult.error,
    };
  } catch (err: any) {
    return { status: "FAILED", error: err.message };
  }
}

/**
 * 触发视频下载 + 等待文件 + 移动到目标目录
 * 前提：checkVideoStatus() 已返回 SUCCEEDED
 */
export async function downloadVideo(downloadDir?: string): Promise<{
  status: "SUCCEEDED" | "FAILED";
  urls?: string[];
  localPaths?: string[];
  error?: string;
}> {
  const targetDir = downloadDir || join(process.cwd(), "downloads");
  ensureDir(targetDir);

  try {
    const dlEvalCode = buildDownloadClickEval();
    const dlResult = await browserEval<{ status?: string; error?: string }>(dlEvalCode, 15000);
    if (dlResult.error) {
      return { status: "FAILED", error: `下载触发失败: ${dlResult.error}` };
    }
  } catch (err: any) {
    return { status: "FAILED", error: `下载触发异常: ${err.message}` };
  }

  const downloadedPath = await waitForDownload("kling_", 120000);
  if (!downloadedPath) {
    return { status: "FAILED", error: "下载超时" };
  }

  try {
    const filename = downloadedPath.replace(/\\/g, "/").split("/").pop() || "kling_video.mp4";
    const destPath = join(targetDir, filename);
    renameSync(downloadedPath, destPath);
    return { status: "SUCCEEDED", localPaths: [destPath] };
  } catch {
    return { status: "SUCCEEDED", localPaths: [downloadedPath] };
  }
}

// ============================================================
// 公开接口 — 配置检查
// ============================================================

let _configured: boolean | null = null;
let _initDone = false;
let _initPromise: Promise<void> | null = null;

/**
 * 同步检查 OpenCLI 是否可用（daemon + extension 连接状态）
 */
export function isConfigured(): boolean {
  if (_configured !== null) return _configured;

  try {
    const out = runOpencli("doctor", 10000);
    _configured = out.includes("[OK]") && (out.includes("Extension") || out.includes("Daemon"));
  } catch {
    _configured = false;
  }

  _initDone = true;
  return _configured;
}

async function initConfigureCheck(): Promise<void> {
  try {
    const out = runOpencli("doctor", 12000);
    _configured = out.includes("[OK]") && (out.includes("Extension") || out.includes("Daemon"));
  } catch {
    _configured = false;
  }
  _initDone = true;
}

export async function ensureConfigured(): Promise<boolean> {
  if (_initDone) return _configured ?? false;
  if (!_initPromise) _initPromise = initConfigureCheck();
  await _initPromise;
  return _configured ?? false;
}

export function resetLoginCheck(): void {
  _configured = null;
  _initDone = false;
  _initPromise = null;
}

// ============================================================
// 公开接口 — 积分余额
// ============================================================

/**
 * 获取可灵网页版积分余额
 * 通过 OpenCLI eval 抓取页面上的点数元素
 */
export async function fetchCreditBalance(): Promise<number | null> {
  try {
    try {
      runOpencli(`browser ${SESSION} open "${KLING_VIDEO_NEW}"`, 15000);
      await sleep(6000);
    } catch {
      // 页面可能已经打开
    }

    const evalCode = buildBalanceEval();
    const result = await browserEval<{ balance?: number | null; error?: string }>(evalCode, 15000);
    if (result.error) return null;
    return typeof result.balance === "number" ? result.balance : null;
  } catch {
    return null;
  }
}

// ============================================================
// 内部工具
// ============================================================

function ensureDir(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}
