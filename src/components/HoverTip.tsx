import type { StateInfo } from "../mascot/states";
import { formatTemp, relativeTime } from "../utils/format";
import { describePlace } from "../weather/geocode";
import type { WeatherData } from "../weather/types";
import { iconFor, wmo } from "../weather/wmoCodes";
import { WeatherIcon } from "./WeatherIcon";

interface Props {
  data: WeatherData;
  info: StateInfo;
  stale: boolean;
  loading: boolean;
}

/** 悬停气泡：具体温度、体感、地点和天气 */
export function HoverTip({ data, info, stale, loading }: Props) {
  const code = wmo(data.current.code);
  const unitLabel = data.unit === "f" ? "F" : "C";
  const updated = loading ? "更新中…" : relativeTime(data.fetchedAt);

  return (
    <div className="tip" role="tooltip">
      <div className="tipRow">
        <span className="tipTemp" style={{ color: info.accent }}>
          {formatTemp(data.current.temp)}
          <span className="tipUnit">{unitLabel}</span>
        </span>
        <span className="tipFeels">
          体感 <b>{formatTemp(data.current.feelsLike)}</b>
        </span>
      </div>
      <div className="tipMeta">
        <span className="tipPlace">{describePlace(data.place)}</span>
        <span className="tipCond">
          <WeatherIcon icon={iconFor(data.current.code, data.current.isDay)} size={12} />
          {code.label}
        </span>
        {(stale || loading) && <span className="tipUpdated">{updated}</span>}
      </div>
    </div>
  );
}
