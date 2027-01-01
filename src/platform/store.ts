import { load } from "@tauri-apps/plugin-store";
import type { Unit, Place, WeatherData } from "../weather/types";
import { isTauri } from "./http";

/** 持久化的用户设置（settings.json 的 `settings` 键） */
export interface StoredSettings {
  /** 用户选择的城市；null 表示还没定过（首次启动走 IP 定位） */
  place: Place | null;
  unit: Unit;
  /** 窗口左上角的物理像素坐标 */
  window: { x: number; y: number } | null;
}

export const DEFAULT_SETTINGS: StoredSettings = {
  place: null,
  unit: "c",
  window: null,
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
  return { ...DEFAULT_SETTINGS, ...stored };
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
