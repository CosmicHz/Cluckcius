import { Chicken } from "../mascot/Chicken";
import type { StateInfo } from "../mascot/states";
import { formatTemp, relativeTime, toCelsius } from "../utils/format";
import { describePlace } from "../weather/geocode";
import type { WeatherData } from "../weather/types";
import { iconFor, wmo, type PrecipKind } from "../weather/wmoCodes";
import { Thermometer } from "./Thermometer";
import { WeatherIcon } from "./WeatherIcon";

interface Props {
  data: WeatherData;
  info: StateInfo;
  precip: PrecipKind;
  stale: boolean;
  loading: boolean;
}

/** 紧凑态：地点 / 小鸡 + 大温度 / 状态 + 高低温和天气 */
export function CompactCard({ data, info, precip, stale, loading }: Props) {
  const today = data.daily[0];
  const code = wmo(data.current.code);
  const unitLabel = data.unit === "f" ? "F" : "C";

  return (
    <div className="compact">
      <header className="header">
        <span className="place">{describePlace(data.place)}</span>
        <span className={stale ? "updated stale" : "updated"}>
          {loading ? "更新中…" : relativeTime(data.fetchedAt)}
        </span>
      </header>

      <div className="main">
        <Thermometer
          className="thermoMain"
          current={toCelsius(data.current.temp, data.unit)}
          min={today ? toCelsius(today.min, data.unit) : undefined}
          max={today ? toCelsius(today.max, data.unit) : undefined}
        />
        <Chicken state={info.id} precip={precip} className="mascot" />
        <div className="tempBlock">
          <div className="temp">
            {formatTemp(data.current.temp)}
            <span className="unit">{unitLabel}</span>
          </div>
          <div className="feels">体感 {formatTemp(data.current.feelsLike)}</div>
        </div>
      </div>

      <footer className="footer">
        <span className="state" style={{ color: info.accent }}>
          {info.label} · {info.mood}
        </span>
        <span className="range">
          {today && (
            <>
              <span className="hi">↑ {formatTemp(today.max)}</span>
              <span className="lo">↓ {formatTemp(today.min)}</span>
            </>
          )}
          <WeatherIcon icon={iconFor(data.current.code, data.current.isDay)} size={16} />
          {code.label}
        </span>
      </footer>
    </div>
  );
}
