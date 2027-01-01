import { describe, expect, it } from "vitest";
import { scaleLinearly, smoothPath } from "./geometry";

describe("smoothPath", () => {
  it("空数组 / 单点", () => {
    expect(smoothPath([])).toBe("");
    expect(smoothPath([{ x: 1, y: 2 }])).toBe("M1,2");
  });

  it("两点之间是一段三次贝塞尔", () => {
    const d = smoothPath([
      { x: 0, y: 0 },
      { x: 6, y: 0 },
    ]);
    expect(d).toBe("M0,0 C1,0 5,0 6,0");
  });

  it("结果只包含合法的 M/C 指令和数字", () => {
    const d = smoothPath([
      { x: 0, y: 10.333 },
      { x: 10, y: 5 },
      { x: 20, y: 8 },
      { x: 30, y: 2 },
    ]);
    // 形如 M0,10.33 C1.67,9.44 6.67,5.39 10,5 C...（每段 C 后跟三对坐标）
    expect(d).toMatch(
      /^M-?[\d.]+,-?[\d.]+( C-?[\d.]+,-?[\d.]+ -?[\d.]+,-?[\d.]+ -?[\d.]+,-?[\d.]+)*$/,
    );
    // 四个点 → 三段
    expect(d.match(/ C/g)).toHaveLength(3);
    // 保留两位小数
    expect(d.startsWith("M0,10.33")).toBe(true);
  });
});

describe("scaleLinearly", () => {
  it("线性映射", () => {
    expect(scaleLinearly(5, 0, 10, 0, 100)).toBe(50);
    expect(scaleLinearly(0, 0, 10, 100, 200)).toBe(100);
    expect(scaleLinearly(10, 0, 10, 100, 200)).toBe(200);
  });

  it("输入范围为零时落在输出中点", () => {
    expect(scaleLinearly(7, 7, 7, 0, 100)).toBe(50);
  });

  it("输出可以反向（温度越高 y 越小）", () => {
    expect(scaleLinearly(10, 0, 10, 80, 20)).toBe(20);
  });
});
