/** 温度单位 */
export type Unit = "c" | "f";

/**
 * 地点是怎么来的：
 *   auto      IP 自动定位（每次启动重新检测，带着笔记本出差也会跟着变）
 *   user      用户在设置里手选的城市（不再自动改）
 *   fallback  定位失败时的默认城市（北京）
 */
export type PlaceSource = "auto" | "user" | "fallback";

/** 一个地点（城市搜索结果 / IP 定位结果） */
export interface Place {
  name: string;
  /** 一级行政区，如 "北京"、"广东" */
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

export interface CurrentWeather {
  temp: number;
  feelsLike: number;
  /** 相对湿度 % */
  humidity: number;
  /** 风速 km/h */
  windSpeed: number;
  /** 降水量 mm */
  precipitation: number;
  /** WMO weather code */
  code: number;
  isDay: boolean;
}

export interface HourlyPoint {
  /** 地点当地时间的 ISO 字符串，无时区后缀，如 "2026-01-01T14:00" */
  time: string;
  temp: number;
  code: number;
  /** 降水概率 % */
  pop: number;
}

export interface DailyPoint {
  /** "2026-01-01" */
  date: string;
  code: number;
  min: number;
  max: number;
}

export interface WeatherData {
  place: Place;
  unit: Unit;
  /** 抓取时间（epoch ms） */
  fetchedAt: number;
  /** 地点所在时区，如 "Asia/Shanghai" */
  timezone?: string;
  current: CurrentWeather;
  /** 自当前整点起的 24 小时 */
  hourly: HourlyPoint[];
  /** 今天起 6 天 */
  daily: DailyPoint[];
}
