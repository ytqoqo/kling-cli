# 可灵 CLI (Kling CLI)

通过 **OpenCLI 浏览器桥接**操控可灵 AI 网页版（klingai.com），复用用户已有的网页版会员登录态，无需额外购买 API 套餐。
目前仅支持视频生成功能，后续功能还在开发
## 前置要求

- [OpenCLI](https://github.com/jackwener/opencli) daemon + Chrome Extension 已安装并运行
- 已在 Chrome 中登录可灵网页版（klingai.com）
- Node.js >= 18

## 安装

```bash
git clone <repo-url> kling-cli
cd kling-cli
npm install
```

## OpenCLI 适配器注册

将 `opencli-adapters/` 下的文件复制到 `~/.opencli/clis/kling/` 目录：

```bash
mkdir -p ~/.opencli/clis/kling
cp opencli-adapters/* ~/.opencli/clis/kling/
```

然后通过 OpenCLI 命令使用：

```bash
# 查询余额
npx opencli kling:balance

# 生成视频
npx opencli kling:generate "你的提示词" --duration 5 --resolution 720p
```

## API 使用

```typescript
import {
  isConfigured,
  fetchCreditBalance,
  submitTextToVideo,
  submitImageToVideo,
  pollAndDownload,
  checkVideoStatus,
  downloadVideo,
  applyVideoParams,
} from "./src/cli";

// 检查 OpenCLI 环境
if (!isConfigured()) {
  console.log("请先启动 OpenCLI daemon 和 Chrome Extension");
}

// 查询余额
const balance = await fetchCreditBalance();
console.log("余额:", balance);

// 文生视频
const { taskId } = await submitTextToVideo({
  prompt: "赛博朋克城市，霓虹灯光，FPV穿越机视角",
  duration: 5,
  resolution: "720p",
});

// 轮询 + 下载（阻塞式，最多 5 分钟）
const result = await pollAndDownload(taskId);
if (result.status === "SUCCEEDED") {
  console.log("视频已下载:", result.localPaths);
}

// 或者分阶段调用（用于 HTTP API 集成）
const status = await checkVideoStatus();    // 单次状态检查
const dl = await downloadVideo("./output"); // 触发下载 + 移动文件
```

## 图生视频（含首尾帧）

```typescript
import { readFileSync } from "fs";

const firstFrame = readFileSync("./首帧.png").toString("base64");
const lastFrame  = readFileSync("./尾帧.png").toString("base64");

const { taskId } = await submitImageToVideo({
  prompt: "人物从远处走来，保持角色一致",
  imageBase64: firstFrame,
  imageTailBase64: lastFrame,
  duration: 5,
  resolution: "720p",
});

const result = await pollAndDownload(taskId);
```

## 架构

```
src/cli.ts          ← 主入口（daemon HTTP API + CDP 点击）
src/selectors.ts    ← DOM 选择器集中管理
src/browser.ts      ← Playwright 备用方案（headless 浏览器）
```

所有 Vue 3 + Element UI 组件交互通过 **CDP 原生鼠标事件**完成，JS `.click()` 无法触发 Vue 事件处理器。

详见 `docs/DEVELOPMENT.md`。

## 限制

- 仅支持视频生成（文生视频 / 图生视频 / 首尾帧），暂不支持图片生成，不支持Omni功能。
- 同一时间只能有一个任务在浏览器中运行（单页面操作）
- 依赖 OpenCLI daemon 保持运行，浏览器页面不关闭

## License

MIT
