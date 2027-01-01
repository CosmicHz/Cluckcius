import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import {
  availableMonitors,
  getCurrentWindow,
  LogicalSize,
  PhysicalPosition,
  type Monitor,
  type PhysicalPosition as Position,
} from "@tauri-apps/api/window";
import { isTauri } from "./http";

/**
 * 窗口尺寸（逻辑像素）。卡片四周留 12px 透明边给 CSS 阴影，
 * 卡片本身的尺寸 = 窗口尺寸 - 24。tauri.conf.json 里的初始尺寸要与 COMPACT_SIZE 一致。
 */
export const COMPACT_SIZE = { width: 330, height: 190 };
export const EXPANDED_SIZE = { width: 360, height: 540 };
/** 卡片阴影过渡时长，要和 app.css 里的 transition 对上 */
export const COLLAPSE_ANIMATION_MS = 220;

export interface AppSettings {
  pinned: boolean;
  autostart: boolean;
}

const noop: UnlistenFn = () => {};
const win = () => getCurrentWindow();

/** 首帧渲染完再显示，且不抢焦点（否则每次开机会把当前窗口顶掉） */
export async function showWithoutFocus(): Promise<void> {
  if (!isTauri()) return;
  const w = win();
  await w.setFocusable(false);
  await w.show();
  await w.setFocusable(true);
}

export async function setSize(size: { width: number; height: number }): Promise<void> {
  if (!isTauri()) return;
  await win().setSize(new LogicalSize(size.width, size.height));
  await keepOnScreen();
}

/** 启动时恢复上次的位置；如果那块屏幕已经不在了就保持默认居中 */
export async function restorePosition(saved: { x: number; y: number } | null): Promise<void> {
  if (!isTauri() || !saved) return;
  const monitors = await availableMonitors();
  // 要求窗口左上角往右下各 60px 都落在某块屏幕内
  const visible = monitors.some(
    (m) =>
      saved.x + 60 > m.position.x &&
      saved.x < m.position.x + m.size.width - 60 &&
      saved.y + 60 > m.position.y &&
      saved.y < m.position.y + m.size.height - 60,
  );
  if (visible) await win().setPosition(new PhysicalPosition(saved.x, saved.y));
}

/** 窗口拖出屏幕、或展开后超出屏幕时拉回来 */
export async function keepOnScreen(): Promise<void> {
  if (!isTauri()) return;
  const w = win();
  const [pos, size, monitors] = await Promise.all([
    w.outerPosition(),
    w.outerSize(),
    availableMonitors(),
  ]);
  const monitor = pickMonitor(monitors, pos);
  if (!monitor) return;
  const minX = monitor.position.x;
  const minY = monitor.position.y;
  const maxX = Math.max(minX, minX + monitor.size.width - size.width);
  const maxY = Math.max(minY, minY + monitor.size.height - size.height);
  const x = clamp(pos.x, minX, maxX);
  const y = clamp(pos.y, minY, maxY);
  if (x !== pos.x || y !== pos.y) await w.setPosition(new PhysicalPosition(x, y));
}

function pickMonitor(monitors: Monitor[], pos: Position): Monitor | null {
  if (monitors.length === 0) return null;
  const hit = monitors.find(
    (m) =>
      pos.x >= m.position.x &&
      pos.x < m.position.x + m.size.width &&
      pos.y >= m.position.y &&
      pos.y < m.position.y + m.size.height,
  );
  if (hit) return hit;
  // 不在任何屏幕内：取中心离窗口最近的
  return monitors.reduce((best, m) => {
    const d = (mm: Monitor) =>
      Math.hypot(mm.position.x + mm.size.width / 2 - pos.x, mm.position.y + mm.size.height / 2 - pos.y);
    return d(m) < d(best) ? m : best;
  });
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function onWindowMoved(handler: (pos: { x: number; y: number }) => void): Promise<UnlistenFn> {
  if (!isTauri()) return Promise.resolve(noop);
  return win().onMoved(({ payload }) => handler({ x: payload.x, y: payload.y }));
}

// ---- 置顶 / 自启：Rust 侧是唯一事实来源，这里只是桥接 ----

export async function getSettings(): Promise<AppSettings> {
  return isTauri() ? invoke<AppSettings>("get_settings") : { pinned: true, autostart: false };
}

export async function setPinned(value: boolean): Promise<void> {
  if (isTauri()) await invoke("set_pinned", { value });
}

export async function setAutostart(value: boolean): Promise<void> {
  if (isTauri()) await invoke("set_autostart", { value });
}

export function onSettingsChanged(handler: (s: AppSettings) => void): Promise<UnlistenFn> {
  if (!isTauri()) return Promise.resolve(noop);
  return listen<AppSettings>("settings://changed", (e) => handler(e.payload));
}

export function onTrayRefresh(handler: () => void): Promise<UnlistenFn> {
  if (!isTauri()) return Promise.resolve(noop);
  return listen("tray://refresh", () => handler());
}
