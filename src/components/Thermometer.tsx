import type { CSSProperties } from "react";

/**
 * 竖式温度计（占位画法，可整体替换）。
 * 刻度固定 -20 ~ 40°C，超出范围夹到两端；水银柱 = 当前温度，右侧三角 = 今日最低 / 最高。
 * 所有温度都必须是摄氏度。
 */
export const THERMO_MIN = -20;
export const THERMO_MAX = 40;
/** 刻度线间隔 */
export const TICK_STEP = 10;

interface Props {
  /** 当前温度（°C） */
  current: number;
  /** 今日最低 / 最高（°C） */
  min?: number;
  max?: number;
  className?: string;
}

/** 摄氏度 → 0..1 的液面比例（已夹到刻度范围；NaN 当作最低） */
export function thermoLevel(celsius: number): number {
  if (Number.isNaN(celsius)) return 0;
  return Math.min(1, Math.max(0, (celsius - THERMO_MIN) / (THERMO_MAX - THERMO_MIN)));
}

// 几何：水银柱 rect 从 TUBE_TOP 到 TUBE_BOTTOM，用 scaleY(level) 从底部伸缩
const TUBE_TOP = 8;
const TUBE_BOTTOM = 96;
const yFor = (level: number) => TUBE_BOTTOM - level * (TUBE_BOTTOM - TUBE_TOP);

export function Thermometer({ current, min, max, className }: Props) {
  const level = thermoLevel(current);
  const ticks: number[] = [];
  for (let t = THERMO_MIN; t <= THERMO_MAX; t += TICK_STEP) ticks.push(t);

  return (
    <svg
      className={className ? `thermo ${className}` : "thermo"}
      viewBox="0 0 24 110"
      style={{ "--level": level } as CSSProperties}
      aria-hidden="true"
    >
      {/* 玻璃管 */}
      <rect className="tube" x={7.5} y={5} width={10} height={92} rx={5} />
      {/* 今日范围标记（画在水银下面，免得被盖住） */}
      {typeof min === "number" && <Marker y={yFor(thermoLevel(min))} />}
      {typeof max === "number" && <Marker y={yFor(thermoLevel(max))} />}
      {/* 水银柱 + 球泡 */}
      <rect className="mercury" x={10} y={TUBE_TOP} width={5} height={TUBE_BOTTOM - TUBE_TOP} rx={2.5} />
      <circle className="bulb" cx={12.5} cy={98} r={9.5} />
      <circle className="bulbShine" cx={9.5} cy={95} r={2.6} />
      {/* 玻璃反光 */}
      <rect className="glassShine" x={9} y={9} width={1.2} height={84} rx={0.6} />
      {/* 刻度：左侧，每 10° 一根，20° 倍数加长 */}
      {ticks.map((t) => {
        const major = t % 20 === 0;
        return (
          <line
            key={t}
            className="tick"
            x1={major ? 0.5 : 2.5}
            y1={yFor(thermoLevel(t))}
            x2={6.5}
            y2={yFor(thermoLevel(t))}
          />
        );
      })}
    </svg>
  );
}

/** 右侧指向管子的小三角 */
function Marker({ y }: { y: number }) {
  return <polygon className="marker" points={`21,${y - 3} 21,${y + 3} 17.5,${y}`} />;
}
