import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import {
  availableMonitors,
  currentMonitor,
  getCurrentWindow,
  LogicalSize,
  PhysicalPosition,
  primaryMonitor,
} from "@tauri-apps/api/window";
import { isTauri } from "./http";

/**
 * 三种形态（尺寸均为逻辑像素）：
 *   idle     待机：只有温度计 + 小鸡，窗口透明无边框
 *   hover    悬停：小鸡旁边多一个气泡（温度 / 体感 / 地点）
 *   details  点击：小鸡下方多一个详情面板
 * 所有形态都以"小鸡左上角"（anchor）为锚点，弹出层按屏幕空间决定往哪边展开。
 */
export const PAD = 6;
export const GAP = 8;
export const WIDGET = { width: 128, height: 120 };
export const TOOLTIP = { width: 170, height: 66 };
export const PANEL = { width: 320, height: 400 };

export type Mode = "idle" | "hover" | "details";
export type HDir = "right" | "left";
export type VDir = "down" | "up";

export interface Layout {
  mode: Mode;
  /** 水平弹出方向；idle 下无所谓 */
  hDir: HDir;
  /** 垂直弹出方向；idle / hover 下无所谓 */
  vDir: VDir;
}

export interface Point {
  x: number;
  y: number;
}

export const IDLE_LAYOUT: Layout = { mode: "idle", hDir: "right", vDir: "down" };

export function windowSize(mode: Mode): { width: number; height: number } {
  const idle = { width: WIDGET.width + PAD * 2, height: WIDGET.height + PAD * 2 };
  switch (mode) {
    case "idle":
      return idle;
    case "hover":
      return { width: idle.width + GAP + TOOLTIP.width, height: idle.height };
    case "details":
      return {
        width: Math.max(idle.width, PANEL.width + PAD * 2),
        height: idle.height + GAP + PANEL.height,
      };
  }
}

/** 小鸡左上角在窗口内的偏移 */
export function widgetOffset(layout: Layout): Point {
  const size = windowSize(layout.mode);
  return {
    x: layout.hDir === "right" ? PAD : size.width - PAD - WIDGET.width,
    y: layout.vDir === "down" ? PAD : size.height - PAD - WIDGET.height,
  };
}

/** 把窗口摆成指定形态，保持小鸡在屏幕上的位置（anchor，物理像素）不动 */
export async function applyLayout(anchor: Point, layout: Layout): Promise<void> {
  if (!isTauri()) return;
  const w = getCurrentWindow();
  const size = windowSize(layout.mode);
  const off = widgetOffset(layout);
  const sf = await w.scaleFactor();
  await w.setSize(new LogicalSize(size.width, size.height));
  await w.setPosition(
    new PhysicalPosition(anchor.x - Math.round(off.x * sf), anchor.y - Math.round(off.y * sf)),
  );
}

/** 当前小鸡左上角的屏幕坐标 */
export async function currentAnchor(layout: Layout): Promise<Point> {
  if (!isTauri()) return { x: 0, y: 0 };
  const w = getCurrentWindow();
  const [pos, sf] = await Promise.all([w.outerPosition(), w.scaleFactor()]);
  const off = widgetOffset(layout);
  return { x: pos.x + Math.round(off.x * sf), y: pos.y + Math.round(off.y * sf) };
}

/** 按屏幕空间决定弹出方向：放得下就向右 / 向下，放不下翻到另一边 */
export async function chooseLayout(mode: Mode, anchor: Point): Promise<Layout> {
  const layout: Layout = { mode, hDir: "right", vDir: "down" };
  if (!isTauri()) return layout;
  const [mon, sf] = await Promise.all([currentMonitor(), getCurrentWindow().scaleFactor()]);
  if (!mon) return layout;
  const size = windowSize(mode);
  const phys = (v: number) => Math.round(v * sf);
  layout.hDir = anchor.x + phys(size.width) <= mon.position.x + mon.size.width ? "right" : "left";
  layout.vDir = anchor.y + phys(size.height) <= mon.position.y + mon.size.height ? "down" : "up";
  return layout;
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

export async function startDragging(): Promise<void> {
  if (isTauri()) await getCurrentWindow().startDragging();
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
