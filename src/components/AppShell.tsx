"use client";

import { ChessKnight, Clapperboard, Crosshair, Goal, HandFist } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, useApi } from "@/lib/api-client";
import { haptic, waitForWebApp } from "@/lib/telegram";
import type { Me, Settings as UserSettings } from "@/lib/types";
import { BottomNav } from "./BottomNav";
import { OnlyTelegram } from "./OnlyTelegram";
import { Button, ErrorText, Spinner } from "./ui";

// Pastki menyu — faqat bo'limlar. Jadval — Futbol ichida (O'yinlar | Jadval),
// sozlamalar — sarlavhadagi ⚙️ tugmasi (Telegram'ning "Orqaga" tugmasi bilan qaytiladi).
const TABS = [
  { href: "/", label: "Futbol", icon: Goal, match: ["/table", "/teams"] },
  { href: "/cs2", label: "CS2", icon: Crosshair },
  { href: "/chess", label: "Shaxmat", icon: ChessKnight },
  { href: "/mma", label: "Janglar", icon: HandFist },
  { href: "/kino", label: "Kino", icon: Clapperboard },
];

// Bo'limlarning ikkinchi asosiy sahifalari: "Orqaga" tugmasi kerak emas.
const ROOTS = [...TABS.map((t) => t.href), "/table", "/cs2/tournaments"];

type MeContextValue = {
  me: Me;
  reload: () => void;
  /** Sozlamani darhol o'zgartiradi va saqlaydi; xato bo'lsa — qaytaradi. */
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  /** Jamoani sevimlilarga qo'shadi yoki olib tashlaydi. */
  toggleFavorite: (teamId: number) => Promise<void>;
  /** CS2 jamoasini sevimlilarga qo'shadi yoki olib tashlaydi. */
  toggleCsFavorite: (teamId: number) => Promise<void>;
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
  // null — hali aniqlanmagan. Ilova faqat Telegram ichida ishlaydi.
  const [inTelegram, setInTelegram] = useState<boolean | null>(null);
  const { data: me, setData, error, reload } = useApi<Me>(inTelegram ? "/api/me" : null);

  useEffect(() => {
    waitForWebApp().then((app) => {
      setInTelegram(!!app);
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
      const isRoot = ROOTS.includes(pathname);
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

  /** Futbol (`favorites`) yoki CS2 (`csFavorites`) sevimlilari: darhol o'zgaradi, so'ng saqlanadi. */
  const toggleIn = useCallback(
    async (field: "favorites" | "csFavorites", endpoint: string, teamId: number) => {
      if (!me) return;
      const prev = me.settings;
      const list = prev[field].includes(teamId)
        ? prev[field].filter((id) => id !== teamId)
        : [...prev[field], teamId];
      setSettings({ ...prev, [field]: list });
      haptic("success");
      try {
        const res = await api<{ settings: UserSettings }>(endpoint, {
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
  const toggleFavorite = useCallback((teamId: number) => toggleIn("favorites", "/api/favorites", teamId), [toggleIn]);
  const toggleCsFavorite = useCallback(
    (teamId: number) => toggleIn("csFavorites", "/api/cs2/favorites", teamId),
    [toggleIn],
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
    <MeContext.Provider value={{ me, reload, updateSettings, toggleFavorite, toggleCsFavorite }}>
      <main className="mx-auto w-full max-w-xl px-4 pt-5 pb-28">{children}</main>
      <BottomNav
        items={TABS.map((tab) => ({
          key: tab.href,
          href: tab.href,
          label: tab.label,
          icon: tab.icon,
          active:
            (tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href)) ||
            !!tab.match?.some((p) => pathname.startsWith(p)),
        }))}
      />
    </MeContext.Provider>
  );
}
