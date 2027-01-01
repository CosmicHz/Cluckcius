/**
 * 小鸡的温度状态。
 *
 * 区间按摄氏度划分；华氏数据先经 `toCelsius` 换算。
 * 这里的文案与强调色是 UI 的主题来源，插图本身在 `Chicken.tsx` 里，可整体替换。
 */
export type ChickenState =
  | "frozen"
  | "freezing"
  | "chilly"
  | "comfy"
  | "hot"
  | "roasted";

export interface StateInfo {
  id: ChickenState;
  /** 状态名，如 "冻鸡" */
  label: string;
  /** 一句话描述小鸡在干嘛 */
  mood: string;
  /** 主题强调色（十六进制） */
  accent: string;
}

/** 摄氏度 → 状态 */
export function stateFromCelsius(celsius: number): ChickenState {
  if (celsius <= -5) return "frozen";
  if (celsius <= 5) return "freezing";
  if (celsius <= 15) return "chilly";
  if (celsius <= 25) return "comfy";
  if (celsius <= 32) return "hot";
  return "roasted";
}

export const STATE_INFO: Record<ChickenState, StateInfo> = {
  frozen: { id: "frozen", label: "冰封鸡", mood: "冻成冰雕", accent: "#7CC7FF" },
  freezing: { id: "freezing", label: "冻鸡", mood: "瑟瑟发抖", accent: "#9BD5FF" },
  chilly: { id: "chilly", label: "凉飕飕", mood: "裹紧围巾", accent: "#8FD3C7" },
  comfy: { id: "comfy", label: "舒服鸡", mood: "悠哉悠哉", accent: "#8CE99A" },
  hot: { id: "hot", label: "热热鸡", mood: "狂扇翅膀", accent: "#FFA94D" },
  roasted: { id: "roasted", label: "烤鸡", mood: "滋滋冒油", accent: "#FF6B6B" },
};

export function stateInfo(state: ChickenState): StateInfo {
  return STATE_INFO[state];
}

/** 小鸡该用哪个状态：锁定了就用锁定的，否则看温度 */
export function resolveState(locked: ChickenState | null | undefined, celsius: number): ChickenState {
  return locked ?? stateFromCelsius(celsius);
}

/** 是不是合法的状态 id。存下来的锁定状态要过这一道：旧版本没这个字段、手改坏了，都算没锁定 */
export function isChickenState(value: unknown): value is ChickenState {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(STATE_INFO, value);
}
