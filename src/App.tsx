import { useEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { CompactCard } from "./components/CompactCard";
import { ExpandedPanel } from "./components/ExpandedPanel";
import { Settings } from "./components/Settings";
import { Chicken } from "./mascot/Chicken";
import { stateFromCelsius, stateInfo } from "./mascot/states";
import {
  COMPACT_SIZE,
  COLLAPSE_ANIMATION_MS,
  EXPANDED_SIZE,
  getSettings,
  keepOnScreen,
  onSettingsChanged,
  onWindowMoved,
  restorePosition,
  setAutostart,
  setPinned,
  setSize,
  showWithoutFocus,
  type AppSettings,
} from "./platform/tauri";
import { readSettings, writeSettings } from "./platform/store";
import { toCelsius, formatTemp } from "./utils/format";
import { useWeather } from "./weather/useWeather";
import { wmo } from "./weather/wmoCodes";

type Panel = "details" | "settings";

export default function App() {
  const weather = useWeather();
  const [expanded, setExpanded] = useState(false);
  const [panel, setPanel] = useState<Panel>("details");
  const [appSettings, setAppSettings] = useState<AppSettings>({ pinned: true, autostart: false });
  // "x 分钟前"每分钟刷新一次
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const collapseTimer = useRef<number | undefined>(undefined);

  const data = weather.data;
  const temp = data?.current.temp;
  // 没数据或数据异常时先按 20°C 的"舒服鸡"显示
  const celsius =
    typeof temp === "number" && Number.isFinite(temp) ? toCelsius(temp, data?.unit ?? "c") : 20;
  const info = stateInfo(stateFromCelsius(celsius));
  const precip = data ? wmo(data.current.code).precip : "none";

  // 首帧渲染完：恢复位置 → 不抢焦点地显示
  useEffect(() => {
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      (async () => {
        const settings = await readSettings();
        if (cancelled) return;
        await restorePosition(settings.window);
        if (cancelled) return;
        await showWithoutFocus();
      })();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, []);

  // 拖动后记住位置（防抖）
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unlisten: UnlistenFn | undefined;
    onWindowMoved((pos) => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const s = await readSettings();
        await writeSettings({ ...s, window: pos });
      }, 300);
    }).then((f) => (unlisten = f));
    return () => {
      clearTimeout(timer);
      unlisten?.();
    };
  }, []);

  // 置顶 / 自启：以托盘（Rust）那边为准，双向同步
  useEffect(() => {
    let unlisten: UnlistenFn | undefined;
    void getSettings().then(setAppSettings);
    onSettingsChanged(setAppSettings).then((f) => (unlisten = f));
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);

  // 拖动区上双击不要触发最大化
  useEffect(() => {
    const guard = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (e.detail >= 2 && target?.hasAttribute("data-tauri-drag-region")) e.stopPropagation();
    };
    window.addEventListener("mousedown", guard, true);
    return () => window.removeEventListener("mousedown", guard, true);
  }, []);

  // 悬停展开 / 离开收起：窗口先变尺寸，卡片内容用 CSS 过渡
  const expand = () => {
    window.clearTimeout(collapseTimer.current);
    if (expanded) return;
    setPanel("details");
    void setSize(EXPANDED_SIZE).then(() => {
      requestAnimationFrame(() => setExpanded(true));
    });
  };

  const collapse = () => {
    if (!expanded) return;
    setExpanded(false);
    collapseTimer.current = window.setTimeout(() => {
      void setSize(COMPACT_SIZE).then(keepOnScreen);
    }, COLLAPSE_ANIMATION_MS);
  };

  // 展开后把可能溢出屏幕的部分拉回来（尺寸是分两步变的）
  useEffect(() => {
    if (expanded) void keepOnScreen();
  }, [expanded]);

  const theme = {
    "--accent": info.accent,
    "--accent-soft": `${info.accent}2e`,
  } as CSSProperties;

  const metrics = data
    ? [
        { label: "体感", value: formatTemp(data.current.feelsLike) },
        { label: "湿度", value: `${Math.round(data.current.humidity)}%` },
        { label: "风速", value: `${Math.round(data.current.windSpeed)} km/h` },
        { label: "降水", value: `${Math.round(data.hourly[0]?.pop ?? 0)}%` },
      ]
    : [];

  return (
    <div
      className={`window ${expanded ? "isExpanded" : ""}`}
      data-tauri-drag-region
      onMouseEnter={expand}
      onMouseLeave={collapse}
    >
      <main className="card" style={theme}>
        {data ? (
          <CompactCard
            data={data}
            info={info}
            precip={precip}
            stale={weather.stale}
            loading={weather.loading}
          />
        ) : (
          <div className="compact">
            <header className="header">
              <span className="place">{weather.place ? "盯冻鸡" : "定位中…"}</span>
              <span className="updated stale">{weather.loading ? "加载中…" : ""}</span>
            </header>
            <div className="main">
              <Chicken state="comfy" className="mascot" />
              <div className="tempBlock">
                <div className="temp">--°</div>
                <div className="feels">
                  {weather.error ? "网络不可用，稍后重试" : "正在获取天气"}
                </div>
              </div>
            </div>
            <footer className="footer">
              <span className="state" style={{ color: info.accent }}>
                等一等
              </span>
            </footer>
          </div>
        )}

        {expanded &&
          (panel === "settings" && data ? (
            <Settings
              unit={weather.unit}
              onUnit={weather.setUnit}
              place={data.place}
              onPlace={weather.setPlace}
              settings={appSettings}
              onPinned={setPinned}
              onAutostart={setAutostart}
              onRefresh={weather.refresh}
              loading={weather.loading}
              error={weather.error}
              onClose={() => setPanel("details")}
            />
          ) : data ? (
            <ExpandedPanel
              hourly={data.hourly}
              daily={data.daily}
              metrics={metrics}
              onOpenSettings={() => setPanel("settings")}
            />
          ) : null)}
      </main>
    </div>
  );
}
