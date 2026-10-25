"use client";

import { CalendarDays, Settings, Trophy } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, useApi } from "@/lib/api-client";
import { haptic, waitForWebApp } from "@/lib/telegram";
import type { Me, Settings as UserSettings } from "@/lib/types";
import { BottomNav } from "./BottomNav";
import { OnlyTelegram } from "./OnlyTelegram";
import { Button, ErrorText, Spinner } from "./ui";

const TABS = [
  { href: "/", label: "O'yinlar", icon: CalendarDays },
  { href: "/table", label: "Jadval", icon: Trophy },
  { href: "/settings", label: "Sozlamalar", icon: Settings },
];

type MeContextValue = {
  me: Me;
  reload: () => void;
  /** Sozlamani darhol o'zgartiradi va saqlaydi; xato bo'lsa — qaytaradi. */
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  /** Jamoani sevimlilarga qo'shadi yoki olib tashlaydi. */
  toggleFavorite: (teamId: number) => Promise<void>;
};

const MeContext = createContext<MeContextValue | null>(null);

export function useMe() {
  const ctx = useContext(MeContext);
  if (!ctx) throw new Error("useMe AppShell ichida ishlatilishi kerak");
  return ctx;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  // null — hali aniqlanmagan. Lokal ishlab chiqishda brauzerdan ham ochiladi.
  const [inTelegram, setInTelegram] = useState<boolean | null>(null);
  const { data: me, setData, error, reload } = useApi<Me>(inTelegram ? "/api/me" : null);

  useEffect(() => {
    waitForWebApp().then((app) => {
      setInTelegram(!!app || process.env.NODE_ENV !== "production");
      app?.ready();
      app?.expand();
      // Ilova faqat yorug' mavzuda: Telegram sarlavhasi va foni ham shunga moslanadi.
      if (app?.isVersionAtLeast("6.1")) {
        app.setHeaderColor("#f4f4f5");
        app.setBackgroundColor("#f4f4f5");
      }
    });
  }, []);

  // Ichki sahifalarda Telegram'ning "Orqaga" tugmasi.
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    waitForWebApp().then((app) => {
      if (cancelled || !app?.isVersionAtLeast("6.1")) return;
      const isRoot = TABS.some((t) => t.href === pathname);
      const goBack = () => router.back();
      if (isRoot) {
        app.BackButton.hide();
      } else {
        app.BackButton.show();
        app.BackButton.onClick(goBack);
        cleanup = () => app.BackButton.offClick(goBack);
      }
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [pathname, router]);

  const setSettings = useCallback(
    (settings: UserSettings) => setData((prev) => (prev ? { ...prev, settings } : prev)),
    [setData],
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      if (!me) return;
      const prev = me.settings;
      setSettings({ ...prev, ...patch });
      haptic("tap");
      try {
        const res = await api<{ settings: UserSettings }>("/api/me", { method: "PATCH", body: patch });
        setSettings(res.settings);
      } catch (err) {
        haptic("error");
        setSettings(prev);
        throw err;
      }
    },
    [me, setSettings],
  );

  const toggleFavorite = useCallback(
    async (teamId: number) => {
      if (!me) return;
      const prev = me.settings;
      const favorites = prev.favorites.includes(teamId)
        ? prev.favorites.filter((id) => id !== teamId)
        : [...prev.favorites, teamId];
      setSettings({ ...prev, favorites });
      haptic("success");
      try {
        const res = await api<{ settings: UserSettings }>("/api/favorites", {
          method: "POST",
          body: { teamId },
        });
        setSettings(res.settings);
      } catch (err) {
        haptic("error");
        setSettings(prev);
        throw err;
      }
    },
    [me, setSettings],
  );

  if (inTelegram === false) {
    return (
      <main className="mx-auto w-full max-w-xl px-4">
        <OnlyTelegram />
      </main>
    );
  }

  if (!me) {
    return (
      <main className="mx-auto w-full max-w-xl space-y-3 px-4 pt-10">
        {error ? (
          <>
            <ErrorText>{error}</ErrorText>
            <Button className="w-full" onClick={reload}>
              Qayta urinish
            </Button>
          </>
        ) : (
          <Spinner />
        )}
      </main>
    );
  }

  return (
    <MeContext.Provider value={{ me, reload, updateSettings, toggleFavorite }}>
      <main className="mx-auto w-full max-w-xl px-4 pt-5 pb-28">{children}</main>
      <BottomNav
        items={TABS.map((tab) => ({
          key: tab.href,
          href: tab.href,
          label: tab.label,
          icon: tab.icon,
          active: tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href),
        }))}
      />
    </MeContext.Provider>
  );
}
