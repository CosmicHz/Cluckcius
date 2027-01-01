import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { DetailsPanel } from "./components/DetailsPanel";
import { HoverTip } from "./components/HoverTip";
import { Widget } from "./components/Widget";
import { resolveState, stateInfo } from "./mascot/states";
import {
  hitRects,
  hitTest,
  IDLE_LAYOUT,
  rectOf,
  WINDOW,
  type Dir,
  type Layout,
  type Mode,
  type Point,
  type Rect,
} from "./platform/layout";
import {
  applyLayout,
  chooseLayout,
  currentAnchor,
  cursorPosition,
  defaultAnchor,
  getSettings,
  onHitEnter,
  onSettingsChanged,
  onWindowBlur,
  onWindowMoved,
  setAutostart,
  setPinned,
  setWindowPosition,
  showWithoutFocus,
  updateHitRects,
  validateAnchor,
  windowPosition,
  type AppSettings,
} from "./platform/tauri";
import { readSettings, writeSettings } from "./platform/store";
import { toCelsius } from "./utils/format";
import { useWeather } from "./weather/useWeather";
import { wmo } from "./weather/wmoCodes";

/** 按住移动超过这个距离才算拖动，否则算点击 */
const DRAG_THRESHOLD = 4;
/** 光标离开可点区域后多久收起气泡（期间挪回来就不收） */
const LEAVE_GRACE_MS = 150;
/** 窗口停下多久算拖完 */
const DROP_SETTLE_MS = 300;

/** 改完 DOM 等一帧真正画出来再动窗口，否则 WebView2 会把旧画面钉在新窗口位置上闪一下 */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

const toStyle = (r: Rect): CSSProperties => ({ left: r.x, top: r.y, width: r.w, height: r.h });

interface Press {
  x: number;
  y: number;
  dragged: boolean;
  onWidget: boolean;
}

/** 一次拖动：ready 取拖动开始时的窗口位置和光标位置，之后每来一个 mousemove 就排队把窗口挪过去 */
interface Drag {
  ready: Promise<{ win: Point; cursor: Point }>;
  pending: boolean;
  running: boolean;
}

export default function App() {
  const weather = useWeather();
  const [layout, setLayout] = useState<Layout>(IDLE_LAYOUT);
  const [appSettings, setAppSettings] = useState<AppSettings>({ pinned: true, autostart: false });
  // "x 分钟前"每分钟刷新一次
  const [, tick] = useReducer((n: number) => n + 1, 0);

  const layoutRef = useRef<Layout>(IDLE_LAYOUT);
  const anchorRef = useRef<Point | null>(null);
  // 程序改窗口位置期间忽略 move 事件，免得把锚点算错
  const applying = useRef(false);
  // 光标是否在可见内容上。窗口比内容大，进出不能靠 mouseenter / mouseleave，按坐标判断
  const inside = useRef(false);
  const press = useRef<Press | null>(null);
  const drag = useRef<Drag | null>(null);
  const leaveTimer = useRef<number | undefined>(undefined);

  const data = weather.data;
  const temp = data?.current.temp;
  const unit = data?.unit ?? "c";
  // 没数据或数据异常时先按 20°C 的"舒服鸡"显示；锁定了状态就一直是锁定的那个
  const celsius =
    typeof temp === "number" && Number.isFinite(temp) ? toCelsius(temp, unit) : 20;
  const info = stateInfo(resolveState(weather.lockedState, celsius));
  const precip = data ? wmo(data.current.code).precip : "none";
  const today = data?.daily[0];
  const mode = layout.mode;
  const rects = useMemo(() => hitRects(mode, layout), [mode, layout.hDir, layout.vDir]);

  // ---- 切换形态：只改 DOM。窗口固定不动，所以没有任何几何计算 ----
  const setMode = useCallback((next: Mode) => {
    const cur = layoutRef.current;
    if (cur.mode === next) return;
    layoutRef.current = { ...cur, mode: next };
    setLayout(layoutRef.current);
  }, []);

  // ---- 挪窗口，小鸡保持在 anchor 上 ----
  const placeWindow = useCallback(async (dir: Dir) => {
    if (!anchorRef.current) return;
    applying.current = true;
    try {
      await applyLayout(anchorRef.current, dir);
    } finally {
      setTimeout(() => (applying.current = false), 200);
    }
  }, []);

  // ---- 启动：恢复位置（或居中）→ 定方向 → 摆窗口 → 不抢焦点地显示 ----
  useEffect(() => {
    let cancelled = false;
    requestAnimationFrame(() => {
      (async () => {
        const settings = await readSettings();
        const anchor = (await validateAnchor(settings.window)) ?? (await defaultAnchor());
        if (cancelled) return;
        anchorRef.current = anchor;
        const initial = await chooseLayout("idle", anchor);
        layoutRef.current = initial;
        setLayout(initial);
        applying.current = true;
        try {
          await applyLayout(anchor, initial, true);
        } finally {
          setTimeout(() => (applying.current = false), 200);
        }
        if (!cancelled) await showWithoutFocus();
      })();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- 拖过后小鸡跨过了翻转边界：换到窗口另一个角（窗口跟着挪，小鸡在屏幕上不动）----
  // 分三步，每步等前一帧画完：① 收起弹出层 ② 小鸡在 DOM 里换角 ③ 挪窗口把小鸡放回原处
  const reanchor = useCallback(
    async (dir: Dir) => {
      if (layoutRef.current.mode !== "idle") {
        setMode("idle");
        await nextFrame();
      }
      const flipped: Layout = { ...IDLE_LAYOUT, ...dir };
      layoutRef.current = flipped;
      setLayout(flipped);
      await nextFrame();
      await placeWindow(flipped);
    },
    [setMode, placeWindow],
  );

  // ---- 拖动后记住位置（防抖） ----
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unlisten: UnlistenFn | undefined;
    onWindowMoved(() => {
      if (applying.current) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const cur = layoutRef.current;
        const anchor = await currentAnchor(cur);
        anchorRef.current = anchor;
        const next = await chooseLayout(cur.mode, anchor);
        if (next.hDir !== cur.hDir || next.vDir !== cur.vDir) await reanchor(next);
        const s = await readSettings();
        await writeSettings({ ...s, window: anchor });
      }, DROP_SETTLE_MS);
    }).then((f) => (unlisten = f));
    return () => {
      clearTimeout(timer);
      unlisten?.();
    };
  }, [reanchor]);

  // ---- 失焦 = 点到别处了 → 收起详情 ----
  useEffect(() => {
    let unlisten: UnlistenFn | undefined;
    onWindowBlur(() => {
      if (layoutRef.current.mode === "details") setMode("idle");
    }).then((f) => (unlisten = f));
    return () => unlisten?.();
  }, [setMode]);

  // ---- Esc 收起详情 ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && layoutRef.current.mode === "details") setMode("idle");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setMode]);

  // ---- 光标进 / 出可见内容 ----
  const setInside = useCallback(
    (hit: boolean) => {
      // 拖动中光标可能跑出小鸡范围甚至窗口，不算离开
      if (!hit && press.current?.dragged) return;
      if (hit === inside.current) return;
      inside.current = hit;
      if (hit) {
        clearTimeout(leaveTimer.current);
        if (layoutRef.current.mode === "idle") setMode("hover");
        return;
      }
      press.current = null;
      // 马上让窗口对鼠标透明，透明区域不能吃掉下面程序的点击
      void updateHitRects(hitRects(layoutRef.current.mode, layoutRef.current));
      if (layoutRef.current.mode === "hover") {
        clearTimeout(leaveTimer.current);
        leaveTimer.current = window.setTimeout(() => {
          if (!inside.current && layoutRef.current.mode === "hover") setMode("idle");
        }, LEAVE_GRACE_MS);
      }
    },
    [setMode],
  );

  // 穿透状态下光标回到了可点区域：Rust 恢复窗口响应并通知我们（这时窗口收不到 mouseenter）
  useEffect(() => {
    let unlisten: UnlistenFn | undefined;
    onHitEnter(() => setInside(true)).then((f) => (unlisten = f));
    return () => unlisten?.();
  }, [setInside]);

  // 可点区域跟着形态走，改了就让 Rust 重新判定（比如面板收起后，光标还停在原来面板的位置上）
  useEffect(() => {
    void updateHitRects(rects);
  }, [rects]);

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

  // ---- 拖动 vs 点击：按下记录起点，移动超过阈值才开始拖；原地松开才切换 ----
  const beginPress = (onWidget: boolean) => (e: MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as Element).closest("button, input")) return;
    press.current = { x: e.clientX, y: e.clientY, dragged: false, onWidget };
    drag.current = null;
  };
  const onWidgetMouseDown = beginPress(true);
  const onPanelHeaderMouseDown = beginPress(false);

  /** 自己挪窗口，不用系统拖动（原因见 tauri.ts）。拖动期间窗口要一直响应鼠标，可点区域先扩成整个窗口 */
  const startDrag = () => {
    const p = press.current;
    if (!p) return;
    p.dragged = true;
    drag.current = {
      ready: Promise.all([windowPosition(), cursorPosition()]).then(([win, cursor]) => ({ win, cursor })),
      pending: false,
      running: false,
    };
    void updateHitRects([{ x: 0, y: 0, w: WINDOW.width, h: WINDOW.height }]);
  };

  /** 每个鼠标事件只做个标记，真正挪窗口的循环同一时刻只跑一个，避免 IPC 堆积乱序 */
  const queueDragMove = () => {
    const d = drag.current;
    if (!d) return;
    d.pending = true;
    if (d.running) return;
    d.running = true;
    void (async () => {
      const { win, cursor } = await d.ready;
      while (d.pending && drag.current === d) {
        d.pending = false;
        const now = await cursorPosition();
        if (drag.current !== d) break;
        await setWindowPosition({ x: win.x + now.x - cursor.x, y: win.y + now.y - cursor.y });
      }
      d.running = false;
    })();
  };

  const onMouseMove = (e: MouseEvent) => {
    const p = press.current;
    if (p && !p.dragged && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_THRESHOLD) startDrag();
    if (p?.dragged) queueDragMove();
    else setInside(hitTest(rects, e.clientX, e.clientY));
  };

  const onMouseUp = () => {
    const p = press.current;
    press.current = null;
    if (p?.dragged) {
      // 可点区域恢复成当前形态的；窗口停下后 onMoved 那边会决定要不要换角
      void updateHitRects(hitRects(layoutRef.current.mode, layoutRef.current));
      return;
    }
    if (!p || !p.onWidget) return;
    setMode(layoutRef.current.mode === "details" ? (inside.current ? "hover" : "idle") : "details");
  };

  // ---- 摆放：小鸡贴在窗口对应的角上，气泡和面板按方向展开 ----
  const theme = { "--accent": info.accent, "--accent-soft": `${info.accent}2e` } as CSSProperties;

  return (
    <div
      className={`window mode-${mode}`}
      style={theme}
      onMouseMove={onMouseMove}
      onMouseLeave={() => setInside(false)}
      onMouseUp={onMouseUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="widget" style={toStyle(rectOf("widget", layout))} onMouseDown={onWidgetMouseDown}>
        <Widget
          state={info.id}
          precip={precip}
          celsius={celsius}
          todayMin={today ? toCelsius(today.min, unit) : undefined}
          todayMax={today ? toCelsius(today.max, unit) : undefined}
          dimmed={!data}
          locked={weather.lockedState !== null}
        />
      </div>

      {mode === "hover" && (
        <div className="tipWrap" style={toStyle(rectOf("tip", layout))}>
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
        <div className="panelWrap" style={toStyle(rectOf("panel", layout))}>
          <DetailsPanel
            data={data}
            placeSource={weather.placeSource}
            stale={weather.stale}
            loading={weather.loading}
            error={weather.error}
            unit={weather.unit}
            onUnit={weather.setUnit}
            onPlace={weather.setPlace}
            lockedState={weather.lockedState}
            onLockedState={weather.setLockedState}
            settings={appSettings}
            onPinned={setPinned}
            onAutostart={setAutostart}
            onRefresh={weather.refresh}
            onClose={() => setMode("idle")}
            onDragMouseDown={onPanelHeaderMouseDown}
          />
        </div>
      )}
    </div>
  );
}
