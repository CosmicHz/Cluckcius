import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import {
  availableMonitors,
  currentMonitor,
  cursorPosition as rawCursorPosition,
  getCurrentWindow,
  LogicalSize,
  PhysicalPosition,
  primaryMonitor,
} from "@tauri-apps/api/window";
import { isTauri } from "./http";
import {
  anchorFrom,
  pickDir,
  windowOrigin,
  WINDOW,
  WIDGET,
  type Dir,
  type Layout,
  type Mode,
  type Point,
  type Rect,
} from "./layout";

/**
 * 把窗口摆到让小鸡落在 anchor（物理像素）上。
 * 只在启动和拖动后调用——切换形态不动窗口，见 layout.ts。
 */
export async function applyLayout(anchor: Point, dir: Dir, resize = false): Promise<void> {
  if (!isTauri()) return;
  const w = getCurrentWindow();
  const sf = await w.scaleFactor();
  if (resize) await w.setSize(new LogicalSize(WINDOW.width, WINDOW.height));
  const o = windowOrigin(anchor, dir, sf);
  await w.setPosition(new PhysicalPosition(o.x, o.y));
}

/** 当前小鸡左上角的屏幕坐标（物理像素） */
export async function currentAnchor(dir: Dir): Promise<Point> {
  if (!isTauri()) return { x: 0, y: 0 };
  const w = getCurrentWindow();
  const [pos, sf] = await Promise.all([w.outerPosition(), w.scaleFactor()]);
  return anchorFrom({ x: pos.x, y: pos.y }, dir, sf);
}

/** 按屏幕空间决定弹出方向。窗口尺寸是按详情面板定的，所以方向只取决于 anchor 离屏幕边缘多远 */
export async function chooseLayout(mode: Mode, anchor: Point): Promise<Layout> {
  const dir: Dir = { hDir: "right", vDir: "down" };
  if (!isTauri()) return { mode, ...dir };
  const [monitors, sf] = await Promise.all([availableMonitors(), getCurrentWindow().scaleFactor()]);
  // 以 anchor 所在的那块屏幕为准
  const mon =
    monitors.find(
      (m) =>
        anchor.x >= m.position.x &&
        anchor.x < m.position.x + m.size.width &&
        anchor.y >= m.position.y &&
        anchor.y < m.position.y + m.size.height,
    ) ?? (await currentMonitor());
  if (!mon) return { mode, ...dir };
  const screen: Rect = { x: mon.position.x, y: mon.position.y, w: mon.size.width, h: mon.size.height };
  return { mode, ...pickDir(anchor, sf, screen) };
}

/** 第一次启动：主屏幕中央 */
export async function defaultAnchor(): Promise<Point> {
  const mon = isTauri() ? await primaryMonitor() : null;
  const sf = mon?.scaleFactor ?? 1;
  const cx = (mon?.position.x ?? 0) + (mon?.size.width ?? 0) / 2;
  const cy = (mon?.position.y ?? 0) + (mon?.size.height ?? 0) / 2;
  return { x: Math.round(cx - (WIDGET.width * sf) / 2), y: Math.round(cy - (WIDGET.height * sf) / 2) };
}

/** 上次的位置至少还有 40px 留在某块屏幕里才恢复 */
export async function validateAnchor(saved: Point | null): Promise<Point | null> {
  if (!saved || !isTauri()) return null;
  const monitors = await availableMonitors();
  const ok = monitors.some(
    (m) =>
      saved.x + 40 > m.position.x &&
      saved.x < m.position.x + m.size.width - 40 &&
      saved.y + 40 > m.position.y &&
      saved.y < m.position.y + m.size.height - 40,
  );
  return ok ? saved : null;
}

/** 首帧渲染完再显示，且不抢焦点（否则每次开机会把当前窗口顶掉） */
export async function showWithoutFocus(): Promise<void> {
  if (!isTauri()) return;
  const w = getCurrentWindow();
  await w.setFocusable(false);
  await w.show();
  await w.setFocusable(true);
}

// ---- 拖动：自己按光标位移挪窗口 ----
// 不用 startDragging（系统拖动）：系统拖动不许窗口上边缘出屏，而这个窗口固定 540 高，
// 小鸡在屏幕下半部（面板朝上弹）时就拖不到 y < 414 的地方

export async function windowPosition(): Promise<Point> {
  if (!isTauri()) return { x: 0, y: 0 };
  const p = await getCurrentWindow().outerPosition();
  return { x: p.x, y: p.y };
}

/** 光标的屏幕坐标（物理像素） */
export async function cursorPosition(): Promise<Point> {
  if (!isTauri()) return { x: 0, y: 0 };
  const p = await rawCursorPosition();
  return { x: p.x, y: p.y };
}

export async function setWindowPosition(p: Point): Promise<void> {
  if (!isTauri()) return;
  await getCurrentWindow().setPosition(new PhysicalPosition(p.x, p.y));
}

const noop: UnlistenFn = () => {};

export function onWindowMoved(handler: (pos: Point) => void): Promise<UnlistenFn> {
  if (!isTauri()) return Promise.resolve(noop);
  return getCurrentWindow().onMoved(({ payload }) => handler({ x: payload.x, y: payload.y }));
}

/** 失去焦点 = 用户点到别处了 */
export function onWindowBlur(handler: () => void): Promise<UnlistenFn> {
  if (!isTauri()) return Promise.resolve(noop);
  return getCurrentWindow().onFocusChanged(({ payload }) => {
    if (!payload) handler();
  });
}

// ---- 鼠标穿透：窗口比可见内容大，光标不在可点区域里时由 Rust 让窗口对鼠标透明 ----

/** 登记当前能点到的区域（逻辑像素，相对窗口左上角）。每次调用 Rust 都会立刻重新判定一次，所以光标离开时也调它 */
export async function updateHitRects(rects: Rect[]): Promise<void> {
  if (isTauri()) await invoke("update_hit_rects", { rects });
}

/** 穿透状态下光标回到了可点区域：窗口恢复响应。这时窗口收不到 mouseenter，靠这个事件补上 */
export function onHitEnter(handler: () => void): Promise<UnlistenFn> {
  if (!isTauri()) return Promise.resolve(noop);
  return listen("hit://enter", () => handler());
}

// ---- 置顶 / 自启：Rust 侧是唯一事实来源，这里只是桥接 ----

export interface AppSettings {
  pinned: boolean;
  autostart: boolean;
}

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
