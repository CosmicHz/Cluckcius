import { load } from "@tauri-apps/plugin-store";
import { isChickenState, type ChickenState } from "../mascot/states";
import type { Place, PlaceSource, Unit, WeatherData } from "../weather/types";
import { isTauri } from "./http";

/** 持久化的用户设置（settings.json 的 `settings` 键） */
export interface StoredSettings {
  /** 当前城市；null 表示还没有 */
  place: Place | null;
  /** 城市来源，决定启动时要不要重新定位；旧版本没有这个字段，当作 auto */
  placeSource: PlaceSource;
  unit: Unit;
  /** 小鸡左上角的屏幕坐标（物理像素） */
  window: { x: number; y: number } | null;
  /** 锁定的小鸡状态，不再随温度变；null 表示跟着温度走。旧版本没有这个字段 */
  lockedState: ChickenState | null;
}

export const DEFAULT_SETTINGS: StoredSettings = {
  place: null,
  placeSource: "auto",
  unit: "c",
  window: null,
  lockedState: null,
};

/** 只用到 Store 的这三个方法，方便浏览器预览时用 localStorage 顶替 */
interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  save(): Promise<void>;
}

let storePromise: Promise<KeyValueStore> | null = null;

function openStore(): Promise<KeyValueStore> {
  if (isTauri()) return load("settings.json", { autoSave: false });
  const prefix = "clucksius:";
  return Promise.resolve({
    async get<T>(key: string) {
      const raw = localStorage.getItem(prefix + key);
      return raw === null ? undefined : (JSON.parse(raw) as T);
    },
    async set(key: string, value: unknown) {
      localStorage.setItem(prefix + key, JSON.stringify(value));
    },
    async save() {
      /* localStorage 写入即持久 */
    },
  });
}

function getStore(): Promise<KeyValueStore> {
  storePromise ??= openStore();
  return storePromise;
}

export async function readSettings(): Promise<StoredSettings> {
  const stored = await getStore().then((s) => s.get<Partial<StoredSettings>>("settings"));
  // 旧版本存的 place 没有来源信息：除了明确的 user，一律按 auto 处理（启动时重新定位）
  const merged: StoredSettings = { ...DEFAULT_SETTINGS, ...stored };
  if (stored && stored.placeSource === undefined) {
    merged.placeSource = "auto";
  }
  // 锁定状态不合法（旧版本的数据、手改坏了）就当没锁定
  if (!isChickenState(merged.lockedState)) {
    merged.lockedState = null;
  }
  return merged;
}

export async function writeSettings(settings: StoredSettings): Promise<void> {
  const store = await getStore();
  await store.set("settings", settings);
  await store.save();
}

export async function readWeatherCache(): Promise<WeatherData | null> {
  return (await getStore().then((s) => s.get<WeatherData>("weather"))) ?? null;
}

export async function writeWeatherCache(data: WeatherData): Promise<void> {
  const store = await getStore();
  await store.set("weather", data);
  await store.save();
}
