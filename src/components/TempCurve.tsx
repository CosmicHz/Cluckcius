import { hhmm, formatTemp } from "../utils/format";
import { scaleLinearly, smoothPath } from "../utils/geometry";
import type { HourlyPoint } from "../weather/types";

const W = 280;
const H = 104;
const PAD_X = 14;
const PAD_TOP = 20;
const PAD_BOTTOM = 20;
/** 每隔几个小时标一个刻度 */
const TICK_EVERY = 3;

/** 未来 24 小时温度曲线 */
export function TempCurve({ hourly }: { hourly: HourlyPoint[] }) {
  if (hourly.length < 2) return null;

  const temps = hourly.map((h) => h.temp);
  const min = Math.min(...temps);
  const max = Math.max(...temps);
  const sx = (i: number) => scaleLinearly(i, 0, hourly.length - 1, PAD_X, W - PAD_X);
  const sy = (t: number) => scaleLinearly(t, min, max, H - PAD_BOTTOM, PAD_TOP);
  const points = hourly.map((h, i) => ({ x: sx(i), y: sy(h.temp) }));
  const line = smoothPath(points);
  const area = `${line} L${points[points.length - 1].x},${H - PAD_BOTTOM} L${points[0].x},${H - PAD_BOTTOM} Z`;
  const minIdx = temps.indexOf(min);
  const maxIdx = temps.indexOf(max);

  return (
    <svg className="curve" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs>
        <linearGradient id="curveFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#curveFill)" />
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

      {/* 刻度：时间在下，温度在上。"现在"比时间宽，紧挨的下一个刻度只标温度不标时间 */}
      {hourly.map((h, i) =>
        i % TICK_EVERY === 0 ? (
          <g key={h.time}>
            {/* 首尾刻度靠边对齐，避免被裁掉 */}
            {i !== TICK_EVERY && (
              <text
                x={sx(i)}
                y={H - 6}
                textAnchor={i === hourly.length - 1 ? "end" : "middle"}
                className="curveTick"
              >
                {i === 0 ? "现在" : hhmm(h.time)}
              </text>
            )}
            <text
              x={sx(i)}
              y={sy(h.temp) - 7}
              textAnchor={i === 0 ? "start" : i === hourly.length - 1 ? "end" : "middle"}
              className="curveTemp"
            >
              {formatTemp(h.temp)}
            </text>
          </g>
        ) : null,
      )}

      {/* 当前点 */}
      <circle cx={points[0].x} cy={points[0].y} r="4" fill="var(--accent)" />
      <circle cx={points[0].x} cy={points[0].y} r="7" fill="var(--accent)" opacity="0.25" />

      {/* 最高 / 最低：只在刻度标签没覆盖到的地方补一个 */}
      {maxIdx >= 0 && !nearTick(maxIdx) && (
        <text x={points[maxIdx].x} y={points[maxIdx].y - 7} textAnchor="middle" className="curveTemp">
          {formatTemp(max)}
        </text>
      )}
      {minIdx >= 0 && !nearTick(minIdx) && (
        <text x={points[minIdx].x} y={points[minIdx].y + 14} textAnchor="middle" className="curveTemp">
          {formatTemp(min)}
        </text>
      )}
    </svg>
  );
}

/** 左右相邻有没有刻度标签（有的话再画就会叠在一起） */
function nearTick(index: number): boolean {
  return [index - 1, index, index + 1].some((i) => i >= 0 && i % TICK_EVERY === 0);
}
