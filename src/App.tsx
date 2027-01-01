import { useCallback, useEffect, useReducer, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { DetailsPanel } from "./components/DetailsPanel";
import { HoverTip } from "./components/HoverTip";
import { Widget } from "./components/Widget";
import { stateFromCelsius, stateInfo } from "./mascot/states";
import {
  GAP,
  getSettings,
  IDLE_LAYOUT,
  onSettingsChanged,
  onWindowBlur,
  onWindowMoved,
  PAD,
  PANEL,
  setAutostart,
  setPinned,
  showWithoutFocus,
  startDragging,
  TOOLTIP,
  WIDGET,
  widgetOffset,
  applyLayout,
  chooseLayout,
  currentAnchor,
  defaultAnchor,
  validateAnchor,
  type AppSettings,
  type Layout,
  type Mode,
  type Point,
} from "./platform/tauri";
import { readSettings, writeSettings } from "./platform/store";
import { toCelsius } from "./utils/format";
import { useWeather } from "./weather/useWeather";
import { wmo } from "./weather/wmoCodes";

/** 按住移动超过这个距离才算拖动，否则算点击 */
const DRAG_THRESHOLD = 4;
/** 鼠标离开后多久确认收起（改窗口尺寸可能引起一瞬间的 mouseleave） */
const LEAVE_GRACE_MS = 150;

export default function App() {
  const weather = useWeather();
  const [layout, setLayout] = useState<Layout>(IDLE_LAYOUT);
  const [appSettings, setAppSettings] = useState<AppSettings>({ pinned: true, autostart: false });
  // "x 分钟前"每分钟刷新一次
  const [, tick] = useReducer((n: number) => n + 1, 0);

  const layoutRef = useRef<Layout>(IDLE_LAYOUT);
  const anchorRef = useRef<Point | null>(null);
  // 程序改窗口几何期间忽略 move 事件，免得把锚点算错
  const applying = useRef(false);
  const inside = useRef(false);
  const press = useRef<{ x: number; y: number; dragged: boolean; onWidget: boolean } | null>(null);
  const leaveTimer = useRef<number | undefined>(undefined);

  const data = weather.data;
  const temp = data?.current.temp;
  const unit = data?.unit ?? "c";
  // 没数据或数据异常时先按 20°C 的"舒服鸡"显示
  const celsius =
    typeof temp === "number" && Number.isFinite(temp) ? toCelsius(temp, unit) : 20;
  const info = stateInfo(stateFromCelsius(celsius));
  const precip = data ? wmo(data.current.code).precip : "none";
  const today = data?.daily[0];
  const mode = layout.mode;

  // ---- 切换形态：先从窗口实际位置反推锚点，再按新形态摆放 ----
  const setMode = useCallback(async (next: Mode) => {
    const cur = layoutRef.current;
    if (cur.mode === next) return;
    const anchor = await currentAnchor(cur);
    const target = await chooseLayout(next, anchor);
    anchorRef.current = anchor;
    layoutRef.current = target;
    setLayout(target);
    applying.current = true;
    try {
      await applyLayout(anchor, target);
    } finally {
      setTimeout(() => (applying.current = false), 200);
    }
  }, []);

  // ---- 启动：恢复位置（或居中）→ 摆成待机 → 不抢焦点地显示 ----
  useEffect(() => {
    let cancelled = false;
    requestAnimationFrame(() => {
      (async () => {
        const settings = await readSettings();
        const anchor = (await validateAnchor(settings.window)) ?? (await defaultAnchor());
        if (cancelled) return;
        anchorRef.current = anchor;
        await applyLayout(anchor, IDLE_LAYOUT);
        if (!cancelled) await showWithoutFocus();
      })();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- 拖动后记住位置（防抖） ----
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unlisten: UnlistenFn | undefined;
    onWindowMoved(() => {
      if (applying.current) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const anchor = await currentAnchor(layoutRef.current);
        anchorRef.current = anchor;
        const s = await readSettings();
        await writeSettings({ ...s, window: anchor });
      }, 300);
    }).then((f) => (unlisten = f));
    return () => {
      clearTimeout(timer);
      unlisten?.();
    };
  }, []);

  // ---- 失焦 = 点到别处了 → 收起详情 ----
  useEffect(() => {
    let unlisten: UnlistenFn | undefined;
    onWindowBlur(() => {
      if (layoutRef.current.mode === "details") void setMode("idle");
    }).then((f) => (unlisten = f));
    return () => unlisten?.();
  }, [setMode]);

  // ---- Esc 收起详情 ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && layoutRef.current.mode === "details") void setMode("idle");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setMode]);

  // ---- 置顶 / 自启：以托盘（Rust）那边为准，双向同步 ----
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

  // ---- 悬停：进入弹气泡，离开（确认后）收起 ----
  const onMouseEnter = () => {
    inside.current = true;
    clearTimeout(leaveTimer.current);
    if (layoutRef.current.mode === "idle") void setMode("hover");
  };

  const onMouseLeave = () => {
    inside.current = false;
    press.current = null;
    if (layoutRef.current.mode !== "hover") return;
    clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => {
      if (!inside.current && layoutRef.current.mode === "hover") void setMode("idle");
    }, LEAVE_GRACE_MS);
  };

  // ---- 拖动 vs 点击：按下记录起点，移动超过阈值才开始拖；原地松开算点击 ----
  const beginPress = (onWidget: boolean) => (e: MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as Element).closest("button, input")) return;
    press.current = { x: e.clientX, y: e.clientY, dragged: false, onWidget };
  };
  const onWidgetMouseDown = beginPress(true);
  const onPanelHeaderMouseDown = beginPress(false);

  const onMouseMove = (e: MouseEvent) => {
    const p = press.current;
    if (!p || p.dragged) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_THRESHOLD) {
      p.dragged = true;
      void startDragging();
    }
  };

  const onMouseUp = () => {
    const p = press.current;
    press.current = null;
    if (!p || p.dragged || !p.onWidget) return;
    void setMode(layoutRef.current.mode === "details" ? (inside.current ? "hover" : "idle") : "details");
  };

  // ---- 摆放：小鸡固定在锚点，气泡和面板按方向展开 ----
  const off = widgetOffset(layout);
  const widgetStyle = {
    left: off.x,
    top: off.y,
    width: WIDGET.width,
    height: WIDGET.height,
  } as CSSProperties;
  const tipStyle = {
    top: PAD + (WIDGET.height - TOOLTIP.height) / 2,
    left: layout.hDir === "right" ? PAD + WIDGET.width + GAP : PAD,
    width: TOOLTIP.width,
    height: TOOLTIP.height,
  } as CSSProperties;
  const panelStyle = {
    left: PAD,
    width: PANEL.width,
    height: PANEL.height,
    ...(layout.vDir === "down" ? { top: PAD + WIDGET.height + GAP } : { bottom: PAD + WIDGET.height + GAP }),
  } as CSSProperties;
  const theme = { "--accent": info.accent, "--accent-soft": `${info.accent}2e` } as CSSProperties;

  return (
    <div
      className={`window mode-${mode}`}
      style={theme}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="widget" style={widgetStyle} onMouseDown={onWidgetMouseDown}>
        <Widget
          state={info.id}
          precip={precip}
          celsius={celsius}
          todayMin={today ? toCelsius(today.min, unit) : undefined}
          todayMax={today ? toCelsius(today.max, unit) : undefined}
          dimmed={!data}
        />
      </div>

      {mode === "hover" && (
        <div className="tipWrap" style={tipStyle}>
          {data ? (
            <HoverTip data={data} info={info} stale={weather.stale} loading={weather.loading} />
          ) : (
            <div className="tip tipEmpty" role="tooltip">
              {weather.error ? "网络不可用，稍后重试" : "正在获取天气…"}
            </div>
          )}
        </div>
      )}

      {mode === "details" && data && (
        <div className="panelWrap" style={panelStyle}>
          <DetailsPanel
            data={data}
            placeSource={weather.placeSource}
            stale={weather.stale}
            loading={weather.loading}
            error={weather.error}
            unit={weather.unit}
            onUnit={weather.setUnit}
            onPlace={weather.setPlace}
            settings={appSettings}
            onPinned={setPinned}
            onAutostart={setAutostart}
            onRefresh={weather.refresh}
            onClose={() => void setMode("idle")}
            onDragMouseDown={onPanelHeaderMouseDown}
          />
        </div>
      )}
    </div>
  );
}
