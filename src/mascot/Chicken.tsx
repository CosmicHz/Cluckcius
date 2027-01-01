/**
 * 占位小鸡：只用最简单的几何形状拼出来，等正式插图到位后整体替换即可。
 *
 * 替换要点：
 * - 组件只依赖两个输入：`state`（温度状态）和 `precip`（雨/雪叠加）
 * - 所有动画类名挂在根 <svg> 上（styles[state]），CSS 在 Chicken.module.css
 * - 如果新素材是每个状态一张图，把 <g className={styles.inner}> 里的内容换成 <image href=...> 就行
 */
import type { PrecipKind } from "../weather/wmoCodes";
import type { ChickenState } from "./states";
import styles from "./Chicken.module.css";

interface Props {
  state: ChickenState;
  precip?: PrecipKind;
  className?: string;
}

const ACCENTS: Record<ChickenState, string> = {
  frozen: "#FFFFFF",
  freezing: "#FFFFFF",
  chilly: "#FFFFFF",
  comfy: "#FFFFFF",
  hot: "#FFF4E6",
  roasted: "#F2C29B",
};

export function Chicken({ state, precip = "none", className }: Props) {
  const body = ACCENTS[state];
  const scarfColor = state === "freezing" ? "#D6455D" : "#4F8EF7";
  const showScarf = state === "freezing" || state === "chilly";

  return (
    <svg
      className={[styles.chicken, styles[state], className ?? ""].join(" ")}
      viewBox="0 0 120 120"
      aria-hidden="true"
    >
      {precip !== "none" && (
        <g className={precip === "snow" ? styles.snow : styles.rain}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle
              key={i}
              className={styles.flake}
              cx={14 + i * 18}
              cy={10}
              r={precip === "snow" ? 2.2 : 1.5}
              fill={precip === "snow" ? "#FFFFFF" : "#7CC7FF"}
            />
          ))}
        </g>
      )}

      <g className={styles.inner}>
        {/* 尾巴 */}
        <ellipse cx="26" cy="70" rx="9" ry="6" fill="#F3E9DC" transform="rotate(-30 26 70)" />
        <ellipse cx="30" cy="62" rx="8" ry="5" fill="#FFF6EC" transform="rotate(-55 30 62)" />
        {/* 腿 */}
        <g stroke="#FB8C00" strokeWidth="3" strokeLinecap="round">
          <line x1="54" y1="98" x2="54" y2="110" />
          <line x1="72" y1="98" x2="72" y2="110" />
          <line x1="49" y1="110" x2="59" y2="110" />
          <line x1="67" y1="110" x2="77" y2="110" />
        </g>
        {/* 身体 */}
        <ellipse cx="62" cy="78" rx="30" ry="24" fill={body} />
        {/* 翅膀（扇风动画的载体） */}
        <ellipse className={styles.wing} cx="48" cy="80" rx="12" ry="8" fill="#F3E9DC" />
        {/* 头 */}
        <circle cx="70" cy="46" r="22" fill={body} />
        {/* 冠 */}
        <circle cx="60" cy="26" r="6" fill="#E8402A" />
        <circle cx="70" cy="22" r="7" fill="#E8402A" />
        <circle cx="80" cy="26" r="6" fill="#E8402A" />
        {/* 眼 */}
        <g className={styles.eye}>
          <circle cx="78" cy="42" r="3.2" fill="#2B1D14" />
        </g>
        {/* 喙 */}
        <polygon points="88,46 100,50 88,56" fill="#FB8C00" />
        {/* 肉垂 */}
        <ellipse cx="86" cy="60" rx="4" ry="5" fill="#E8402A" />

        {showScarf && (
          <g>
            <rect x="50" y="60" width="40" height="9" rx="4.5" fill={scarfColor} />
            <rect x="54" y="66" width="10" height="16" rx="3" fill={scarfColor} />
          </g>
        )}

        {state === "freezing" && <circle className={styles.puff} cx="104" cy="52" r="4" fill="#FFFFFF" />}

        {state === "hot" && <path className={styles.drop} d="M92 26 q4 6 0 9 q-4 -3 0 -9z" fill="#7CC7FF" />}

        {state === "roasted" && (
          <g className={styles.steam} fill="none" stroke="#FFD3B6" strokeWidth="2.5" strokeLinecap="round">
            <path d="M58 16 q3 -4 0 -8 q-3 -4 0 -8" />
            <path d="M72 12 q3 -4 0 -8 q-3 -4 0 -8" />
            <path d="M86 16 q3 -4 0 -8 q-3 -4 0 -8" />
          </g>
        )}

        {state === "frozen" && (
          <g>
            <rect x="18" y="14" width="88" height="98" rx="10" fill="#7CC7FF" opacity="0.35" stroke="#BDE7FF" strokeWidth="2" />
            <path d="M28 30 l14 -10" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
            <path d="M30 42 l22 -16" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
          </g>
        )}
      </g>
    </svg>
  );
}
