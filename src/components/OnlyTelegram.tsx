"use client";

import { Send } from "lucide-react";
import { useApi } from "@/lib/api-client";

/** Ilova Telegram'dan tashqarida (oddiy brauzerda) ochilganda. */
export function OnlyTelegram() {
  const { data } = useApi<{ url: string | null }>("/api/bot/link");

  return (
    <div className="space-y-6 pt-16 text-center">
      <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-section">
        <Send className="size-7 text-link" aria-hidden />
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Faqat Telegram orqali</h1>
        <p className="text-hint">Bu ilova Telegram bot ichida ochiladi.</p>
      </div>
      {data?.url && (
        <a
          href={data.url}
          className="flex h-12 items-center justify-center rounded-lg bg-accent font-medium text-accent-fg"
        >
          Botni ochish
        </a>
      )}
    </div>
  );
}
