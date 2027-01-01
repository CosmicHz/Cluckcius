import { describe, expect, it } from "vitest";
import { isChickenState, resolveState, stateFromCelsius, stateInfo, STATE_INFO } from "./states";

describe("stateFromCelsius", () => {
  it.each([
    [-40, "frozen"],
    [-5, "frozen"],
    [-4.9, "freezing"],
    [0, "freezing"],
    [5, "freezing"],
    [5.1, "chilly"],
    [15, "chilly"],
    [15.1, "comfy"],
    [20, "comfy"],
    [25, "comfy"],
    [25.1, "hot"],
    [32, "hot"],
    [32.1, "roasted"],
    [45, "roasted"],
  ] as const)("%s°C → %s", (celsius, expected) => {
    expect(stateFromCelsius(celsius)).toBe(expected);
  });
});

describe("STATE_INFO", () => {
  it("每个状态都有文案、描述和十六进制强调色", () => {
    for (const id of Object.keys(STATE_INFO) as (keyof typeof STATE_INFO)[]) {
      const info = stateInfo(id);
      expect(info.id).toBe(id);
      expect(info.label.length).toBeGreaterThan(0);
      expect(info.mood.length).toBeGreaterThan(0);
      expect(info.accent).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it("冻鸡是招牌状态", () => {
    expect(stateInfo("freezing").label).toBe("冻鸡");
  });
});

describe("resolveState", () => {
  it("没锁定就按温度", () => {
    expect(resolveState(null, 30)).toBe("hot");
    expect(resolveState(undefined, -10)).toBe("frozen");
  });

  it("锁定了就一直是那个状态，不管多少度", () => {
    expect(resolveState("roasted", -10)).toBe("roasted");
    expect(resolveState("frozen", 40)).toBe("frozen");
  });
});

describe("isChickenState", () => {
  it("六个状态都算", () => {
    for (const id of Object.keys(STATE_INFO)) expect(isChickenState(id)).toBe(true);
  });

  it("别的都不算，包括原型上的属性名", () => {
    for (const bad of [null, undefined, 1, "", "hot ", "toString", "constructor"]) {
      expect(isChickenState(bad)).toBe(false);
    }
  });
});
