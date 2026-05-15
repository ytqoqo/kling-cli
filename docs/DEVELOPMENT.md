# 可灵 CLI 工具开发手册

> 2026-05-15 | 完整记录可灵 CLI 开发经验

---

## 一、架构总览

```
调用方 (API routes / scripts)
    │
    ▼
src/cli.ts                              ← 主入口
    │
    ├─ fetchCreditBalance()            → daemon exec
    ├─ submitTextToVideo()             → daemon navigate + cdp + exec
    ├─ submitImageToVideo()            → daemon navigate + set-file-input + cdp + exec
    ├─ pollAndDownload()               → daemon exec（轮询）+ cdp click（下载）
    ├─ checkVideoStatus()              → 单次状态检查
    ├─ downloadVideo()                 → 下载 + 移动文件
    ├─ applyVideoParams()              → 纯 CDP 操作（设置分辨率/时长/开关）
    ├─ isConfigured()                  → npx opencli doctor
    └─ ensureConfigured() / resetLoginCheck()
            │
            ▼
    OpenCLI Daemon (localhost:19825)
    ┌─────────────────────────────────────────┐
    │ POST /command  { action, ...params }    │
    │                                          │
    │ Actions:                                 │
    │   exec       → 在浏览器中执行 JS         │
    │   cdp        → Chrome DevTools Protocol  │
    │   navigate   → 导航到 URL               │
    │   set-file-input → 上传文件到 input      │
    │   screenshot → 截图                      │
    └─────────────────────────────────────────┘
            │
            ▼
    Chrome Extension (OpenCLI Bridge)
    ┌─────────────────────────────────────────┐
    │ 复用用户 Chrome 登录态                  │
    │ 无需管理 Cookie / Token                 │
    │ CDP 协议操控浏览器                      │
    └─────────────────────────────────────────┘
```

**核心设计**：不自己管理浏览器，全部通过 OpenCLI daemon API 操控用户的 Chrome。

---

## 二、关键教训

### 2.1 Vue 组件必须用 CDP 原生点击

**问题**：Kling 使用 Vue 3 + Element UI，JS 的 `.click()` 和 `.dispatchEvent()` 无法触发 Vue 的事件处理器。

**解决**：通过 OpenCLI daemon 的 CDP action 发送原生鼠标事件：
```typescript
await daemonCommand("cdp", {
  cdpMethod: "Input.dispatchMouseEvent",
  cdpParams: { type: "mousePressed", x, y, button: "left", clickCount: 1 },
});
await daemonCommand("cdp", {
  cdpMethod: "Input.dispatchMouseEvent",
  cdpParams: { type: "mouseReleased", x, y, button: "left", clickCount: 1 },
});
```

### 2.2 弹窗内容定位要精确

- 弹窗内容元素可能有多个副本（一个在 `display:none` 占位，一个在弹出位置）
- 用 `offsetParent !== null` + `getBoundingClientRect().top < 2000` 过滤可见元素

### 2.3 设置栏点击位置有讲究

设置栏右边是音画同步开关，左边才是分辨率/时长。点击左边 100px 处：`bar.x + 100`

### 2.4 弹窗内操作顺序重要

选分辨率会关闭弹窗，所以必须**先调滑块，再选分辨率**。

### 2.5 音画同步开关在弹窗外

位置在设置栏内部，弹窗关闭后用 CDP 点击。

### 2.6 智能分镜默认状态

新页面默认 OFF，无需操作。

### 2.7 积分读取要用精确选择器

读 `.price` 元素，不要读整个按钮的 `textContent`。

### 2.8 大文件上传

base64 → 临时文件 → daemon `set-file-input` action，支持多文件一次性上传。

### 2.9 Windows 命令行限制

`execSync` 走 `cmd.exe`，有 32KB 命令行限制。用 daemon HTTP API（JSON body）绕过。

---

## 三、daemon API 使用方法

### 基础请求格式

```typescript
const DAEMON = "http://localhost:19825";

async function daemonCommand(action: string, params: Record<string, unknown> = {}) {
  const res = await fetch(`${DAEMON}/command`, {
    method: "POST",
    headers: { "X-OpenCLI": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ id: Date.now().toString(), action, session: "kling", surface: "browser", ...params }),
  });
  const result = await res.json();
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
```

### 常用 Action

| Action | 用途 | 参数 |
|--------|------|------|
| `exec` | 在浏览器中执行 JS | `{ code: "javascript..." }` |
| `cdp` | 发送 CDP 命令 | `{ cdpMethod: "Input.dispatchMouseEvent", cdpParams: { type, x, y, button, clickCount } }` |
| `navigate` | 导航到 URL | `{ url: "https://..." }` |
| `set-file-input` | 上传文件 | `{ selector: "input[type=file]", files: ["/path/to/file"] }` |
| `screenshot` | 截图 | `{ format: "jpeg", quality: 60 }` |

---

## 四、可灵页面 DOM 参考

### 设置相关

| 用途 | 选择器 | 说明 |
|------|--------|------|
| 设置栏 | `.setting-collect-box` | 点击左边 100px 打开弹窗 |
| 分辨率 720p | `textContent === "720p"` + `offsetParent` | 弹窗内 |
| 时长滑块 | `.el-slider__runway` | 弹窗内，点击左边缘 = 3s |
| 当前时长 | `.el-slider__bar` 的 style | `width: 0%` = 3s |
| 音画同步 | `[class*=setting-switch]` | 弹窗外，CDP 点击切换 |
| 智能分镜 | `.storyboard-btn` | 弹窗外，新页面默认 OFF |

### 输入和生成

| 用途 | 选择器 | 说明 |
|------|--------|------|
| 提示词编辑器 | `.tiptap.ProseMirror` 或 `[contenteditable=true]` | TipTap 富文本编辑器 |
| 生成按钮 | `button` 中 `textContent` 包含 "生成" | `.price` 子元素读取积分 |
| 文件输入 | `input[type=file]` | multiple，用于上传图片 |
| 首尾帧模式 | `textContent` 包含 "添加"+"帧图" | 点击激活 |

### 余额和下载

| 用途 | 选择器 | 说明 |
|------|--------|------|
| 点数余额 | `.point-box .value` | 在 app 页面可见 |
| 积分消耗 | `.price` | 生成按钮内 |
| 下载按钮 | `.video-container-wrapper .control-btn:last-child` | 视频卡片右下角 |

### 状态检测

| 状态 | 页面文本 |
|------|---------|
| 生成中 | `"生成中"` |
| 完成 | `"生成完成"` |
| 失败 | `"生成失败"` |

---

## 五、故障排查清单

| 症状 | 可能原因 | 检查方法 |
|------|---------|---------|
| CDP 点击无反应 | 坐标错误 | 检查 getBoundingClientRect 返回值 |
| daemon 命令超时 | daemon 进程挂了 | `npx opencli daemon status` |
| 弹窗不打开 | 点击了错误位置 | 设置栏要点左边(~100px) |
| 滑块不变 | 弹窗已关闭 | 必须先调滑块再选分辨率 |
| set-file-input 失败 | 选择器匹配多个元素 | 用更精确的选择器 |
| 检测状态不准确 | 用 className 判断 | 改用 body.innerText 文本匹配 |
| ENAMETOOLONG | 走了 shell | 改用 daemon HTTP API |
| 积分显示错误 | 读了整个按钮的 textContent | 读 `.price` 子元素 |
