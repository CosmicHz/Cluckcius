import { httpGet } from "../platform/http";
import type { CurrentWeather, DailyPoint, HourlyPoint, Place, Unit, WeatherData } from "./types";

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

const CURRENT_FIELDS = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "is_day",
  "precipitation",
  "weather_code",
  "wind_speed_10m",
].join(",");
const HOURLY_FIELDS = ["temperature_2m", "weather_code", "precipitation_probability"].join(",");
const DAILY_FIELDS = ["weather_code", "temperature_2m_max", "temperature_2m_min"].join(",");

/** Open-Meteo 原始响应里我们用到的字段；数组元素可能为 null */
interface RawForecast {
  timezone?: string;
  current: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    is_day: number;
    precipitation: number;
    weather_code: number;
    wind_speed_10m: number;
  };
  hourly: {
    time: string[];
    temperature_2m: (number | null)[];
    weather_code: (number | null)[];
    precipitation_probability: (number | null)[];
  };
  daily: {
    time: string[];
    weather_code: (number | null)[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
  };
}

export const HOURLY_COUNT = 24;
export const DAILY_COUNT = 6;

export function buildForecastUrl(place: Pick<Place, "latitude" | "longitude">, unit: Unit): string {
  const params = new URLSearchParams({
    latitude: place.latitude.toFixed(4),
    longitude: place.longitude.toFixed(4),
    current: CURRENT_FIELDS,
    hourly: HOURLY_FIELDS,
    daily: DAILY_FIELDS,
    timezone: "auto",
    forecast_days: String(DAILY_COUNT),
    wind_speed_unit: "kmh",
  });
  if (unit === "f") params.set("temperature_unit", "fahrenheit");
  return `${FORECAST_URL}?${params.toString()}`;
}

/** "2026-01-01T14:30" → "2026-01-01T14:00"；Open-Meteo 的时间是地点当地的 ISO，无时区后缀，可直接按字符串比较 */
export function truncateToHour(iso: string): string {
  return `${iso.slice(0, 13)}:00`;
}

const num = (v: number | null | undefined): number =>
  typeof v === "number" && Number.isFinite(v) ? v : 0;

export function normalize(raw: RawForecast, place: Place, unit: Unit, fetchedAt = Date.now()): WeatherData {
  const current: CurrentWeather = {
    temp: num(raw.current.temperature_2m),
    feelsLike: num(raw.current.apparent_temperature),
    humidity: num(raw.current.relative_humidity_2m),
    windSpeed: num(raw.current.wind_speed_10m),
    precipitation: num(raw.current.precipitation),
    code: num(raw.current.weather_code),
    isDay: raw.current.is_day === 1,
  };

  // 从当前整点起截 24 条
  const start = truncateToHour(raw.current.time);
  let first = raw.hourly.time.findIndex((t) => t >= start);
  if (first < 0) first = 0;
  const hourly: HourlyPoint[] = [];
  for (let k = 0; k < HOURLY_COUNT && first + k < raw.hourly.time.length; k++) {
    const j = first + k;
    hourly.push({
      time: raw.hourly.time[j],
      temp: num(raw.hourly.temperature_2m[j]),
      code: num(raw.hourly.weather_code[j]),
      pop: num(raw.hourly.precipitation_probability[j]),
    });
  }

  const daily: DailyPoint[] = raw.daily.time.map((date, j) => ({
    date,
    code: num(raw.daily.weather_code[j]),
    min: num(raw.daily.temperature_2m_min[j]),
    max: num(raw.daily.temperature_2m_max[j]),
  }));

  return { place, unit, fetchedAt, timezone: raw.timezone, current, hourly, daily };
}

export async function fetchForecast(place: Place, unit: Unit): Promise<WeatherData> {
  const res = await httpGet(buildForecastUrl(place, unit));
  if (!res.ok) throw new Error(`Open-Meteo 返回 ${res.status}`);
  return normalize((await res.json()) as RawForecast, place, unit);
}
