import { describe, expect, it } from "vitest";
import type { Place, Unit } from "./types";
import { buildForecastUrl, HOURLY_COUNT, normalize, truncateToHour } from "./openMeteo";

const place: Place = { name: "北京", latitude: 39.9042, longitude: 116.4074 };

/** 两天逐小时数据，当前时间在第一天 14:15 */
function fixture() {
  const pad = (n: number) => String(n).padStart(2, "0");
  const times: string[] = [];
  for (const day of [1, 2]) {
    for (let h = 0; h < 24; h++) times.push(`2026-01-${pad(day)}T${pad(h)}:00`);
  }
  return {
    timezone: "Asia/Shanghai",
    current: {
      time: "2026-01-01T14:15",
      temperature_2m: -3.1,
      relative_humidity_2m: 72,
      apparent_temperature: -7.2,
      is_day: 1,
      precipitation: 0.0,
      weather_code: 71,
      wind_speed_10m: 12.3,
    },
    hourly: {
      time: times,
      temperature_2m: times.map((_, i) => i - 20),
      weather_code: times.map((_, i) => (i % 2 === 0 ? 3 : 61)),
      precipitation_probability: times.map((_, i) => (i % 3 === 0 ? null : i)),
    },
    daily: {
      time: ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05", "2026-01-06"],
      weather_code: [0, 1, 2, 3, 61, 71],
      temperature_2m_max: [1, 2, 3, 4, 5, 6],
      temperature_2m_min: [-8, null, -6, -5, -4, -3],
    },
  };
}

describe("buildForecastUrl", () => {
  it("带齐必需参数", () => {
    const url = new URL(buildForecastUrl(place, "c"));
    expect(url.origin + url.pathname).toBe("https://api.open-meteo.com/v1/forecast");
    expect(url.searchParams.get("latitude")).toBe("39.9042");
    expect(url.searchParams.get("longitude")).toBe("116.4074");
    expect(url.searchParams.get("timezone")).toBe("auto");
    expect(url.searchParams.get("forecast_days")).toBe("6");
    expect(url.searchParams.get("current")).toContain("apparent_temperature");
    expect(url.searchParams.get("hourly")).toContain("temperature_2m");
    expect(url.searchParams.get("daily")).toContain("temperature_2m_max");
  });

  it.each([
    ["c", null],
    ["f", "fahrenheit"],
  ] as const)("单位 %s → temperature_unit=%s", (unit: Unit, expected) => {
    const url = new URL(buildForecastUrl(place, unit));
    expect(url.searchParams.get("temperature_unit")).toBe(expected);
  });
});

describe("truncateToHour", () => {
  it("截到整点", () => {
    expect(truncateToHour("2026-01-01T14:15")).toBe("2026-01-01T14:00");
  });
});

describe("normalize", () => {
  it("current 字段一一对应", () => {
    const data = normalize(fixture(), place, "c", 1_000);
    expect(data.current).toEqual({
      temp: -3.1,
      feelsLike: -7.2,
      humidity: 72,
      windSpeed: 12.3,
      precipitation: 0,
      code: 71,
      isDay: true,
    });
    expect(data.place).toBe(place);
    expect(data.unit).toBe("c");
    expect(data.fetchedAt).toBe(1_000);
    expect(data.timezone).toBe("Asia/Shanghai");
  });

  it("hourly 从当前整点起截 24 条", () => {
    const data = normalize(fixture(), place, "c");
    expect(data.hourly).toHaveLength(HOURLY_COUNT);
    expect(data.hourly[0].time).toBe("2026-01-01T14:00");
    expect(data.hourly[23].time).toBe("2026-01-02T13:00");
    // 原数组第 14 项：i - 20 = -6，i % 2 === 0 → code 3，i % 3 !== 0 → pop 14
    expect(data.hourly[0]).toEqual({ time: "2026-01-01T14:00", temp: -6, code: 3, pop: 14 });
  });

  it("数组里的 null 当作 0", () => {
    const data = normalize(fixture(), place, "c");
    // 原数组第 24 项（2026-01-02T00:00）：i % 3 === 0 → null → 0
    expect(data.hourly.find((h) => h.time === "2026-01-02T00:00")?.pop).toBe(0);
    expect(data.daily[1].min).toBe(0);
  });

  it("daily 按日期顺序映射", () => {
    const data = normalize(fixture(), place, "c");
    expect(data.daily).toHaveLength(6);
    expect(data.daily[0]).toEqual({ date: "2026-01-01", code: 0, min: -8, max: 1 });
    expect(data.daily[5]).toEqual({ date: "2026-01-06", code: 71, min: -3, max: 6 });
  });

  it("当前时间晚于所有逐小时数据时从头开始，不越界", () => {
    const raw = fixture();
    raw.current.time = "2026-01-03T00:00";
    const data = normalize(raw, place, "c");
    expect(data.hourly[0].time).toBe("2026-01-01T00:00");
  });
});
