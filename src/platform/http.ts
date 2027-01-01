import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

/** 是否运行在 Tauri WebView 里（否则就是浏览器预览） */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * GET 请求。Tauri 下走 plugin-http（绕过 CORS、受 capabilities 域名白名单约束），
 * 浏览器预览时退回原生 fetch（Open-Meteo 允许跨域）。
 */
export async function httpGet(url: string, timeoutMs = 10_000): Promise<Response> {
  const request = isTauri()
    ? tauriFetch(url, { connectTimeout: timeoutMs })
    : fetch(url);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("请求超时")), timeoutMs);
  });
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
