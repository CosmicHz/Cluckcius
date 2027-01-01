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
}

/** 待机态：桌面上的全部内容——温度计 + 小鸡，没有任何底板 */
export function Widget({ state, precip, celsius, todayMin, todayMax, dimmed }: Props) {
  return (
    <div className={dimmed ? "widgetInner isDimmed" : "widgetInner"}>
      <Thermometer current={celsius} min={todayMin} max={todayMax} />
      <Chicken state={state} precip={precip} className="widgetChicken" />
    </div>
  );
}
