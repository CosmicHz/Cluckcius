import { httpGet } from "../platform/http";
import type { Place } from "./types";

const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const IP_TIMEOUT_MS = 5_000;

/** IP 定位全部失败时的兜底 */
export const FALLBACK_PLACE: Place = {
  name: "北京",
  admin1: "北京",
  country: "中国",
  latitude: 39.9042,
  longitude: 116.4074,
};

interface GeoResult {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
}

/** 城市名搜索（中文结果），空输入返回空数组 */
export async function searchCities(query: string): Promise<Place[]> {
  const q = query.trim();
  if (!q) return [];
  const params = new URLSearchParams({ name: q, count: "8", language: "zh", format: "json" });
  const res = await httpGet(`${GEOCODING_URL}?${params.toString()}`);
  if (!res.ok) throw new Error(`地理编码服务返回 ${res.status}`);
  const data = (await res.json()) as { results?: GeoResult[] };
  return (data.results ?? []).map((r) => ({
    name: r.name,
    admin1: r.admin1,
    country: r.country,
    latitude: r.latitude,
    longitude: r.longitude,
  }));
}

/** 卡片上显示的地名："北京"、"广东 · 深圳" */
export function describePlace(place: Place): string {
  return place.admin1 && place.admin1 !== place.name
    ? `${place.admin1} · ${place.name}`
    : place.name;
}

let ipLocation: Promise<Place | null> | null = null;

/** IP 定位：多个来源依次尝试，都失败返回 null。同一次会话只请求一次。 */
export function locateByIp(): Promise<Place | null> {
  ipLocation ??= locate().catch(() => null);
  return ipLocation;
}

async function locate(): Promise<Place | null> {
  // ip-api.com 国内直连快且有中文名；ipwho.is 作备用（英文 → 地理编码换中文）
  const sources: Array<() => Promise<Place>> = [ipApi, ipWhoIs];
  for (const source of sources) {
    try {
      return await source();
    } catch {
      // 换下一个来源
    }
  }
  return null;
}

async function ipApi(): Promise<Place> {
  const res = await httpGet(
    "http://ip-api.com/json/?lang=zh-CN&fields=status,city,regionName,country,lat,lon",
    IP_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`ip-api ${res.status}`);
  const d = (await res.json()) as {
    status: string;
    city?: string;
    regionName?: string;
    country?: string;
    lat?: number;
    lon?: number;
  };
  if (d.status !== "success") throw new Error(`ip-api ${d.status}`);
  return {
    ...toPlace(d.city, d.regionName, d.country, d.lat, d.lon),
    admin1: stripSuffix(d.regionName),
    name: stripSuffix(d.city) || "当前位置",
  };
}

/** 只给英文名；坐标用它自己的（就是 IP 所在地），中文地名通过 Open-Meteo 地理编码补 */
async function ipWhoIs(): Promise<Place> {
  const res = await httpGet("https://ipwho.is/", IP_TIMEOUT_MS);
  if (!res.ok) throw new Error(`ipwho ${res.status}`);
  const d = (await res.json()) as {
    success?: boolean;
    city?: string;
    region?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
  };
  const base = toPlace(d.city, d.region, d.country, d.latitude, d.longitude);
  if (!d.success) throw new Error("ipwho failed");
  try {
    const zh = (await searchCities(d.city ?? ""))[0];
    if (zh) return { ...zh, latitude: base.latitude, longitude: base.longitude };
  } catch {
    // 地理编码失败就保留英文
  }
  return base;
}

/** "广东省" → "广东"，"北京市" → "北京" */
export function stripSuffix(name?: string): string {
  return (name ?? "").replace(/(省|市|自治区|特别行政区)$/, "");
}

function toPlace(
  city: string | undefined,
  region: string | undefined,
  country: string | undefined,
  lat: number | undefined,
  lon: number | undefined,
): Place {
  if (typeof lat !== "number" || typeof lon !== "number") throw new Error("no coordinates");
  return { name: city || "当前位置", admin1: region, country, latitude: lat, longitude: lon };
}
