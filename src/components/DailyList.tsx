import { dayLabel, formatTemp } from "../utils/format";
import { scaleLinearly } from "../utils/geometry";
import { iconFor, wmo } from "../weather/wmoCodes";
import type { DailyPoint } from "../weather/types";
import { WeatherIcon } from "./WeatherIcon";

interface Props {
  daily: DailyPoint[];
  /** 显示几行（含今天） */
  days?: number;
}

/** 多日预报：日期 / 图标 / 最低 / 温度区间条 / 最高 */
export function DailyList({ daily, days = 5 }: Props) {
  const rows = daily.slice(0, days);
  if (rows.length === 0) return null;
  const today = rows[0].date;
  const weekMin = Math.min(...rows.map((d) => d.min));
  const weekMax = Math.max(...rows.map((d) => d.max));
  const label = (t: number) => formatTemp(t);
  const title = (d: DailyPoint) => `${d.date} ${wmo(d.code).label} ${formatTemp(d.min)} ~ ${formatTemp(d.max)}`;

  return (
    <ul className="daily">
      {rows.map((d) => {
        const left = scaleLinearly(d.min, weekMin, weekMax, 0, 100);
        const right = scaleLinearly(d.max, weekMin, weekMax, 0, 100);
        return (
          <li key={d.date} title={title(d)}>
            <span className="day">{dayLabel(d.date, today)}</span>
            <span className="icon">
              <WeatherIcon icon={iconFor(d.code, true)} size={16} />
            </span>
            <span className="min">{label(d.min)}</span>
            <span className="bar">
              <span className="fill" style={{ left: `${left}%`, width: `${Math.max(6, right - left)}%` }} />
            </span>
            <span className="max">{label(d.max)}</span>
          </li>
        );
      })}
    </ul>
  );
}
