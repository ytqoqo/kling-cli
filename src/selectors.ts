// 可灵网页版 — DOM 选择器常量
// 集中管理页面元素定位，网页版改版时改此处即可

// ============================================================
// 编辑器（TipTap ProseMirror）
// ============================================================

/** TipTap 富文本编辑器主选择器 */
export const EDITOR_SELECTOR = ".tiptap.ProseMirror, .ProseMirror, [contenteditable=true]";

/** 编辑器备选选择器 */
export const EDITOR_FALLBACK = "[contenteditable=true]";

// ============================================================
// 生成按钮
// ============================================================

/** 生成按钮 — 按文本内容匹配 */
export const GENERATE_BUTTON_TEXT = ["生成", "Generate"] as const;

// ============================================================
// 视频结果
// ============================================================

/** 视频容器包装器 */
export const VIDEO_CONTAINER_SELECTOR = ".video-container-wrapper";

/** 视频元素 */
export const VIDEO_ELEMENT_SELECTOR = "video";

/** 生成中状态元素 */
export const GENERATING_INDICATOR = "[class*='generating'], [class*='loading'], [class*='progress'], [class*='pending']";

/** 生成失败状态元素 */
export const FAILED_INDICATOR = "[class*='error'], [class*='fail'], [class*='failed']";

// ============================================================
// 下载按钮
// ============================================================

/** 下载按钮策略：找第一个视频容器中最后一个 control-btn */
export const DOWNLOAD_BUTTON_STRATEGY = "first .video-container-wrapper .control-btn:last-child";

/** 下载选项 — "视频" */
export const DOWNLOAD_VIDEO_OPTION_TEXT = ["视频", "Video", "下载视频"] as const;

// ============================================================
// 文件上传（图生视频）
// ============================================================

/** 图片上传 input */
export const IMAGE_UPLOAD_INPUT = "input[type='file']";

/** 上传图片预览 */
export const IMAGE_PREVIEW = "[class*='preview'] img";

// ============================================================
// Playwright CDP 模式兼容
// ============================================================

/** 点数/余额 */
export const POINTS_SELECTOR = "[class*='points'], [class*='credit'], [class*='quota'], [class*='balance'], [class*='remain'], [class*='beans']";

/** 登录页检测 */
export const LOGIN_PAGE_INDICATOR = "input[type='password'], [class*='login'], [class*='Login']";

/** 用户已登录标识 */
export const LOGGED_IN_INDICATOR = "[class*='avatar'], [class*='user'], [class*='User'], [class*='member'], [class*='profile']";

// ============================================================
// 任务管理
// ============================================================

export const TASK_LIST_SELECTOR = "[class*='task-list'], [class*='history']";
export const TASK_STATUS_SELECTOR = "[class*='status']";
export const DOWNLOAD_BUTTON = "button:has-text('下载')";

// ============================================================
// 模型 & 配置
// ============================================================

/** 模型名（基于 klingai 官方命名） */
export const MODELS = {
  V3: "kling-v3",
  V3_OMNI: "kling-v3-omni",
  V2_6: "kling-v2-6",
  VIDEO_O1: "kling-video-o1",
  IMAGE_O1: "kling-image-o1",
} as const;

/** 分辨率 */
export const RESOLUTIONS = {
  STD: "std",
  PRO: "pro",
} as const;

/** 时长（秒） */
export const DURATIONS = [5, 10] as const;
