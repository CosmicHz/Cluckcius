import { useCallback, useEffect, useRef, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { onTrayRefresh } from "../platform/tauri";
import {
  readSettings,
  readWeatherCache,
  writeSettings,
  writeWeatherCache,
} from "../platform/store";
import { FALLBACK_PLACE, locateByIp } from "./geocode";
import { fetchForecast } from "./openMeteo";
import type { Place, Unit, WeatherData } from "./types";

const REFRESH_MS = 15 * 60_000;
/** 失败后多久重试 */
const RETRY_MS = 60_000;

export interface WeatherState {
  data: WeatherData | null;
  loading: boolean;
  /** 数据不是最新的（刚启动用的缓存，或刷新失败） */
  stale: boolean;
  error: string | null;
  /** null 表示还没定位好 */
  place: Place | null;
  unit: Unit;
}

export interface WeatherActions {
  refresh: () => Promise<void>;
  setPlace: (place: Place) => Promise<void>;
  setUnit: (unit: Unit) => Promise<void>;
}

/**
 * 天气数据：启动先用缓存，再按 已保存城市 → IP 定位 → 兜底北京 的顺序确定地点并刷新，
 * 之后每 15 分钟自动刷新（失败则每分钟重试）。
 */
export function useWeather(): WeatherState & WeatherActions {
  const [data, setData] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(false);
  const [stale, setStale] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [place, setPlaceState] = useState<Place | null>(null);
  const [unit, setUnitState] = useState<Unit>("c");

  const inflight = useRef<Promise<void> | null>(null);
  // refresh 只依赖最新的 place/unit，不重建函数
  const latest = useRef({ place, unit });
  latest.current = { place, unit };

  // 启动：读缓存和设置；没有城市就定位
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [settings, cached] = await Promise.all([readSettings(), readWeatherCache()]);
      if (cancelled) return;
      if (cached) setData(cached);
      setUnitState(settings.unit);

      let next = settings.place;
      if (!next) {
        next = (await locateByIp()) ?? FALLBACK_PLACE;
        if (cancelled) return;
        await writeSettings({ ...settings, place: next });
      }
      if (!cancelled) setPlaceState(next);
    })().catch((e) => setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(async () => {
    const { place: p, unit: u } = latest.current;
    if (!p) return;
    // 已有请求在飞就等它，不重复发
    if (inflight.current) return inflight.current;

    const run = (async () => {
      setLoading(true);
      try {
        const fresh = await fetchForecast(p, u);
        setData(fresh);
        setStale(false);
        setError(null);
        await writeWeatherCache(fresh);
      } catch (e) {
        // 失败就继续用旧数据，只是标记为过期
        setStale(true);
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
        inflight.current = null;
      }
    })();
    inflight.current = run;
    await run;
  }, []);

  // 地点 / 单位确定或变化时刷新一次（首次定位完成也会触发）
  useEffect(() => {
    if (place) void refresh();
  }, [place, unit, refresh]);

  // 定时刷新；出错时缩短间隔
  useEffect(() => {
    const id = setInterval(() => void refresh(), error ? RETRY_MS : REFRESH_MS);
    return () => clearInterval(id);
  }, [error, refresh]);

  // 托盘"立即刷新"
  useEffect(() => {
    let unlisten: UnlistenFn | undefined;
    onTrayRefresh(() => void refresh()).then((f) => (unlisten = f));
    return () => unlisten?.();
  }, [refresh]);

  const setPlace = useCallback(async (next: Place) => {
    setPlaceState(next);
    const settings = await readSettings();
    await writeSettings({ ...settings, place: next });
  }, []);

  const setUnit = useCallback(async (next: Unit) => {
    setUnitState(next);
    const settings = await readSettings();
    await writeSettings({ ...settings, unit: next });
  }, []);

  return { data, loading, stale, error, place, unit, refresh, setPlace, setUnit };
}
