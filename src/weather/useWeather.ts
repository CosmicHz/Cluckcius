import { useCallback, useEffect, useRef, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import type { ChickenState } from "../mascot/states";
import { onTrayRefresh } from "../platform/tauri";
import {
  readSettings,
  readWeatherCache,
  writeSettings,
  writeWeatherCache,
} from "../platform/store";
import { FALLBACK_PLACE, locateByIp } from "./geocode";
import { fetchForecast } from "./openMeteo";
import type { Place, PlaceSource, Unit, WeatherData } from "./types";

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
  placeSource: PlaceSource;
  unit: Unit;
  /** 锁定的小鸡状态；null 表示跟着温度走 */
  lockedState: ChickenState | null;
}

export interface WeatherActions {
  refresh: () => Promise<void>;
  setPlace: (place: Place) => Promise<void>;
  setUnit: (unit: Unit) => Promise<void>;
  setLockedState: (state: ChickenState | null) => Promise<void>;
}

const samePlace = (a: Place, b: Place) => a.latitude === b.latitude && a.longitude === b.longitude;

/**
 * 天气数据。
 * 启动：手选的城市直接用；否则每次都重新 IP 定位（定位不到才退回上次的城市或默认北京）。
 * 缓存只在地点一致时才先显示，避免闪一下别的城市。
 * 之后每 15 分钟自动刷新（失败则每分钟重试）。
 */
export function useWeather(): WeatherState & WeatherActions {
  const [data, setData] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(false);
  const [stale, setStale] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [place, setPlaceState] = useState<Place | null>(null);
  const [placeSource, setPlaceSource] = useState<PlaceSource>("auto");
  const [unit, setUnitState] = useState<Unit>("c");
  const [lockedState, setLockedStateState] = useState<ChickenState | null>(null);

  const inflight = useRef<Promise<void> | null>(null);
  // refresh 只依赖最新的 place/unit，不重建函数
  const latest = useRef({ place, unit });
  latest.current = { place, unit };

  // 启动：确定地点 → 读缓存 → 触发刷新
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const settings = await readSettings();
      if (cancelled) return;
      setUnitState(settings.unit);
      setLockedStateState(settings.lockedState);

      let next: Place;
      let source: PlaceSource;
      if (settings.place && settings.placeSource === "user") {
        next = settings.place;
        source = "user";
      } else {
        const detected = await locateByIp();
        if (cancelled) return;
        if (detected) {
          next = detected;
          source = "auto";
        } else if (settings.place) {
          next = settings.place;
          source = settings.placeSource;
        } else {
          next = FALLBACK_PLACE;
          source = "fallback";
        }
        await writeSettings({ ...settings, place: next, placeSource: source });
        if (cancelled) return;
      }
      setPlaceState(next);
      setPlaceSource(source);

      const cached = await readWeatherCache();
      if (!cancelled && cached && samePlace(cached.place, next)) setData(cached);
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
    setPlaceSource("user");
    const settings = await readSettings();
    await writeSettings({ ...settings, place: next, placeSource: "user" });
  }, []);

  const setUnit = useCallback(async (next: Unit) => {
    setUnitState(next);
    const settings = await readSettings();
    await writeSettings({ ...settings, unit: next });
  }, []);

  const setLockedState = useCallback(async (next: ChickenState | null) => {
    setLockedStateState(next);
    const settings = await readSettings();
    await writeSettings({ ...settings, lockedState: next });
  }, []);

  return {
    data,
    loading,
    stale,
    error,
    place,
    placeSource,
    unit,
    lockedState,
    refresh,
    setPlace,
    setUnit,
    setLockedState,
  };
}
