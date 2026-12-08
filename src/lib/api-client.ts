"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { waitForWebApp } from "./telegram";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const initData = (await waitForWebApp())?.initData;
  if (initData) headers.Authorization = `tma ${initData}`;
  const isForm = options.body instanceof FormData;
  if (options.body !== undefined && !isForm) {
    headers["Content-Type"] = "application/json";
  }

  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? "GET",
      headers,
      body: isForm
        ? (options.body as FormData)
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "Internet aloqasi yo'q");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.error ?? "Xatolik yuz berdi", data.code);
  }
  return data as T;
}

/** Oddiy GET so'rov uchun hook. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  // Oxirgi tugallangan so'rov kaliti; joriy kalitdan farq qilsa — yuklanmoqda.
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const key = path === null ? null : `${path}#${version}`;

  useEffect(() => {
    if (path === null || key === null) return;
    let cancelled = false;
    api<T>(path)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setError(null);
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setDoneKey(key));
    return () => {
      cancelled = true;
    };
  }, [path, key]);

  const loading = key !== null && doneKey !== key;
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, setData, error, loading, reload };
}

/** Avtomatik yangilanish oralig'i: bazadagi ma'lumot cron bilan (~10 daqiqada) yangilanadi. */
const AUTO_RELOAD_MS = 5 * 60_000;

/**
 * `enabled` bo'lsa, `reload` har 5 daqiqada chaqiriladi — faqat ilova ekranda ko'rinib turganda
 * (fonda yoki telefon qulflanganda serverga so'rov ketmaydi). Ilova qayta ochilganda
 * oxirgi yangilanishdan 5 daqiqa o'tgan bo'lsa, darhol yangilanadi.
 */
export function useAutoReload(enabled: boolean, reload: () => void) {
  const last = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    last.current = Date.now();
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last.current < AUTO_RELOAD_MS - 1000) return;
      last.current = Date.now();
      reload();
    };
    const timer = setInterval(tick, AUTO_RELOAD_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [enabled, reload]);
}
