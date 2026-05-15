// 可灵网页版 — Playwright CDP 浏览器管理
// 单例模式复用浏览器实例，Cookie 持久化到 tmp/kling_cookies.json
// 注意：此文件为备用方案，主路径通过 OpenCLI daemon API（cli.ts）

import { chromium, Browser, BrowserContext, Page } from "playwright-core";
import { existsSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { LOGIN_PAGE_INDICATOR, LOGGED_IN_INDICATOR } from "./selectors";

const BASE_URL = "https://klingai.com";
const TMP_DIR = join(process.cwd(), "tmp");
const COOKIE_FILE = join(TMP_DIR, "kling_cookies.json");

const DEFAULT_TIMEOUT = 15_000;

let _browser: Browser | null = null;
let _context: BrowserContext | null = null;
let _loginChecked = false;
let _isLoggedIn = false;

function ensureTmpDir(): void {
  if (!existsSync(TMP_DIR)) {
    mkdirSync(TMP_DIR, { recursive: true });
  }
}

function cookieFileExists(): boolean {
  return existsSync(COOKIE_FILE);
}

async function saveCookies(): Promise<void> {
  if (!_context) return;
  try {
    ensureTmpDir();
    const state = await _context.storageState();
    writeFileSync(COOKIE_FILE, JSON.stringify(state), "utf-8");
  } catch {
    // Cookie 保存失败不阻塞主流程
  }
}

async function detectLoginState(page: Page): Promise<boolean> {
  try {
    const loginEl = await page.$(LOGIN_PAGE_INDICATOR);
    if (loginEl) return false;

    const loggedInEl = await page.$(LOGGED_IN_INDICATOR);
    return loggedInEl !== null;
  } catch {
    return false;
  }
}

async function ensureBrowser(): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
  if (_browser?.isConnected() && _context) {
    const page = await _context.newPage();
    return { browser: _browser, context: _context, page };
  }

  _browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
    ],
  });

  _context = await _browser.newContext({
    storageState: cookieFileExists() ? COOKIE_FILE : undefined,
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  });

  const testPage = await _context.newPage();
  try {
    await testPage.goto(BASE_URL, {
      waitUntil: "domcontentloaded",
      timeout: DEFAULT_TIMEOUT,
    });
    _isLoggedIn = await detectLoginState(testPage);
  } catch {
    _isLoggedIn = false;
  } finally {
    await testPage.close().catch(() => {});
  }
  _loginChecked = true;

  const page = await _context.newPage();
  return { browser: _browser, context: _context, page };
}

async function closeBrowser(): Promise<void> {
  if (_context) {
    await _context.close().catch(() => {});
    _context = null;
  }
  if (_browser) {
    await _browser.close().catch(() => {});
    _browser = null;
  }
  _loginChecked = false;
  _isLoggedIn = false;
}

export {
  ensureBrowser,
  saveCookies,
  detectLoginState,
  closeBrowser,
  cookieFileExists,
  BASE_URL,
  DEFAULT_TIMEOUT,
};
