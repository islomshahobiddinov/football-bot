"use client";

import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { Crest } from "@/components/Crest";
import { Button, Card, ErrorText, IconButton, PageHeader, SectionTitle } from "@/components/ui";
import { api, useApi } from "@/lib/api-client";
import { CS_TIER_INFO, CS_TIERS, LEAGUE_CODES, leagueLabel, type CsTier } from "@/lib/format";
import type { CsTeamRef, Settings, Team, YoutubeChannelItem } from "@/lib/types";

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
        checked ? "bg-accent" : "bg-line"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}

function Row({
  title,
  hint,
  checked,
  onChange,
}: {
  title: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p>{title}</p>
        {hint && <p className="text-sm text-hint">{hint}</p>}
      </div>
      <Switch checked={checked} onChange={onChange} label={title} />
    </li>
  );
}

const NOTIFY_ROWS: { key: keyof Settings; title: string; hint: string }[] = [
  { key: "notifySoon", title: "⏰ 1 soat oldin", hint: "O'yin boshlanishidan oldin eslatma va tarkiblar" },
  { key: "notifyStart", title: "🟢 Boshlanganda", hint: "Hakam hushtagi chalinishi bilan" },
  { key: "notifyEnd", title: "🏁 Tugaganda", hint: "Yakuniy hisob bilan" },
];

function FavoritesCard() {
  const { me, toggleFavorite } = useMe();
  const favorites = me.settings.favorites;
  // Sevimlilar o'zgarsa ro'yxat qayta yuklanadi.
  const { data } = useApi<{ teams: Team[] }>(`/api/favorites?v=${favorites.join(",")}`);
  const teams = (data?.teams ?? []).filter((t) => favorites.includes(t.id));

  return (
    <div className="space-y-1.5">
      <SectionTitle count={favorites.length}>⭐ Sevimli jamoalar</SectionTitle>
      <Card className="py-1">
        {teams.length ? (
          <ul className="divide-y divide-line">
            {teams.map((t) => (
              <li key={t.id} className="flex items-center gap-2 py-1.5">
                <Crest src={t.crest} />
                <span className="min-w-0 flex-1 truncate">{t.shortName}</span>
                <IconButton icon={X} label="Olib tashlash" onClick={() => toggleFavorite(t.id).catch(() => {})} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-3 text-sm text-hint">
            Hali tanlanmagan.{" "}
            <Link href="/table" className="text-link">
              Jadval
            </Link>{" "}
            sahifasida ⭐ ni bosib qo&apos;shing.
          </p>
        )}
      </Card>
    </div>
  );
}

function CsFavoritesCard() {
  const { me, toggleCsFavorite } = useMe();
  const favorites = me.settings.csFavorites;
  const { data } = useApi<{ teams: (CsTeamRef & { id: number })[] }>(`/api/cs2/favorites?v=${favorites.join(",")}`);
  const teams = (data?.teams ?? []).filter((t) => favorites.includes(t.id));

  return (
    <div className="space-y-1.5">
      <SectionTitle count={favorites.length}>⭐ Sevimli CS2 jamoalari</SectionTitle>
      <Card className="py-1">
        {teams.length ? (
          <ul className="divide-y divide-line">
            {teams.map((t) => (
              <li key={t.id} className="flex items-center gap-2 py-1.5">
                <Crest src={t.logo} />
                <Link href={`/cs2/teams/${t.id}`} className="min-w-0 flex-1 truncate active:opacity-60">
                  {t.name}
                </Link>
                <IconButton icon={X} label="Olib tashlash" onClick={() => toggleCsFavorite(t.id).catch(() => {})} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-3 text-sm text-hint">
            Hali tanlanmagan. Jamoa sahifasida (
            <Link href="/cs2" className="text-link">
              CS2
            </Link>{" "}
            → o&apos;yin → jamoa) ⭐ ni bosing.
          </p>
        )}
      </Card>
    </div>
  );
}

function YoutubeCard() {
  const { me, updateSettings } = useMe();
  const { data, setData, error: loadError } = useApi<{ channels: YoutubeChannelItem[] }>("/api/youtube");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const channels = data?.channels ?? [];

  async function change(method: "POST" | "DELETE", body: { url: string } | { id: string }) {
    setBusy(true);
    setError(null);
    try {
      setData(await api<{ channels: YoutubeChannelItem[] }>("/api/youtube", { method, body }));
      if (method === "POST") setUrl("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <SectionTitle count={channels.length}>▶️ YouTube kanallar</SectionTitle>
      <Card className="space-y-2 py-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim()) void change("POST", { url });
          }}
        >
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="youtube.com/@kanal yoki @kanal"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 text-fg outline-none transition-colors placeholder:text-hint/50 focus:border-hint"
          />
          <Button type="submit" icon={Plus} loading={busy} disabled={!url.trim()}>
            Qoʻshish
          </Button>
        </form>
        <ErrorText>{error ?? loadError}</ErrorText>
        {channels.length ? (
          <ul className="divide-y divide-line">
            {channels.map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-1.5">
                <Crest src={c.avatar} size={28} />
                <a
                  href={`https://www.youtube.com/channel/${c.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate active:opacity-60"
                >
                  {c.title}
                </a>
                <IconButton
                  icon={X}
                  label="Olib tashlash"
                  disabled={busy}
                  onClick={() => void change("DELETE", { id: c.id })}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-hint">
            Kanal havolasini yoki undagi istalgan video havolasini qoʻying — yangi video chiqishi bilan xabar keladi.
          </p>
        )}
      </Card>
      <Card className="py-1">
        <ul>
          <Row
            title="📱 Shorts ham"
            hint="Qisqa videolar haqida ham xabar"
            checked={me.settings.youtubeShorts}
            onChange={(v) => updateSettings({ youtubeShorts: v }).catch((err: Error) => setError(err.message))}
          />
        </ul>
      </Card>
      <p className="px-1 text-xs text-hint">Kanallar 10 daqiqada bir tekshiriladi.</p>
    </div>
  );
}

export default function SettingsPage() {
  const { me, updateSettings } = useMe();
  const s = me.settings;
  const [error, setError] = useState<string | null>(null);

  function update(patch: Partial<Settings>) {
    setError(null);
    updateSettings(patch).catch((err: Error) => setError(err.message));
  }

  function toggleLeague(code: (typeof LEAGUE_CODES)[number], on: boolean) {
    update({ leagues: LEAGUE_CODES.filter((l) => (l === code ? on : s.leagues.includes(l))) });
  }

  function toggleTier(tier: CsTier, on: boolean) {
    update({ csTiers: CS_TIERS.filter((t) => (t === tier ? on : s.csTiers.includes(t))) });
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Sozlamalar" subtitle="Bot xabarlari" />
      <ErrorText>{error}</ErrorText>

      <div className="space-y-1.5">
        <SectionTitle>⚽️ Chempionatlar</SectionTitle>
        <Card className="py-1">
          <ul className="divide-y divide-line">
            {LEAGUE_CODES.map((code) => (
              <Row
                key={code}
                title={leagueLabel(code)}
                checked={s.leagues.includes(code)}
                onChange={(v) => toggleLeague(code, v)}
              />
            ))}
          </ul>
        </Card>
      </div>

      <div className="space-y-1.5">
        <SectionTitle>🎮 CS2 turnirlari</SectionTitle>
        <Card className="py-1">
          <ul className="divide-y divide-line">
            {CS_TIERS.map((tier) => (
              <Row
                key={tier}
                title={CS_TIER_INFO[tier].name}
                hint={CS_TIER_INFO[tier].hint}
                checked={s.csTiers.includes(tier)}
                onChange={(v) => toggleTier(tier, v)}
              />
            ))}
            <Row
              title="▶️ Xarita boshlanganda"
              hint="2-xaritadan: nomi, hisob va vaziyat (1-xarita — oʻyin boshlanganda)"
              checked={s.csNotifyMapStart}
              onChange={(v) => update({ csNotifyMapStart: v })}
            />
            <Row
              title="🗺 Har bir xarita natijasi"
              hint="BO3/BO5 o'yinlarda xarita tugashi bilan hisob"
              checked={s.csNotifyMaps}
              onChange={(v) => update({ csNotifyMaps: v })}
            />
          </ul>
        </Card>
        {!me.csReady && (
          <p className="px-1 text-sm text-danger">Serverda PANDASCORE_TOKEN sozlanmagan — CS2 ma&apos;lumotlari yuklanmaydi.</p>
        )}
      </div>

      <div className="space-y-1.5">
        <SectionTitle>🔔 Xabarlar</SectionTitle>
        <Card className="py-1">
          <ul className="divide-y divide-line">
            {NOTIFY_ROWS.map((r) => (
              <Row
                key={r.key}
                title={r.title}
                hint={r.hint}
                checked={s[r.key] as boolean}
                onChange={(v) => update({ [r.key]: v })}
              />
            ))}
            <Row
              title="⭐ Faqat sevimli jamoalar"
              hint="Xabarlar faqat ular ishtirok etgan o'yinlar uchun"
              checked={s.onlyFavorites}
              onChange={(v) => update({ onlyFavorites: v })}
            />
          </ul>
        </Card>
        {s.onlyFavorites && !s.favorites.length && (
          <p className="px-1 text-sm text-danger">Sevimli jamoa tanlanmagan — xabar kelmaydi.</p>
        )}
      </div>

      <div className="space-y-1.5">
        <SectionTitle>♟ Shaxmat natijalari</SectionTitle>
        <Card className="py-1">
          <ul className="divide-y divide-line">
            <Row
              title="🏁 Tur natijalari"
              hint="Elita turnirlarda tur tugashi bilan: natijalar va jadval"
              checked={s.chessRounds}
              onChange={(v) => update({ chessRounds: v })}
            />
            <Row
              title="🇺🇿 Oʻzbek shaxmatchilari"
              hint="Har bir partiyasi tugashi bilan"
              checked={s.chessUzb}
              onChange={(v) => update({ chessUzb: v })}
            />
          </ul>
        </Card>
        <p className="px-1 text-xs text-hint">Turnirlar va jadvallar — botda /chess.</p>
      </div>

      <div className="space-y-1.5">
        <SectionTitle>🥊 MMA va boks</SectionTitle>
        <Card className="py-1">
          <ul className="divide-y divide-line">
            <Row
              title="UFC"
              hint="1 soat oldin (asosiy kard) va turnir yakunlanganda — barcha natijalar"
              checked={s.mmaUfc}
              onChange={(v) => update({ mmaUfc: v })}
            />
            <Row
              title="PFL"
              hint="1 soat oldin (asosiy kard) va turnir yakunlanganda — barcha natijalar"
              checked={s.mmaPfl}
              onChange={(v) => update({ mmaPfl: v })}
            />
            <Row
              title="Boks"
              hint="Titul janglari, 🇺🇿 oʻzbek bokschilari va yirik turnirlar: 1 soat oldin va natijalar"
              checked={s.mmaBoxing}
              onChange={(v) => update({ mmaBoxing: v })}
            />
            <Row
              title="Octagon"
              hint="1 soat oldin va natijalar saytga kiritilganda (odatda bir necha kun keyin)"
              checked={s.mmaOctagon}
              onChange={(v) => update({ mmaOctagon: v })}
            />
            <Row
              title="🥊 Har bir jang natijasi"
              hint="UFC/PFL asosiy kard va 🇺🇿 oʻzbek jangchilari (boksda ham) janglari tugashi bilan"
              checked={s.mmaFights}
              onChange={(v) => update({ mmaFights: v })}
            />
          </ul>
        </Card>
      </div>

      <div className="space-y-1.5">
        <SectionTitle>📰 Yangiliklar</SectionTitle>
        <Card className="py-1">
          <ul className="divide-y divide-line">
            <Row
              title="⚽️ Futbol"
              hint="sports.uz — chiqishi bilan"
              checked={s.newsFootball}
              onChange={(v) => update({ newsFootball: v })}
            />
            <Row
              title="🎮 CS2"
              hint="dust2.us — o'zbekchaga avtomatik tarjima"
              checked={s.newsCs}
              onChange={(v) => update({ newsCs: v })}
            />
            <Row
              title="♟ Shaxmat"
              hint="sports.uz va chess.com (tarjima)"
              checked={s.newsChess}
              onChange={(v) => update({ newsChess: v })}
            />
          </ul>
        </Card>
      </div>

      <div className="space-y-1.5">
        <SectionTitle>🎬 Tarjima kinolar</SectionTitle>
        <Card className="py-1">
          <ul className="divide-y divide-line">
            <Row
              title="🎬 Kino va multfilmlar"
              hint="asilmedia, uzmovi, uzfilms, kinoxit — koʻrish havolasi bilan"
              checked={s.movieFilms}
              onChange={(v) => update({ movieFilms: v })}
            />
            <Row
              title="📺 Seriallar"
              hint="Yangi qoʻshilgan seriallar"
              checked={s.movieSerials}
              onChange={(v) => update({ movieSerials: v })}
            />
          </ul>
        </Card>
      </div>

      <YoutubeCard />
      <FavoritesCard />
      <CsFavoritesCard />

      {!me.botReady && (
        <p className="px-1 text-sm text-danger">Serverda BOT_TOKEN sozlanmagan — bot xabarlari yuborilmaydi.</p>
      )}
    </div>
  );
}
