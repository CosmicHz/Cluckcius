import { describe, expect, it } from "vitest";
import { cToF, dayLabel, fToC, formatTemp, hhmm, relativeTime, toCelsius } from "./format";

describe("温度换算", () => {
  it("摄氏 ↔ 华氏", () => {
    expect(cToF(0)).toBe(32);
    expect(cToF(100)).toBe(212);
    expect(cToF(-40)).toBe(-40);
    expect(fToC(32)).toBe(0);
    expect(fToC(212)).toBe(100);
    expect(fToC(-40)).toBe(-40);
  });

  it("toCelsius 按单位换算", () => {
    expect(toCelsius(15, "c")).toBe(15);
    expect(toCelsius(50, "f")).toBe(10);
    expect(toCelsius(212, "f")).toBe(100);
  });

  it("formatTemp 四舍五入", () => {
    expect(formatTemp(-3.4)).toBe("-3°");
    expect(formatTemp(-3.5)).toBe("-4°");
    expect(formatTemp(12.6)).toBe("13°");
    expect(formatTemp(-0.4)).toBe("0°");
  });
});

describe("relativeTime", () => {
  const now = Date.UTC(2026, 0, 1, 12, 0, 0);

  it("刚更新", () => {
    expect(relativeTime(now - 30_000, now)).toBe("刚刚");
  });
  it("几分钟前", () => {
    expect(relativeTime(now - 5 * 60_000, now)).toBe("5 分钟前");
  });
  it("几小时前", () => {
    expect(relativeTime(now - 2 * 3_600_000, now)).toBe("2 小时前");
  });
  it("几天前", () => {
    expect(relativeTime(now - 3 * 86_400_000, now)).toBe("3 天前");
  });
  it("未来时间（时钟漂移）按刚刚处理", () => {
    expect(relativeTime(now + 60_000, now)).toBe("刚刚");
  });
});

describe("hhmm", () => {
  it("取 ISO 本地时间的时分", () => {
    expect(hhmm("2026-01-01T14:05")).toBe("14:05");
    expect(hhmm("2026-01-01T00:00")).toBe("00:00");
  });
});

describe("dayLabel", () => {
  // 2026-01-01 是周四
  it("今天 / 明天 / 后天", () => {
    expect(dayLabel("2026-01-01", "2026-01-01")).toBe("今天");
    expect(dayLabel("2026-01-02", "2026-01-01")).toBe("明天");
    expect(dayLabel("2026-01-03", "2026-01-01")).toBe("后天");
  });
  it("更远的用周几", () => {
    expect(dayLabel("2026-01-04", "2026-01-01")).toBe("周日");
    expect(dayLabel("2026-01-05", "2026-01-01")).toBe("周一");
  });
});
