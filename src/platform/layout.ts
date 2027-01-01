/**
 * 三种形态的布局（均为逻辑像素）：
 *   idle     待机：只有温度计 + 小鸡
 *   hover    悬停：小鸡旁边多一个气泡（温度 / 体感 / 地点）
 *   details  点击：小鸡下方多一个详情面板
 *
 * 窗口固定就是 WINDOW 这么大（刚好装下详情面板），三种形态只改 DOM、不动窗口。
 * 以前每种形态一个窗口尺寸，切换时要挪窗口原点；WebView2 在窗口移动后会把上一帧画面钉在新原点上
 * 多显示一两帧，弹出层往左 / 往上翻的时候小鸡就会错位、被挤一下。不动窗口就没有这个问题。
 * 代价是窗口比可见内容大得多，多出来的透明区域靠"光标不在可点区域里就对鼠标透明"处理（见 lib.rs）。
 *
 * 所有形态都以"小鸡左上角"（anchor，物理像素）为锚点；弹出方向按屏幕空间决定，小鸡贴在窗口对应的角上。
 */
export const PAD = 6;
export const GAP = 8;
export const WIDGET = { width: 128, height: 120 };
export const TOOLTIP = { width: 170, height: 66 };
export const PANEL = { width: 320, height: 400 };

/** 窗口尺寸：改这里的任何常量都要同步 src-tauri/tauri.conf.json 的初始尺寸 */
export const WINDOW = {
  width: PANEL.width + PAD * 2,
  height: WIDGET.height + PAD * 2 + GAP + PANEL.height,
};

export type Mode = "idle" | "hover" | "details";
export type HDir = "right" | "left";
export type VDir = "down" | "up";
export type Part = "widget" | "tip" | "panel";

/** 弹出方向：往右 / 往下放不下就翻到另一边，小鸡随之贴到窗口对应的角 */
export interface Dir {
  hDir: HDir;
  vDir: VDir;
}

export interface Layout extends Dir {
  mode: Mode;
}

export interface Point {
  x: number;
  y: number;
}

/** 相对窗口左上角的矩形，逻辑像素 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const IDLE_LAYOUT: Layout = { mode: "idle", hDir: "right", vDir: "down" };

/** 小鸡左上角在窗口里的位置 */
export function widgetPos(dir: Dir): Point {
  return {
    x: dir.hDir === "right" ? PAD : WINDOW.width - PAD - WIDGET.width,
    y: dir.vDir === "down" ? PAD : WINDOW.height - PAD - WIDGET.height,
  };
}

/** 小鸡 / 气泡 / 面板在窗口里的矩形 */
export function rectOf(part: Part, dir: Dir): Rect {
  const wp = widgetPos(dir);
  switch (part) {
    case "widget":
      return { x: wp.x, y: wp.y, w: WIDGET.width, h: WIDGET.height };
    case "tip":
      return {
        x: dir.hDir === "right" ? wp.x + WIDGET.width + GAP : wp.x - GAP - TOOLTIP.width,
        y: wp.y + (WIDGET.height - TOOLTIP.height) / 2,
        w: TOOLTIP.width,
        h: TOOLTIP.height,
      };
    case "panel":
      return {
        x: PAD,
        y: dir.vDir === "down" ? wp.y + WIDGET.height + GAP : wp.y - GAP - PANEL.height,
        w: PANEL.width,
        h: PANEL.height,
      };
  }
}

/** 某形态下能点到的区域：每个可见块向外扩 PAD，块与块之间的缝也算，鼠标从小鸡挪到气泡上不会断 */
export function hitRects(mode: Mode, dir: Dir): Rect[] {
  const parts: Part[] = mode === "idle" ? ["widget"] : mode === "hover" ? ["widget", "tip"] : ["widget", "panel"];
  return parts.map((part) => {
    const r = rectOf(part, dir);
    return { x: r.x - PAD, y: r.y - PAD, w: r.w + PAD * 2, h: r.h + PAD * 2 };
  });
}

export function hitTest(rects: Rect[], x: number, y: number): boolean {
  return rects.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
}

/** 按屏幕空间选弹出方向：放得下就向右 / 向下，放不下翻到另一边（screen 为显示器范围，物理像素） */
export function pickDir(anchor: Point, sf: number, screen: Rect): Dir {
  const phys = (v: number) => Math.round(v * sf);
  return {
    hDir: anchor.x + phys(WINDOW.width) <= screen.x + screen.w ? "right" : "left",
    vDir: anchor.y + phys(WINDOW.height) <= screen.y + screen.h ? "down" : "up",
  };
}

/** 窗口左上角该放哪（物理像素），小鸡才会落在屏幕上的 anchor */
export function windowOrigin(anchor: Point, dir: Dir, sf: number): Point {
  const wp = widgetPos(dir);
  return { x: anchor.x - Math.round(wp.x * sf), y: anchor.y - Math.round(wp.y * sf) };
}

/** 从窗口左上角（物理像素）反推小鸡位置 */
export function anchorFrom(origin: Point, dir: Dir, sf: number): Point {
  const wp = widgetPos(dir);
  return { x: origin.x + Math.round(wp.x * sf), y: origin.y + Math.round(wp.y * sf) };
}
