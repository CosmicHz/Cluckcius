export type IconKey =
  | "clear"
  | "clear-night"
  | "partly"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "sleet"
  | "snow"
  | "showers"
  | "storm"
  | "hail";

/** 小鸡头顶的降水叠加层类型 */
export type PrecipKind = "none" | "rain" | "snow";

export interface WmoInfo {
  /** 中文天气描述 */
  label: string;
  icon: IconKey;
  precip: PrecipKind;
}

const INFO = (
  label: string,
  icon: IconKey,
  precip: PrecipKind = "none",
): WmoInfo => ({ label, icon, precip });

/** WMO weather interpretation codes (WW) → 中文 + 图标 */
const TABLE: Record<number, WmoInfo> = {
  0: INFO("晴", "clear"),
  1: INFO("大部晴", "clear"),
  2: INFO("多云", "partly"),
  3: INFO("阴", "cloudy"),
  45: INFO("雾", "fog"),
  48: INFO("雾凇", "fog"),
  51: INFO("小毛毛雨", "drizzle", "rain"),
  53: INFO("毛毛雨", "drizzle", "rain"),
  55: INFO("大毛毛雨", "drizzle", "rain"),
  56: INFO("冻毛毛雨", "sleet", "rain"),
  57: INFO("强冻毛毛雨", "sleet", "rain"),
  61: INFO("小雨", "rain", "rain"),
  63: INFO("中雨", "rain", "rain"),
  65: INFO("大雨", "rain", "rain"),
  66: INFO("冻雨", "sleet", "rain"),
  67: INFO("强冻雨", "sleet", "rain"),
  71: INFO("小雪", "snow", "snow"),
  73: INFO("中雪", "snow", "snow"),
  75: INFO("大雪", "snow", "snow"),
  77: INFO("雪粒", "snow", "snow"),
  80: INFO("小阵雨", "showers", "rain"),
  81: INFO("阵雨", "showers", "rain"),
  82: INFO("强阵雨", "showers", "rain"),
  85: INFO("小阵雪", "snow", "snow"),
  86: INFO("阵雪", "snow", "snow"),
  95: INFO("雷暴", "storm", "rain"),
  96: INFO("雷暴伴冰雹", "hail", "rain"),
  99: INFO("强雷暴伴冰雹", "hail", "rain"),
};

const UNKNOWN: WmoInfo = INFO("未知", "cloudy");

export function wmo(code: number): WmoInfo {
  return TABLE[code] ?? UNKNOWN;
}

/** 晴天图标按昼夜区分 */
export function iconFor(code: number, isDay: boolean): IconKey {
  const info = wmo(code);
  if (info.icon === "clear" && !isDay) return "clear-night";
  return info.icon;
}
