import { describe, expect, it } from "vitest";
import { iconFor, wmo } from "./wmoCodes";

describe("wmo", () => {
  it("常见天气码映射到中文", () => {
    expect(wmo(0).label).toBe("晴");
    expect(wmo(3).label).toBe("阴");
    expect(wmo(63).label).toBe("中雨");
    expect(wmo(73).label).toBe("中雪");
    expect(wmo(95).label).toBe("雷暴");
  });

  it("雨雪码带降水类型", () => {
    expect(wmo(61).precip).toBe("rain");
    expect(wmo(81).precip).toBe("rain");
    expect(wmo(71).precip).toBe("snow");
    expect(wmo(86).precip).toBe("snow");
    expect(wmo(0).precip).toBe("none");
    expect(wmo(3).precip).toBe("none");
  });

  it("未知码回退而不是崩溃", () => {
    expect(wmo(12345).label).toBe("未知");
    expect(wmo(-1).precip).toBe("none");
  });
});

describe("iconFor", () => {
  it("晴天按昼夜区分", () => {
    expect(iconFor(0, true)).toBe("clear");
    expect(iconFor(0, false)).toBe("clear-night");
    expect(iconFor(1, false)).toBe("clear-night");
  });

  it("非晴天不受昼夜影响", () => {
    expect(iconFor(3, false)).toBe("cloudy");
    expect(iconFor(61, true)).toBe("rain");
  });
});
