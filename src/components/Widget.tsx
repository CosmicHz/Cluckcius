import { Chicken } from "../mascot/Chicken";
import type { ChickenState } from "../mascot/states";
import type { PrecipKind } from "../weather/wmoCodes";
import { Thermometer } from "./Thermometer";

interface Props {
  state: ChickenState;
  precip: PrecipKind;
  /** 以下均为摄氏度 */
  celsius: number;
  todayMin?: number;
  todayMax?: number;
  /** 还没有数据时整体压暗 */
  dimmed?: boolean;
  /** 状态被锁定了（不再跟温度走），小鸡脚边挂把锁提醒一下 */
  locked?: boolean;
}

/** 待机态：桌面上的全部内容——温度计 + 小鸡，没有任何底板 */
export function Widget({ state, precip, celsius, todayMin, todayMax, dimmed, locked }: Props) {
  return (
    <div className={dimmed ? "widgetInner isDimmed" : "widgetInner"}>
      <Thermometer current={celsius} min={todayMin} max={todayMax} />
      <Chicken state={state} precip={precip} className="widgetChicken" />
      {locked && (
        <span className="lockBadge" title="状态已锁定，不再跟温度走" aria-label="状态已锁定">
          🔒
        </span>
      )}
    </div>
  );
}
