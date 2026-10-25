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
import { addDays, formatDate, formatDay, formatTime, LEAGUE_INFO, leagueLabel, shortDay, startOfDay } from "./format";
import {
  getStandings,
  liveMatches,
  matchesOfDay,
  nextMatches,
  recentResults,
} from "./matches";
import { groupedLines, standingsText } from "./messages";
import { isLeague, toggleFavorite, toggleLeague, resolveOwner, updateUser, type TelegramProfile } from "./users";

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
      "Tanlangan chempionatlar o'yinlari haqida bot quyidagi paytlarda yozadi:",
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
        { text: "⚽️ Chempionatlar", callback_data: "lgs" },
        { text: "⭐ Jamoalar", callback_data: "tml" },
      ],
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
          "Men top-5 chempionat — 🏴󠁧󠁢󠁥󠁮󠁧󠁿 Angliya, 🇪🇸 Ispaniya, 🇮🇹 Italiya, 🇩🇪 Germaniya, 🇫🇷 Fransiya — va 🏆 Chempionlar ligasi o'yinlari va natijalarini kuzatib boraman.",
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
  }

  await sendMessage(
    user.telegramId,
    "Buyruqlar: /today, /tomorrow, /live, /results, /table, /leagues, /teams, /settings",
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
        { soon: "notifySoon", start: "notifyStart", end: "notifyEnd", fav: "onlyFavorites" } as const
      )[arg as "soon"];
      if (!field) break;
      user = await updateUser(user, { [field]: !user[field] });
      return edit(settingsView(user), user[field] ? "Yoqildi" : "O'chirildi");
    }
    case "tml":
      return edit(teamLeaguesView(user));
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
