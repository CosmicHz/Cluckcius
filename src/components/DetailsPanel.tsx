import { useState, type MouseEvent } from "react";
import type { ChickenState } from "../mascot/states";
import type { AppSettings } from "../platform/tauri";
import { formatTemp, relativeTime } from "../utils/format";
import { describePlace } from "../weather/geocode";
import type { Place, PlaceSource, Unit, WeatherData } from "../weather/types";
import { iconFor, wmo } from "../weather/wmoCodes";
import { DailyList } from "./DailyList";
import { Settings } from "./Settings";
import { TempCurve } from "./TempCurve";
import { WeatherIcon } from "./WeatherIcon";

interface Props {
  data: WeatherData;
  placeSource: PlaceSource;
  stale: boolean;
  loading: boolean;
  error: string | null;
  unit: Unit;
  onUnit: (unit: Unit) => Promise<void>;
  onPlace: (place: Place) => Promise<void>;
  lockedState: ChickenState | null;
  onLockedState: (state: ChickenState | null) => Promise<void>;
  settings: AppSettings;
  onPinned: (value: boolean) => Promise<void>;
  onAutostart: (value: boolean) => Promise<void>;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  /** 标题栏也是拖动区 */
  onDragMouseDown: (e: MouseEvent) => void;
}

const SOURCE_HINT: Record<PlaceSource, string> = {
  auto: "自动定位",
  user: "",
  fallback: "默认城市",
};

type View = "details" | "settings";

/** 点击后的详情面板：标题栏 / 指标 / 24h 曲线 / 5 天预报 / 设置 */
export function DetailsPanel({
  data,
  placeSource,
  stale,
  loading,
  error,
  unit,
  onUnit,
  onPlace,
  lockedState,
  onLockedState,
  settings,
  onPinned,
  onAutostart,
  onRefresh,
  onClose,
  onDragMouseDown,
}: Props) {
  const [view, setView] = useState<View>("details");
  const hint = SOURCE_HINT[placeSource];
  const code = wmo(data.current.code);
  const updated = loading ? "更新中…" : relativeTime(data.fetchedAt);
  const metrics: Array<[string, string]> = [
    ["体感", formatTemp(data.current.feelsLike)],
    ["湿度", `${Math.round(data.current.humidity)}%`],
    ["风速", `${Math.round(data.current.windSpeed)} km/h`],
    ["降水", `${Math.round(data.hourly[0]?.pop ?? 0)}%`],
  ];

  return (
    <section className="panel" aria-label="天气详情">
      <header className="panelHeader" onMouseDown={onDragMouseDown}>
        <span className="panelTitle">
          {describePlace(data.place)}
          <span className="panelCond">
            <WeatherIcon icon={iconFor(data.current.code, data.current.isDay)} size={14} />
            {code.label}
          </span>
        </span>
        <span className="panelSub">
          {hint}
          {stale && `${hint ? " · " : ""}${updated}`}
        </span>
        <button className="closeBtn" onClick={onClose} aria-label="关闭" title="关闭">
          ✕
        </button>
      </header>

      {view === "settings" ? (
        <Settings
          unit={unit}
          onUnit={onUnit}
          place={data.place}
          onPlace={onPlace}
          lockedState={lockedState}
          onLockedState={onLockedState}
          settings={settings}
          onPinned={onPinned}
          onAutostart={onAutostart}
          onRefresh={onRefresh}
          loading={loading}
          error={error}
          onClose={() => setView("details")}
        />
      ) : (
        <>
          <div className="metrics">
            {metrics.map(([label, value]) => (
              <div className="metric" key={label}>
                <span className="metricLabel">{label}</span>
                <span className="metricValue">{value}</span>
              </div>
            ))}
          </div>
          <section className="section">
            <h3>未来 24 小时</h3>
            <TempCurve hourly={data.hourly} />
          </section>
          <section className="section">
            <h3>未来 5 天</h3>
            <DailyList daily={data.daily} />
          </section>
          <footer className="attrib">
            <span>
              数据来源 Open-Meteo
              {error && <span className="error"> · 刷新失败：{error}</span>}
            </span>
            <button className="gear" onClick={() => setView("settings")} title="设置" aria-label="设置">
              ⚙
            </button>
          </footer>
        </>
      )}
    </section>
  );
}
