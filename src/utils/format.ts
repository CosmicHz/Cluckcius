import type { Unit } from "../weather/types";

/** 摄氏 → 华氏 */
export const cToF = (c: number): number => (c * 9) / 5 + 32;

/** 华氏 → 摄氏 */
export const fToC = (f: number): number => ((f - 32) * 5) / 9;

/** 任意单位的温度 → 摄氏度（小鸡状态判断用） */
export function toCelsius(value: number, unit: Unit): number {
  return unit === "f" ? fToC(value) : value;
}

/** 温度四舍五入到整数（.5 远离零：-3.5 → -4，而不是 JS 默认的 -3） */
export function roundTemp(value: number): number {
  return value < 0 ? -Math.round(-value) : Math.round(value);
}

/** 带单位的整数温度："-3°"、"12°" */
export function formatTemp(value: number): string {
  return `${roundTemp(value)}°`;
}

/** "刚刚" / "5 分钟前" / "2 小时前" / "3 天前" */
export function relativeTime(fromMs: number, nowMs: number = Date.now()): string {
  const min = Math.floor(Math.max(0, nowMs - fromMs) / 60_000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

/** "2026-01-01T14:00" → "14:00" */
export function hhmm(iso: string): string {
  return iso.slice(11, 16);
}

/** "2026-01-01" → 该日期是星期几（按本地时区解析） */
export function weekday(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  return "日一二三四五六"[d.getDay()];
}

/**
 * 日预报的行标题：今天 / 明天 / 后天 / 周x。
 * `todayDate` 必须是地点当地的今天（通常就是 daily[0].date）。
 */
export function dayLabel(date: string, todayDate: string): string {
  const dayMs = new Date(`${date}T00:00:00`).getTime();
  const todayMs = new Date(`${todayDate}T00:00:00`).getTime();
  const offset = Math.round((dayMs - todayMs) / 86_400_000);
  if (offset <= 0) return "今天";
  if (offset === 1) return "明天";
  if (offset === 2) return "后天";
  return `周${weekday(date)}`;
}
