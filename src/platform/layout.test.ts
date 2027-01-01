import { describe, expect, it } from "vitest";
import {
  anchorFrom,
  GAP,
  hitRects,
  hitTest,
  PANEL,
  pickDir,
  rectOf,
  TOOLTIP,
  widgetPos,
  windowOrigin,
  WINDOW,
  WIDGET,
  type Dir,
  type Rect,
} from "./layout";

const RIGHT_DOWN: Dir = { hDir: "right", vDir: "down" };
const LEFT_UP: Dir = { hDir: "left", vDir: "up" };

function inside(inner: Rect, outer: Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

describe("窗口尺寸", () => {
  it("刚好装下详情面板，小鸡在角上", () => {
    expect(WINDOW).toEqual({ width: 332, height: 540 });
  });
});

describe("widgetPos", () => {
  it("往右 / 往下弹：贴左上角", () => {
    expect(widgetPos(RIGHT_DOWN)).toEqual({ x: 6, y: 6 });
  });

  it("往左 / 往上弹：贴右下角", () => {
    expect(widgetPos(LEFT_UP)).toEqual({ x: WINDOW.width - 6 - WIDGET.width, y: WINDOW.height - 6 - WIDGET.height });
  });
});

describe("rectOf", () => {
  it("气泡在小鸡旁边、垂直居中", () => {
    const right = rectOf("tip", RIGHT_DOWN);
    expect(right).toEqual({ x: 6 + WIDGET.width + GAP, y: 6 + (WIDGET.height - TOOLTIP.height) / 2, w: TOOLTIP.width, h: TOOLTIP.height });
    const left = rectOf("tip", { hDir: "left", vDir: "down" });
    const widget = rectOf("widget", { hDir: "left", vDir: "down" });
    expect(left.x + left.w + GAP).toBe(widget.x);
    expect(left.y).toBe(right.y);
  });

  it("面板在小鸡下方 / 上方，横向占满", () => {
    const down = rectOf("panel", RIGHT_DOWN);
    expect(down).toEqual({ x: 6, y: 6 + WIDGET.height + GAP, w: PANEL.width, h: PANEL.height });
    const up = rectOf("panel", LEFT_UP);
    const widget = rectOf("widget", LEFT_UP);
    expect(up.y + up.h + GAP).toBe(widget.y);
  });

  it("四个方向下所有块都在窗口里", () => {
    const window: Rect = { x: 0, y: 0, w: WINDOW.width, h: WINDOW.height };
    for (const hDir of ["right", "left"] as const) {
      for (const vDir of ["down", "up"] as const) {
        const dir = { hDir, vDir };
        for (const part of ["widget", "tip", "panel"] as const) {
          expect(inside(rectOf(part, dir), window)).toBe(true);
        }
      }
    }
  });
});

describe("hitRects", () => {
  it("待机只有小鸡，向外扩 PAD", () => {
    expect(hitRects("idle", RIGHT_DOWN)).toEqual([{ x: 0, y: 0, w: WIDGET.width + 12, h: WIDGET.height + 12 }]);
  });

  it("悬停 / 详情下相邻块扩出来的区域互相重叠，跨过中间的缝不会断", () => {
    const [widgetL, tipL] = hitRects("hover", { hDir: "left", vDir: "down" });
    expect(tipL.x + tipL.w).toBeGreaterThanOrEqual(widgetL.x);
    const [widgetR, tipR] = hitRects("hover", RIGHT_DOWN);
    expect(widgetR.x + widgetR.w).toBeGreaterThanOrEqual(tipR.x);
    const [, panel] = hitRects("details", RIGHT_DOWN);
    expect(widgetR.y + widgetR.h).toBeGreaterThanOrEqual(panel.y);
  });

  it("hitTest 边界含端点，缝里也算命中", () => {
    const hover = hitRects("hover", RIGHT_DOWN);
    const widget = rectOf("widget", RIGHT_DOWN);
    expect(hitTest(hover, widget.x + WIDGET.width + GAP / 2, widget.y + 10)).toBe(true);
    expect(hitTest(hover, 0, 0)).toBe(true);
    expect(hitTest(hover, WINDOW.width, WINDOW.height)).toBe(false);
  });
});

describe("pickDir", () => {
  const screen: Rect = { x: 0, y: 0, w: 1920, h: 1080 };

  it("放得下就向右 / 向下", () => {
    expect(pickDir({ x: 500, y: 300 }, 1, screen)).toEqual({ hDir: "right", vDir: "down" });
  });

  it("靠右翻到左边，靠下翻到上面，互不影响", () => {
    expect(pickDir({ x: 1920 - WINDOW.width, y: 300 }, 1, screen)).toEqual({ hDir: "right", vDir: "down" });
    expect(pickDir({ x: 1920 - WINDOW.width + 1, y: 300 }, 1, screen)).toEqual({ hDir: "left", vDir: "down" });
    expect(pickDir({ x: 500, y: 1080 - WINDOW.height + 1 }, 1, screen)).toEqual({ hDir: "right", vDir: "up" });
  });

  it("按缩放换算，并且支持非主屏的坐标系", () => {
    // 150% 下窗口宽 498 物理像素：x = 1422 刚好放得下，再往右 1px 就翻
    expect(pickDir({ x: 1422, y: 100 }, 1.5, screen)).toEqual({ hDir: "right", vDir: "down" });
    expect(pickDir({ x: 1423, y: 100 }, 1.5, screen)).toEqual({ hDir: "left", vDir: "down" });
    expect(pickDir({ x: -1500, y: 100 }, 1, { x: -1920, y: 0, w: 1920, h: 1080 })).toEqual({ hDir: "right", vDir: "down" });
  });
});

describe("windowOrigin / anchorFrom", () => {
  it("互为逆运算，四种方向都成立", () => {
    const anchor = { x: 1737, y: 133 };
    for (const hDir of ["right", "left"] as const) {
      for (const vDir of ["down", "up"] as const) {
        const dir = { hDir, vDir };
        expect(anchorFrom(windowOrigin(anchor, dir, 1), dir, 1)).toEqual(anchor);
      }
    }
  });

  it("往左 / 往上弹时窗口原点在小鸡左上方外面", () => {
    const o = windowOrigin({ x: 1737, y: 133 }, LEFT_UP, 1);
    expect(o).toEqual({ x: 1737 - (WINDOW.width - 6 - WIDGET.width), y: 133 - (WINDOW.height - 6 - WIDGET.height) });
  });
});
