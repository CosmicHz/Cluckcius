import { describe, expect, it } from "vitest";
import { THERMO_MAX, THERMO_MIN, thermoLevel } from "./Thermometer";

describe("thermoLevel", () => {
  it("刻度两端是 0 和 1", () => {
    expect(thermoLevel(THERMO_MIN)).toBe(0);
    expect(thermoLevel(THERMO_MAX)).toBe(1);
  });

  it("中点是 0.5", () => {
    expect(thermoLevel((THERMO_MIN + THERMO_MAX) / 2)).toBeCloseTo(0.5);
  });

  it("超出刻度范围夹到两端", () => {
    expect(thermoLevel(-35)).toBe(0);
    expect(thermoLevel(48)).toBe(1);
  });

  it("非法值当作最低", () => {
    expect(thermoLevel(NaN)).toBe(0);
    expect(thermoLevel(Infinity)).toBe(1);
    expect(thermoLevel(-Infinity)).toBe(0);
  });

  it("单调递增", () => {
    let prev = -1;
    for (let t = -20; t <= 40; t += 5) {
      const l = thermoLevel(t);
      expect(l).toBeGreaterThan(prev);
      prev = l;
    }
  });
});
