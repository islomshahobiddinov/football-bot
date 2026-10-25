"use client";

import { useEffect, useState } from "react";

/** Joriy vaqt, har daqiqada yangilanadi (kechikkan tasklar o'z-o'zidan qizarishi uchun). */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
