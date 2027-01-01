import type { IconKey } from "../weather/wmoCodes";

interface Props {
  icon: IconKey;
  size?: number;
  className?: string;
}

/** 占位天气图标：24×24 的简单线条图，正式素材到位后整体替换 */
export function WeatherIcon({ icon, size = 16, className }: Props) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icon === "clear" && <Sun />}
      {icon === "clear-night" && (
        <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
      )}
      {icon === "partly" && (
        <>
          <Sun cx={16} cy={8} r={3} />
          <path d="M5 19h10a3.5 3.5 0 0 0 .5-6.97A5 5 0 0 0 5.7 10.6 4 4 0 0 0 5 19z" />
        </>
      )}
      {icon === "cloudy" && (
        <path d="M6 18h11a3.5 3.5 0 0 0 .5-6.97A5.5 5.5 0 0 0 6.6 9.3 4.25 4.25 0 0 0 6 18z" />
      )}
      {icon === "fog" && (
        <>
          <path d="M6 14h11a3.5 3.5 0 0 0 .5-6.97A5.5 5.5 0 0 0 6.6 5.3 4.25 4.25 0 0 0 6 14z" />
          <path d="M4 17.5h14M6 20.5h11" />
        </>
      )}
      {icon === "drizzle" && (
        <>
          <path d="M6 14h11a3.5 3.5 0 0 0 .5-6.97A5.5 5.5 0 0 0 6.6 5.3 4.25 4.25 0 0 0 6 14z" />
          <path d="M9 17.5v1.5M13 17.5v1.5" />
        </>
      )}
      {icon === "rain" && (
        <>
          <path d="M6 13h11a3.5 3.5 0 0 0 .5-6.97A5.5 5.5 0 0 0 6.6 4.3 4.25 4.25 0 0 0 6 13z" />
          <path d="M8.5 16.5v4M12 16.5v4M15.5 16.5v4" />
        </>
      )}
      {icon === "showers" && (
        <>
          <Sun cx={15} cy={7} r={2.6} />
          <path d="M5 14h10a3.2 3.2 0 0 0 .4-6.38A4.6 4.6 0 0 0 6 6.2 3.6 3.6 0 0 0 5 14z" />
          <path d="M7.5 17v3.5M11 17v3.5M14.5 17v3.5" />
        </>
      )}
      {icon === "sleet" && (
        <>
          <path d="M6 13h11a3.5 3.5 0 0 0 .5-6.97A5.5 5.5 0 0 0 6.6 4.3 4.25 4.25 0 0 0 6 13z" />
          <path d="M8.5 16.5v4M12 16.5v4" />
          <circle cx="16" cy="18.5" r="0.6" fill="currentColor" />
          <circle cx="18" cy="21" r="0.6" fill="currentColor" />
        </>
      )}
      {icon === "snow" && (
        <>
          <path d="M6 13h11a3.5 3.5 0 0 0 .5-6.97A5.5 5.5 0 0 0 6.6 4.3 4.25 4.25 0 0 0 6 13z" />
          <circle cx="8.5" cy="17.5" r="0.8" fill="currentColor" />
          <circle cx="12.5" cy="20" r="0.8" fill="currentColor" />
          <circle cx="16" cy="17.5" r="0.8" fill="currentColor" />
        </>
      )}
      {icon === "storm" && (
        <>
          <path d="M6 12h11a3.5 3.5 0 0 0 .5-6.97A5.5 5.5 0 0 0 6.6 3.3 4.25 4.25 0 0 0 6 12z" />
          <path d="M12.5 13.5l-2.5 4h3l-2 4.5" />
        </>
      )}
      {icon === "hail" && (
        <>
          <path d="M6 12h11a3.5 3.5 0 0 0 .5-6.97A5.5 5.5 0 0 0 6.6 3.3 4.25 4.25 0 0 0 6 12z" />
          <path d="M12.5 13.5l-2 3.5h2.5l-1.5 3" />
          <circle cx="8" cy="19" r="1" fill="currentColor" />
          <circle cx="17" cy="20" r="1" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

function Sun({ cx = 12, cy = 12, r = 4 }: { cx?: number; cy?: number; r?: number }) {
  const rays = [
    [0, -7.5, 0, -5.5],
    [0, 5.5, 0, 7.5],
    [-7.5, 0, -5.5, 0],
    [5.5, 0, 7.5, 0],
    [-5.3, -5.3, -3.9, -3.9],
    [3.9, 3.9, 5.3, 5.3],
    [-5.3, 5.3, -3.9, 3.9],
    [3.9, -3.9, 5.3, -5.3],
  ];
  return (
    <>
      <circle cx={cx} cy={cy} r={r} />
      {rays.map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={cx + x1} y1={cy + y1} x2={cx + x2} y2={cy + y2} />
      ))}
    </>
  );
}
