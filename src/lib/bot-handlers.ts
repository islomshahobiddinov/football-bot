import { LEAGUES, type League, type User } from "./db";
import {
  answerCallback,
  appButton,
  configureBot,
  editMessage,
  escapeHtml,
  sendMessage,
  type InlineKeyboard,
} from "./bot";
import {
  csLiveMatches,
  csMatchesOfDay,
  csNextMatches,
  csRecentResults,
  csTournament,
  csTournaments,
} from "./cs";
import { fetchRound, fetchStandings, fetchTour, trackedTours, upcomingTours } from "./chess";
import { gameLine, roundLabel, roundStart, standingsBlock, tourDates } from "./chess-messages";
import { isMmaEventId, mmaEvent, mmaSchedule } from "./mma";
import { mmaEventText } from "./mma-messages";
import { latestMovies, movieListText } from "./movies";
import { latestNews, newsListText } from "./news";
import { csGroupedLines, csMatchLine, csStandingsBlock, tournamentTitle } from "./cs-messages";
import {
  addDays,
  CS_TIER_INFO,
  CS_TIERS,
  formatDate,
  formatDay,
  formatTime,
  isCsTier,
  LEAGUE_INFO,
  MMA_PROMO_INFO,
  leagueLabel,
  shortDay,
  startOfDay,
} from "./format";
import {
  getStandings,
  liveMatches,
  matchesOfDay,
  nextMatches,
  recentResults,
} from "./matches";
import { groupedLines, standingsText } from "./messages";
import {
  isLeague,
  resolveOwner,
  toggleCsTier,
  toggleFavorite,
  toggleLeague,
  updateUser,
  type TelegramProfile,
} from "./users";

// https://core.telegram.org/bots/api#update — faqat kerakli maydonlar.
type Message = {
  message_id: number;
  chat: { id: number; type: string };
  from?: TelegramProfile;
  text?: string;
};
export type Update = {
  update_id: number;
  message?: Message;
  callback_query?: {
    id: string;
    from: TelegramProfile;
    message?: Message;
    data?: string;
  };
};

type View = { text: string; keyboard?: InlineKeyboard };

// Bazada 2 kun oldin va 7 kun keyingi o'yinlar bor.
const MIN_DAY = -2;
const MAX_DAY = 6;

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

function withApp(keyboard: InlineKeyboard = [], path = ""): InlineKeyboard | undefined {
  const app = appButton("📱 Ilovani ochish", path);
  if (app) keyboard.push([app]);
  return keyboard.length ? keyboard : undefined;
}

const NO_LEAGUES = "Siz hech qaysi chempionatni tanlamagansiz. /leagues — tanlash";

// ---- O'yinlar ---------------------------------------------------------------

async function dayView(user: User, offset: number): Promise<View> {
  const day = addDays(startOfDay(), offset);
  const list = await matchesOfDay(offset, user.leagues);
  const head = `📅 <b>${formatDay(day)}${offset >= -1 && offset <= 1 ? `, ${formatDate(day)}` : ""}</b>`;
  const body = !user.leagues.length
    ? NO_LEAGUES
    : list.length
      ? groupedLines(list, user.favorites).join("\n")
      : "Bu kuni o'yin yo'q.";

  const nav = [];
  if (offset > MIN_DAY) {
    nav.push({ text: `◀️ ${shortDay(addDays(day, -1))}`, callback_data: `day:${offset - 1}` });
  }
  nav.push({ text: "🔄", callback_data: `day:${offset}` });
  if (offset < MAX_DAY) {
    nav.push({ text: `${shortDay(addDays(day, 1))} ▶️`, callback_data: `day:${offset + 1}` });
  }
  return { text: `${head}\n\n${body}`, keyboard: withApp([nav]) };
}

async function liveView(user: User): Promise<View> {
  if (!user.leagues.length) return { text: NO_LEAGUES };
  const live = await liveMatches(user.leagues);
  const keyboard = withApp([[{ text: "🔄 Yangilash", callback_data: "live" }]]);
  if (live.length) {
    return {
      text: `🔴 <b>Jonli o'yinlar</b>\n\n${groupedLines(live, user.favorites).join("\n")}`,
      keyboard,
    };
  }
  const next = await nextMatches(user.leagues, 5);
  const lines = ["Hozir jonli o'yin yo'q."];
  if (next.length) {
    lines.push("", "<b>Yaqin o'yinlar:</b>");
    lines.push(
      ...next.map(
        (m) =>
          `${LEAGUE_INFO[m.league].flag} ${formatDay(m.kickoff)} ${formatTime(m.kickoff)} — ${escapeHtml(m.homeName)} – ${escapeHtml(m.awayName)}`,
      ),
    );
  }
  return { text: lines.join("\n"), keyboard };
}

async function resultsView(user: User): Promise<View> {
  if (!user.leagues.length) return { text: NO_LEAGUES };
  const list = await recentResults(user.leagues, 48);
  const body = list.length
    ? groupedLines(list, user.favorites).join("\n")
    : "So'nggi 2 kunda tugagan o'yin yo'q.";
  return {
    text: `🏁 <b>So'nggi natijalar</b> · 48 soat\n\n${body}`,
    keyboard: withApp([[{ text: "🔄 Yangilash", callback_data: "res" }]]),
  };
}

// ---- Jadval -----------------------------------------------------------------

function leagueButtons(prefix: string, current?: League): InlineKeyboard {
  return chunk(
    LEAGUES.map((l) => ({
      text: `${l === current ? "• " : ""}${LEAGUE_INFO[l].flag} ${LEAGUE_INFO[l].short}`,
      callback_data: `${prefix}:${l}`,
    })),
    3,
  );
}

async function tableView(user: User, league: League): Promise<View> {
  const data = await getStandings(league);
  const text = data?.table.length
    ? standingsText(league, data.table, user.favorites)
    : `<b>${leagueLabel(league)}</b>\n\nJadvalni yuklab bo'lmadi, keyinroq urinib ko'ring.`;
  return { text, keyboard: withApp(leagueButtons("tbl", league), "/table") };
}

// ---- CS2 ----------------------------------------------------------------------

const NO_CS = "Siz hech qaysi CS2 turnir darajasini tanlamagansiz. ⚙️ Sozlamalar — pastdagi tugma.";

/** CS2 bo'limlari orasida o'tish tugmalari. */
function csTabs(): InlineKeyboard {
  return [
    [
      { text: "📅 Bugun", callback_data: "csd:0" },
      { text: "🔴 Jonli", callback_data: "csl" },
      { text: "🏁 Natijalar", callback_data: "csr" },
    ],
    [
      { text: "🏆 Turnirlar", callback_data: "cto" },
      { text: "⚙️ Sozlamalar", callback_data: "cse" },
    ],
  ];
}

async function csDayView(user: User, offset: number): Promise<View> {
  const day = addDays(startOfDay(), offset);
  const list = await csMatchesOfDay(offset, user.csTiers);
  const head = `🎮 <b>CS2 · ${formatDay(day)}${offset >= -1 && offset <= 1 ? `, ${formatDate(day)}` : ""}</b>`;
  const body = !user.csTiers.length
    ? NO_CS
    : list.length
      ? csGroupedLines(list, user.csFavorites).join("\n")
      : "Bu kuni o'yin yo'q.";

  const nav = [];
  if (offset > MIN_DAY) {
    nav.push({ text: `◀️ ${shortDay(addDays(day, -1))}`, callback_data: `csd:${offset - 1}` });
  }
  nav.push({ text: "🔄", callback_data: `csd:${offset}` });
  if (offset < MAX_DAY) {
    nav.push({ text: `${shortDay(addDays(day, 1))} ▶️`, callback_data: `csd:${offset + 1}` });
  }
  return { text: `${head}\n\n${body}`, keyboard: withApp([nav, ...csTabs()], "/cs2") };
}

async function csLiveView(user: User): Promise<View> {
  const keyboard = withApp([[{ text: "🔄 Yangilash", callback_data: "csl" }], ...csTabs()], "/cs2");
  if (!user.csTiers.length) return { text: NO_CS, keyboard };
  const live = await csLiveMatches(user.csTiers);
  if (live.length) {
    return { text: `🔴 <b>CS2 · Jonli o'yinlar</b>\n\n${csGroupedLines(live, user.csFavorites).join("\n")}`, keyboard };
  }
  const next = await csNextMatches(user.csTiers, 5);
  const lines = ["🎮 Hozir jonli CS2 o'yini yo'q."];
  if (next.length) {
    lines.push("", "<b>Yaqin o'yinlar:</b>");
    lines.push(
      ...next.map(
        (m) =>
          `${formatDay(m.kickoff)} ${formatTime(m.kickoff)} — ${escapeHtml(m.team1Name)} – ${escapeHtml(m.team2Name)} · ${escapeHtml(m.eventName)}`,
      ),
    );
  }
  return { text: lines.join("\n"), keyboard };
}

async function csResultsView(user: User): Promise<View> {
  const keyboard = withApp([[{ text: "🔄 Yangilash", callback_data: "csr" }], ...csTabs()], "/cs2");
  if (!user.csTiers.length) return { text: NO_CS, keyboard };
  const list = await csRecentResults(user.csTiers, 48);
  const body = list.length
    ? csGroupedLines(list, user.csFavorites).join("\n")
    : "So'nggi 2 kunda tugagan o'yin yo'q.";
  return { text: `🏁 <b>CS2 · So'nggi natijalar</b> · 48 soat\n\n${body}`, keyboard };
}

const shorten = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

async function csTournamentsView(user: User): Promise<View> {
  const data = await csTournaments();
  const tabs = withApp(csTabs(), "/cs2") ?? [];
  if (!data) return { text: "🏆 <b>CS2 turnirlari</b>\n\nYuklab bo'lmadi, keyinroq urinib ko'ring.", keyboard: tabs };
  // Tanlangan darajalar; hech biri tanlanmagan bo'lsa — hammasi.
  const tiers = user.csTiers.length ? user.csTiers : CS_TIERS;
  const pick = <T extends { tier: string | null }>(list: T[]) =>
    list.filter((t) => isCsTier(t.tier) && tiers.includes(t.tier));
  const running = pick(data.data.running).slice(0, 8);
  const upcoming = pick(data.data.upcoming).slice(0, 4);
  const button = (t: (typeof running)[number], icon: string) => [
    { text: `${icon} ${shorten(`${t.event} · ${t.name}`, 48)}`, callback_data: `ctn:${t.id}` },
  ];
  const text = [
    "🏆 <b>CS2 turnirlari</b>",
    "",
    running.length || upcoming.length
      ? "🔴 — davom etmoqda, 🗓 — tez orada. Jadval va o'yinlar uchun turnirni bosing."
      : "Hozir tanlangan darajada turnir yo'q.",
  ].join("\n");
  return {
    text,
    keyboard: [...running.map((t) => button(t, "🔴")), ...upcoming.map((t) => button(t, "🗓")), ...tabs],
  };
}

async function csTournamentView(user: User, id: number): Promise<View> {
  const data = await csTournament(id);
  const back = [
    [
      { text: "⬅️ Turnirlar", callback_data: "cto" },
      { text: "🔄", callback_data: `ctn:${id}` },
    ],
  ];
  if (!data) return { text: "Turnirni yuklab bo'lmadi, keyinroq urinib ko'ring.", keyboard: back };
  const t = data.tournament;
  const lines = [tournamentTitle(t)];
  const dates = [t.beginAt, t.endAt].filter((d) => d !== null).map((d) => formatDate(d));
  const info = [dates.join(" – "), t.prizepool ? `💰 ${escapeHtml(t.prizepool)}` : ""].filter(Boolean);
  if (info.length) lines.push(info.join(" · "));
  if (data.standings.length) lines.push("", csStandingsBlock(data.standings, user.csFavorites));

  const line = (m: (typeof data.matches)[number]) =>
    csMatchLine(
      {
        team1Id: m.team1.id,
        team2Id: m.team2.id,
        team1Name: m.team1.name,
        team2Name: m.team2.name,
        score1: m.score1,
        score2: m.score2,
        status: m.status,
        bestOf: m.bestOf,
        kickoff: m.kickoff,
      },
      user.csFavorites,
    );
  const live = data.matches.filter((m) => m.status === "running");
  const results = data.matches.filter((m) => m.status === "finished").slice(-6).reverse();
  const next = data.matches.filter((m) => m.status === "not_started").slice(0, 6);
  if (live.length) lines.push("", "<b>Jonli:</b>", ...live.map(line));
  if (results.length) lines.push("", "<b>So'nggi natijalar:</b>", ...results.map(line));
  if (next.length) {
    lines.push("", "<b>Keyingi o'yinlar:</b>", ...next.map((m) => `🗓 ${formatDay(m.kickoff)} ${line(m).replace(/^🕒 /, "")}`));
  }
  return { text: lines.join("\n"), keyboard: withApp(back, `/cs2/tournaments/${id}`) };
}

function csSettingsView(user: User): View {
  const lines = [
    "🎮 <b>CS2</b>",
    "",
    "Qaysi darajadagi turnirlar o'yinlari ro'yxatlarda ko'rinsin va xabarlari kelsin? Hammasini o'chirsangiz, CS2 xabarlari kelmaydi.",
    "",
    ...CS_TIERS.map((t) => `<b>${CS_TIER_INFO[t].name}</b> — ${CS_TIER_INFO[t].hint}`),
    "",
    "Xabar turlari (1 soat oldin, boshlanganda, tugaganda) futbol bilan umumiy — /settings. BO3/BO5 o'yinlarda: ▶️ — xarita boshlanganda, 🗺 — xarita tugaganda hisob.",
  ];
  if (user.csFavorites.length) {
    lines.push("", `⭐ Sevimli CS2 jamoalari: ${user.csFavorites.length} ta (ilovada jamoa sahifasidan qo'shiladi)`);
  }
  return {
    text: lines.join("\n"),
    keyboard: [
      ...CS_TIERS.map((t) => [
        {
          text: `${user.csTiers.includes(t) ? "✅" : "⬜️"} ${CS_TIER_INFO[t].name}`,
          callback_data: `ctr:${t}`,
        },
      ]),
      [{ text: `${user.csNotifyMapStart ? "✅" : "⬜️"} ▶️ Xarita boshlanganda`, callback_data: "cts" }],
      [{ text: `${user.csNotifyMaps ? "✅" : "⬜️"} 🗺 Har bir xarita natijasi`, callback_data: "ctm" }],
      [
        { text: "📅 CS2 o'yinlari", callback_data: "csd:0" },
        { text: "🔔 Xabarlar", callback_data: "set" },
      ],
    ],
  };
}

// ---- Shaxmat ------------------------------------------------------------------

async function chessListView(): Promise<View> {
  const [active, upcoming] = await Promise.all([trackedTours(), upcomingTours()]);
  const lines = ["♟ <b>Shaxmat turnirlari</b>", ""];
  lines.push(
    active.length
      ? "Hozir davom etayotgan elita turnirlar va 🇺🇿 oʻzbek shaxmatchilari qatnashayotganlari. Jadval va natijalar uchun bosing."
      : "Hozir kuzatilayotgan turnir yoʻq.",
  );
  if (upcoming.length) {
    lines.push("", "🗓 <b>Tez orada:</b>");
    lines.push(...upcoming.slice(0, 5).map((b) => `• ${escapeHtml(b.tour.name)}${tourDates(b.tour) ? ` · ${tourDates(b.tour)}` : ""}`));
  }
  return {
    text: lines.join("\n"),
    keyboard: [
      ...active.slice(0, 12).map((b) => [
        { text: `${b.uzb ? "🇺🇿 " : ""}${shorten(b.tour.name, 48)}`, callback_data: `chs:${b.tour.id}` },
      ]),
      [{ text: "🔄 Yangilash", callback_data: "chl" }],
    ],
  };
}

async function chessTourView(id: string): Promise<View> {
  const back = [
    [
      { text: "⬅️ Turnirlar", callback_data: "chl" },
      { text: "🔄", callback_data: `chs:${id}` },
    ],
  ];
  const data = await fetchTour(id);
  if (!data) return { text: "Turnirni yuklab boʻlmadi, keyinroq urinib koʻring.", keyboard: back };
  const { tour, rounds } = data;
  const info = [tour.info?.format, tour.info?.location, tourDates(tour)].filter(Boolean).map((s) => escapeHtml(s!));
  const lines = [`♟ <b>${escapeHtml(tour.name)}</b>`];
  if (info.length) lines.push(info.join(" · "));

  const live = rounds.find((r) => r.ongoing);
  const done = rounds.filter((r) => r.finished);
  const next = rounds.find((r) => !r.finished && !r.ongoing);
  lines.push(
    `Turlar: ${done.length}/${rounds.length}` +
      (live ? ` · 🔴 ${escapeHtml(roundLabel(live.name))} davom etmoqda` : "") +
      (!live && next?.startsAt ? ` · keyingi: ${escapeHtml(roundLabel(next.name))}, ${roundStart(next)}` : ""),
  );

  const standings = await fetchStandings(id);
  if (standings?.some((p) => p.played)) lines.push("", "📊 <b>Jadval</b>", standingsBlock(standings));

  // Jonli tur bo'lsa — uning holati, aks holda oxirgi tugagan tur natijalari.
  const shownRound = live ?? done.at(-1);
  if (shownRound) {
    const round = await fetchRound(shownRound.id);
    if (round?.games.length) {
      const games = round.games.filter((g, i) => i < 10 || g.players.some((p) => p.fed === "UZB"));
      lines.push("", `${live ? "🔴" : "🏁"} <b>${escapeHtml(roundLabel(shownRound.name))}</b>`, ...games.map((g) => gameLine(g)));
      if (round.games.length > games.length) lines.push(`… yana ${round.games.length - games.length} ta partiya`);
    }
  }
  lines.push("", `<a href="${escapeHtml(tour.url)}">Lichess'da koʻrish</a>`);
  return { text: lines.join("\n"), keyboard: back };
}

// ---- MMA ----------------------------------------------------------------------

/** MMA va boks turnirlari; `boxing` — faqat boks (/boks). */
async function mmaListView(user: User, boxingOnly = false): Promise<View> {
  const schedule = await mmaSchedule();
  const pick = (list: typeof schedule.upcoming) =>
    boxingOnly ? list.filter((e) => e.promo === "boxing") : list;
  const [upcoming, recent] = [pick(schedule.upcoming), pick(schedule.recent)];
  const settings = { ufc: user.mmaUfc, pfl: user.mmaPfl, octagon: user.mmaOctagon, boxing: user.mmaBoxing };
  const on = (p: keyof typeof settings) => settings[p];
  const off = (Object.keys(settings) as (keyof typeof settings)[]).filter(
    (p) => !settings[p] && (!boxingOnly || p === "boxing"),
  );
  // O'chirilgan liga ham ro'yxatda qoladi — faqat xabarlari kelmaydi.
  const next = upcoming.slice(0, boxingOnly ? 8 : 6);
  const last = recent.slice(0, boxingOnly ? 6 : 4);
  const label = (e: (typeof upcoming)[number]) =>
    `${e.status === "live" ? "🔴 " : ""}${e.name}${e.headline ? `: ${e.headline}` : ""}`;
  const lines = [
    boxingOnly
      ? "🥊 <b>Boks — titul janglari va 🇺🇿 bokschilar</b>"
      : "🥊 <b>MMA va boks — UFC, PFL, Octagon, boks</b>",
    "",
  ];
  if (!next.length && !last.length) lines.push("Turnirlarni yuklab boʻlmadi, keyinroq urinib koʻring.");
  if (next.length) {
    lines.push("🗓 <b>Kelgusi turnirlar</b>");
    lines.push(...next.map((e) => `• ${formatDay(e.date)}, ${formatTime(e.date)} — ${escapeHtml(label(e))}`));
  }
  if (last.length) {
    lines.push("", "🏁 <b>Soʻnggi turnirlar</b>");
    lines.push(...last.map((e) => `• ${formatDate(e.date)} — ${escapeHtml(label(e))}`));
  }
  lines.push("", "Jang kartasi va natijalar uchun turnirni bosing.");
  if (upcoming.concat(recent).some((e) => e.promo === "boxing")) {
    lines.push("Boks maʼlumotlari: Boxerbook (ODbL).");
  }
  if (off.length) {
    lines.push(`🔕 Xabarlar oʻchirilgan: ${off.map((p) => MMA_PROMO_INFO[p].name).join(", ")} (/settings)`);
  }
  const button = (e: (typeof upcoming)[number]) => [
    { text: `${on(e.promo) ? "" : "🔕 "}${shorten(label(e), 48)}`, callback_data: `mme:${e.id}` },
  ];
  return {
    text: lines.join("\n"),
    keyboard: withApp(
      [
        ...[...next, ...last].filter((e) => isMmaEventId(e.id)).map(button),
        [{ text: "🔄 Yangilash", callback_data: boxingOnly ? "mml:box" : "mml" }],
      ],
      "/mma",
    ),
  };
}

async function mmaEventView(id: string): Promise<View> {
  const back: InlineKeyboard = [
    [
      { text: "⬅️ Turnirlar", callback_data: "mml" },
      { text: "🔄", callback_data: `mme:${id}` },
    ],
  ];
  const event = await mmaEvent(id);
  if (!event) return { text: "Turnirni yuklab boʻlmadi, keyinroq urinib koʻring.", keyboard: back };
  return { text: mmaEventText(event), keyboard: withApp(back, `/mma/${id}`) };
}

// ---- Sozlamalar ---------------------------------------------------------------

function leaguesView(user: User, footer = ""): View {
  const keyboard: InlineKeyboard = LEAGUES.map((l) => [
    {
      text: `${user.leagues.includes(l) ? "✅" : "⬜️"} ${leagueLabel(l)}`,
      callback_data: `lg:${l}`,
    },
  ]);
  return {
    text:
      "⚽️ <b>Chempionatlar</b>\n\nQaysilarining o'yinlari va xabarlarini olishni xohlaysiz? Bosib yoqing yoki o'chiring." +
      footer,
    keyboard,
  };
}

function settingsView(user: User): View {
  const mark = (on: boolean) => (on ? "✅" : "⬜️");
  return {
    text: [
      "🔔 <b>Xabarlar</b>",
      "",
      "Tanlangan chempionatlar va CS2 turnirlari o'yinlari haqida bot quyidagi paytlarda yozadi:",
      "",
      user.onlyFavorites
        ? `⭐ Faqat sevimli jamoalar o'yinlari${user.favorites.length ? "" : " — hali jamoa tanlanmagan, /teams"}`
        : "Barcha o'yinlar bo'yicha",
    ].join("\n"),
    keyboard: [
      [{ text: `${mark(user.notifySoon)} 1 soat oldin`, callback_data: "ns:soon" }],
      [{ text: `${mark(user.notifyStart)} O'yin boshlanganda`, callback_data: "ns:start" }],
      [{ text: `${mark(user.notifyEnd)} O'yin tugaganda (natija)`, callback_data: "ns:end" }],
      [{ text: `${mark(user.onlyFavorites)} Faqat sevimli jamoalar`, callback_data: "ns:fav" }],
      [
        { text: `${mark(user.newsFootball)} 📰 Futbol yangiliklari`, callback_data: "ns:nf" },
        { text: `${mark(user.newsCs)} 📰 CS2 yangiliklari`, callback_data: "ns:nc" },
      ],
      [{ text: `${mark(user.newsChess)} ♟ Shaxmat yangiliklari`, callback_data: "ns:nh" }],
      [
        { text: `${mark(user.chessRounds)} ♟ Tur natijalari`, callback_data: "ns:cr" },
        { text: `${mark(user.chessUzb)} 🇺🇿 Oʻzbeklar partiyalari`, callback_data: "ns:cu" },
      ],
      [
        { text: `${mark(user.mmaUfc)} 🥊 UFC`, callback_data: "ns:mu" },
        { text: `${mark(user.mmaPfl)} 🥊 PFL`, callback_data: "ns:mp" },
        { text: `${mark(user.mmaOctagon)} 🥊 Octagon`, callback_data: "ns:mo" },
      ],
      [
        { text: `${mark(user.mmaBoxing)} 🥊 Boks`, callback_data: "ns:mb" },
        { text: `${mark(user.mmaFights)} 🥊 Har bir jang natijasi`, callback_data: "ns:mf" },
      ],
      [
        { text: `${mark(user.movieFilms)} 🎬 Yangi kinolar`, callback_data: "ns:kf" },
        { text: `${mark(user.movieSerials)} 📺 Yangi seriallar`, callback_data: "ns:ks" },
      ],
      [{ text: `${mark(user.youtubeShorts)} ▶️ YouTube Shorts`, callback_data: "ns:ys" }],
      [
        { text: "⚽️ Chempionatlar", callback_data: "lgs" },
        { text: "⭐ Jamoalar", callback_data: "tml" },
      ],
      [{ text: "🎮 CS2 turnirlari", callback_data: "cse" }],
    ],
  };
}

function teamLeaguesView(user: User): View {
  return {
    text:
      `⭐ <b>Sevimli jamoalar</b>${user.favorites.length ? ` · ${user.favorites.length} ta` : ""}\n\n` +
      "Sevimli jamoalar ro'yxatlarda ajratib ko'rsatiladi. Sozlamalarda xabarlarni faqat ular uchun yoqish mumkin.\n\nChempionatni tanlang:",
    keyboard: leagueButtons("tm"),
  };
}

async function teamsView(user: User, league: League): Promise<View> {
  const data = await getStandings(league);
  if (!data?.table.length) {
    return {
      text: `<b>${leagueLabel(league)}</b>\n\nJamoalar ro'yxatini yuklab bo'lmadi, keyinroq urinib ko'ring.`,
      keyboard: [[{ text: "⬅️ Orqaga", callback_data: "tml" }]],
    };
  }
  const buttons = [...data.table]
    .sort((a, b) => a.shortName.localeCompare(b.shortName))
    .map((r) => ({
      text: `${user.favorites.includes(r.teamId) ? "⭐ " : ""}${r.shortName}`,
      callback_data: `fv:${r.teamId}:${league}`,
    }));
  return {
    text: `⭐ <b>${leagueLabel(league)}</b>\n\nJamoani bosing — sevimlilarga qo'shiladi yoki olib tashlanadi.`,
    keyboard: [...chunk(buttons, 2), [{ text: "⬅️ Orqaga", callback_data: "tml" }]],
  };
}

// ---- Yangilanishlarni qayta ishlash -------------------------------------------

async function send(user: User, view: View | Promise<View>) {
  const { text, keyboard } = await view;
  await sendMessage(user.telegramId, text, keyboard);
}

async function onMessage(message: Message) {
  if (message.chat.type !== "private" || !message.from) return;
  const owner = await resolveOwner(message.from);
  if (!owner) {
    await sendMessage(message.chat.id, "🔒 Bu shaxsiy bot.");
    return;
  }
  let user = owner;
  const text = (message.text ?? "").trim();
  const command = text.startsWith("/") ? text.split(/[\s@]/)[0].toLowerCase() : null;

  switch (command) {
    case "/start":
      if (user.blocked) user = await updateUser(user, { blocked: false });
      await configureBot(user.telegramId);
      await sendMessage(
        user.telegramId,
        [
          `Salom${user.fullName ? `, ${escapeHtml(user.fullName)}` : ""}! ⚽️`,
          "",
          "Men top-5 chempionat — 🏴󠁧󠁢󠁥󠁮󠁧󠁿 Angliya, 🇪🇸 Ispaniya, 🇮🇹 Italiya, 🇩🇪 Germaniya, 🇫🇷 Fransiya — 🏆 Chempionlar ligasi, 🟠 Yevropa ligasi, 🟢 Konferensiyalar ligasi, 🌏 AFC Chempionlar ligasi va 🇪🇺 Millatlar ligasi, hamda 🎮 CS2 turnirlari o'yinlari va natijalarini kuzatib boraman.",
          "",
          "🔔 Har bir o'yin haqida xabar yuboraman:",
          "• boshlanishidan 1 soat oldin (keyin — tarkiblar)",
          "• o'yin boshlanganda",
          "• o'yin tugaganda — natija bilan",
          "",
          "/today — bugungi o'yinlar",
          "/tomorrow — ertangi o'yinlar",
          "/live — jonli o'yinlar",
          "/results — so'nggi natijalar",
          "/table — turnir jadvali",
          "/cs — CS2: o'yinlar, jonli, natijalar, turnirlar",
          "/chess — shaxmat turnirlari: jadval va natijalar",
          "/mma — UFC, PFL, Octagon va boks: turnirlar, janglar, natijalar",
          "/boks — boks: titul janglari va 🇺🇿 bokschilar",
          "/news — soʻnggi yangiliklar",
          "/kino — yangi tarjima kinolar va seriallar (koʻrish havolasi bilan)",
          "/leagues — chempionatlarni tanlash",
          "/teams — sevimli jamoalar",
          "/settings — xabarlar sozlamalari",
        ].join("\n"),
        withApp([
          [
            { text: "📅 Bugun", callback_data: "day:0" },
            { text: "🔔 Sozlamalar", callback_data: "set" },
          ],
        ]),
      );
      return;
    case "/today":
      return send(user, dayView(user, 0));
    case "/tomorrow":
      return send(user, dayView(user, 1));
    case "/live":
      return send(user, liveView(user));
    case "/results":
      return send(user, resultsView(user));
    case "/table":
      return send(user, {
        text: "📊 <b>Turnir jadvali</b>\n\nChempionatni tanlang:",
        keyboard: withApp(leagueButtons("tbl"), "/table"),
      });
    case "/leagues":
      return send(user, leaguesView(user));
    case "/teams":
      return send(user, teamLeaguesView(user));
    case "/settings":
      return send(user, settingsView(user));
    case "/cs":
    case "/cs2":
      return send(user, csDayView(user, 0));
    case "/chess":
      return send(user, chessListView());
    case "/mma":
    case "/ufc":
      return send(user, mmaListView(user));
    case "/boks":
    case "/boxing":
      return send(user, mmaListView(user, true));
    case "/news":
      return send(user, { text: newsListText(await latestNews(user)) });
    case "/kino":
    case "/movies":
      return send(user, { text: movieListText(await latestMovies(user)), keyboard: withApp([], "/kino") });
  }

  await sendMessage(
    user.telegramId,
    "Buyruqlar: /today, /tomorrow, /live, /results, /table, /cs, /chess, /mma, /boks, /news, /kino, /leagues, /teams, /settings",
    withApp(),
  );
}

async function onCallback(query: NonNullable<Update["callback_query"]>) {
  const message = query.message;
  if (!message) {
    await answerCallback(query.id);
    return;
  }
  const owner = await resolveOwner(query.from);
  if (!owner) {
    await answerCallback(query.id, "🔒 Bu shaxsiy bot.");
    return;
  }
  let user = owner;
  const [action, arg, extra] = (query.data ?? "").split(":");
  const edit = async (view: View | Promise<View>, toast?: string) => {
    const { text, keyboard } = await view;
    await answerCallback(query.id, toast);
    await editMessage(message.chat.id, message.message_id, text, keyboard);
  };

  switch (action) {
    case "day": {
      const offset = Math.min(MAX_DAY, Math.max(MIN_DAY, Number(arg) || 0));
      return edit(dayView(user, offset));
    }
    case "live":
      return edit(liveView(user));
    case "res":
      return edit(resultsView(user));
    case "tbl":
      if (!isLeague(arg)) break;
      return edit(tableView(user, arg));
    case "lgs":
      return edit(leaguesView(user));
    case "lg": {
      if (!isLeague(arg)) break;
      user = await updateUser(user, { leagues: toggleLeague(user.leagues, arg) });
      const on = user.leagues.includes(arg);
      return edit(leaguesView(user), `${LEAGUE_INFO[arg].name}: ${on ? "yoqildi" : "o'chirildi"}`);
    }
    case "set":
      return edit(settingsView(user));
    case "ns": {
      const field = (
        {
          soon: "notifySoon",
          start: "notifyStart",
          end: "notifyEnd",
          fav: "onlyFavorites",
          nf: "newsFootball",
          nc: "newsCs",
          nh: "newsChess",
          cr: "chessRounds",
          cu: "chessUzb",
          mu: "mmaUfc",
          mp: "mmaPfl",
          mo: "mmaOctagon",
          mb: "mmaBoxing",
          mf: "mmaFights",
          kf: "movieFilms",
          ks: "movieSerials",
          ys: "youtubeShorts",
        } as const
      )[arg as "soon"];
      if (!field) break;
      user = await updateUser(user, { [field]: !user[field] });
      return edit(settingsView(user), user[field] ? "Yoqildi" : "O'chirildi");
    }
    case "tml":
      return edit(teamLeaguesView(user));
    case "csd": {
      const offset = Math.min(MAX_DAY, Math.max(MIN_DAY, Number(arg) || 0));
      return edit(csDayView(user, offset));
    }
    case "csl":
      return edit(csLiveView(user));
    case "csr":
      return edit(csResultsView(user));
    case "cto":
      return edit(csTournamentsView(user));
    case "ctn": {
      const id = Number(arg);
      if (!Number.isInteger(id) || id <= 0) break;
      return edit(csTournamentView(user, id));
    }
    case "chl":
      return edit(chessListView());
    case "chs":
      if (!arg || !/^[\w-]{1,20}$/.test(arg)) break;
      return edit(chessTourView(arg));
    case "mml":
      return edit(mmaListView(user, arg === "box"));
    case "mme":
      if (!arg || !isMmaEventId(arg)) break;
      return edit(mmaEventView(arg));
    case "cse":
      return edit(csSettingsView(user));
    case "ctm":
      user = await updateUser(user, { csNotifyMaps: !user.csNotifyMaps });
      return edit(csSettingsView(user), user.csNotifyMaps ? "Yoqildi" : "O'chirildi");
    case "cts":
      user = await updateUser(user, { csNotifyMapStart: !user.csNotifyMapStart });
      return edit(csSettingsView(user), user.csNotifyMapStart ? "Yoqildi" : "O'chirildi");
    case "ctr": {
      if (!isCsTier(arg)) break;
      user = await updateUser(user, { csTiers: toggleCsTier(user.csTiers, arg) });
      const on = user.csTiers.includes(arg);
      return edit(csSettingsView(user), `${CS_TIER_INFO[arg].name}: ${on ? "yoqildi" : "o'chirildi"}`);
    }
    case "tm":
      if (!isLeague(arg)) break;
      return edit(teamsView(user, arg));
    case "fv": {
      const teamId = Number(arg);
      if (!Number.isInteger(teamId) || !isLeague(extra)) break;
      user = await updateUser(user, { favorites: toggleFavorite(user.favorites, teamId) });
      const added = user.favorites.includes(teamId);
      return edit(teamsView(user, extra), added ? "⭐ Sevimlilarga qo'shildi" : "Olib tashlandi");
    }
  }
  await answerCallback(query.id);
}

export async function handleUpdate(update: Update) {
  try {
    if (update.message) await onMessage(update.message);
    else if (update.callback_query) await onCallback(update.callback_query);
  } catch (err) {
    console.error("Bot update xatosi:", err);
  }
}
