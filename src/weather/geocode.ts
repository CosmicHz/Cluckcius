import { httpGet } from "../platform/http";
import type { Place } from "./types";

const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const IP_TIMEOUT_MS = 3_000;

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
  const sources: Array<() => Promise<Place>> = [
    async () => {
      const res = await httpGet("https://ipapi.co/json/", IP_TIMEOUT_MS);
      if (!res.ok) throw new Error(String(res.status));
      const d = (await res.json()) as {
        city?: string;
        region?: string;
        country_name?: string;
        latitude?: number;
        longitude?: number;
      };
      return toPlace(d.city, d.region, d.country_name, d.latitude, d.longitude);
    },
    async () => {
      const res = await httpGet(
        "http://ip-api.com/json/?lang=zh-CN&fields=status,city,regionName,country,lat,lon",
        IP_TIMEOUT_MS,
      );
      if (!res.ok) throw new Error(String(res.status));
      const d = (await res.json()) as {
        status: string;
        city?: string;
        regionName?: string;
        country?: string;
        lat?: number;
        lon?: number;
      };
      if (d.status !== "success") throw new Error(d.status);
      return toPlace(d.city, d.regionName, d.country, d.lat, d.lon);
    },
  ];

  for (const source of sources) {
    try {
      return await source();
    } catch {
      // 换下一个来源
    }
  }
  return null;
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
