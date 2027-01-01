import type { DailyPoint, HourlyPoint } from "../weather/types";
import { DailyList } from "./DailyList";
import { TempCurve } from "./TempCurve";

interface Props {
  hourly: HourlyPoint[];
  daily: DailyPoint[];
  metrics: { label: string; value: string }[];
  onOpenSettings: () => void;
}

/** 展开态的详情：指标行 / 24h 曲线 / 多日预报 / 设置入口 */
export function ExpandedPanel({ hourly, daily, metrics, onOpenSettings }: Props) {
  return (
    <div className="details">
      <div className="metrics">
        {metrics.map((m) => (
          <div className="metric" key={m.label}>
            <span className="metricLabel">{m.label}</span>
            <span className="metricValue">{m.value}</span>
          </div>
        ))}
        <button className="gear" onClick={onOpenSettings} title="设置" aria-label="设置">
          ⚙
        </button>
      </div>

      <section className="section">
        <h3>未来 24 小时</h3>
        <TempCurve hourly={hourly} />
      </section>

      <section className="section">
        <h3>未来 5 天</h3>
        <DailyList daily={daily} />
      </section>

      <footer className="attrib">数据来源 Open-Meteo</footer>
    </div>
  );
}
