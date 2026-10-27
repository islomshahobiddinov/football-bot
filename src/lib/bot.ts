// Telegram Bot API bilan ishlash.

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export type InlineButton =
  | { text: string; callback_data: string }
  | { text: string; web_app: { url: string } }
  | { text: string; url: string };
export type InlineKeyboard = InlineButton[][];

type TgResponse<T> = { ok: boolean; result?: T; description?: string; error_code?: number };

/** Bot API metodini chaqiradi va Telegram javobini to'liq qaytaradi. */
export async function tgCall<T = unknown>(
  method: string,
  body: Record<string, unknown> = {},
  timeoutMs = 10_000,
): Promise<TgResponse<T>> {
  const token = process.env.BOT_TOKEN;
  if (!token) return { ok: false, description: "BOT_TOKEN sozlanmagan" };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json()) as TgResponse<T>;
    // Xabar o'zgarmagan bo'lsa Telegram xato qaytaradi — bu normal holat.
    if (!data.ok && !data.description?.includes("message is not modified")) {
      console.warn(`Telegram ${method}:`, data.description);
    }
    return data;
  } catch (err) {
    console.warn(`Telegram ${method} xatosi:`, err);
    return { ok: false, description: String(err) };
  }
}

/** Bot API metodini chaqiradi. Xato bo'lsa null qaytaradi — asosiy amalni to'xtatmaydi. */
export async function tg<T = unknown>(
  method: string,
  body: Record<string, unknown> = {},
  timeoutMs = 10_000,
): Promise<T | null> {
  const data = await tgCall<T>(method, body, timeoutMs);
  return data.ok ? (data.result ?? null) : null;
}

/** Yangilanishlarni olish usuli. Vercel'da standart — webhook, boshqa joyda — polling. */
export function botMode(): "polling" | "webhook" {
  const mode = process.env.BOT_MODE;
  if (mode === "polling" || mode === "webhook") return mode;
  return process.env.VERCEL ? "webhook" : "polling";
}

/** HTTPS manzil bo'lsa — Mini App'ni ochuvchi tugma. */
export function appButton(text = "📱 Ilovani ochish", path = ""): InlineButton | null {
  const url = process.env.APP_URL;
  return url?.startsWith("https://")
    ? { text, web_app: { url: url.replace(/\/$/, "") + path } }
    : null;
}

function messageBody(chatId: string | number, html: string, keyboard?: InlineKeyboard) {
  return {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: keyboard ? { inline_keyboard: keyboard } : undefined,
  };
}

export function sendMessage(chatId: string | number, html: string, keyboard?: InlineKeyboard) {
  return tg<{ message_id: number }>("sendMessage", messageBody(chatId, html, keyboard));
}

/**
 * Bildirishnoma yuboradi. "blocked" — foydalanuvchi botni bloklagan yoki akkaunti o'chirilgan,
 * unga boshqa yuborilmaydi.
 */
export async function sendNotification(
  chatId: string | number,
  html: string,
  keyboard?: InlineKeyboard,
): Promise<"ok" | "blocked" | "error"> {
  return (await sendTrackedNotification(chatId, html, keyboard)).status;
}

/** Yangilik: maqola havolasi rasmli ko'rinish (preview) bilan. */
export async function sendNews(chatId: string | number, html: string, url: string): Promise<"ok" | "blocked" | "error"> {
  const res = await tgCall("sendMessage", {
    ...messageBody(chatId, html),
    link_preview_options: { url, prefer_large_media: true },
  });
  if (res.ok) return "ok";
  return res.error_code === 403 ? "blocked" : "error";
}

/**
 * Yangi kino: poster rasmi va izoh (caption) bilan, "Ko'rish" tugmalari ostida. Rasm yuborilmasa
 * (webp, sayt rasmni bermasa) — oddiy xabar, sahifa ko'rinishi (preview) bilan.
 */
export async function sendMovie(
  chatId: string | number,
  html: string,
  poster: string | null,
  url: string,
  keyboard: InlineKeyboard,
): Promise<"ok" | "blocked" | "error"> {
  // Telegram'da rasm izohi 1024 belgigacha.
  if (poster && html.length <= 1024) {
    const res = await tgCall("sendPhoto", {
      chat_id: chatId,
      photo: poster,
      caption: html,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: keyboard },
    });
    if (res.ok) return "ok";
    if (res.error_code === 403) return "blocked";
  }
  const res = await tgCall("sendMessage", {
    ...messageBody(chatId, html, keyboard),
    link_preview_options: poster ? { url: poster, prefer_large_media: true, show_above_text: true } : { url },
  });
  if (res.ok) return "ok";
  return res.error_code === 403 ? "blocked" : "error";
}

/**
 * sendNotification kabi, lekin xabar id'sini ham qaytaradi (keyinroq tahrirlash uchun).
 * `replyTo` — shu xabarga javob sifatida (asl xabar o'chirilgan bo'lsa ham yuboriladi).
 */
export async function sendTrackedNotification(
  chatId: string | number,
  html: string,
  keyboard?: InlineKeyboard,
  replyTo?: number,
): Promise<{ status: "ok" | "blocked" | "error"; messageId: number | null }> {
  const res = await tgCall<{ message_id: number }>("sendMessage", {
    ...messageBody(chatId, html, keyboard),
    reply_parameters: replyTo ? { message_id: replyTo, allow_sending_without_reply: true } : undefined,
  });
  if (res.ok) return { status: "ok", messageId: res.result?.message_id ?? null };
  return { status: res.error_code === 403 ? "blocked" : "error", messageId: null };
}

export function editMessage(
  chatId: string | number,
  messageId: number,
  html: string,
  keyboard?: InlineKeyboard,
) {
  return tg("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: html,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: keyboard ?? [] },
  });
}

export function answerCallback(id: string, text?: string) {
  return tg("answerCallbackQuery", { callback_query_id: id, text });
}

export const BOT_COMMANDS = [
  { command: "today", description: "Bugungi o'yinlar" },
  { command: "tomorrow", description: "Ertangi o'yinlar" },
  { command: "live", description: "Hozir ketayotgan o'yinlar" },
  { command: "results", description: "So'nggi natijalar" },
  { command: "table", description: "Turnir jadvali" },
  { command: "cs", description: "CS2: o'yinlar, natijalar, turnirlar" },
  { command: "chess", description: "Shaxmat: turnirlar, jadval, natijalar" },
  { command: "mma", description: "MMA: UFC, PFL va Octagon turnirlari, natijalar" },
  { command: "boks", description: "Boks: titul janglari va oʻzbek bokschilari" },
  { command: "news", description: "Soʻnggi yangiliklar" },
  { command: "kino", description: "Yangi tarjima kinolar va seriallar" },
  { command: "leagues", description: "Qaysi chempionatlarni kuzatish" },
  { command: "teams", description: "Sevimli jamoalar" },
  { command: "settings", description: "Xabarlar sozlamalari" },
];

/** Bot buyruqlari va menyu tugmasini o'rnatadi. */
export async function configureBot(chatId?: string) {
  await tg("setMyCommands", { commands: BOT_COMMANDS });
  const button = appButton("O'yinlar");
  if (button && "web_app" in button) {
    await tg("setChatMenuButton", {
      ...(chatId ? { chat_id: chatId } : {}),
      menu_button: { type: "web_app", text: "O'yinlar", web_app: button.web_app },
    });
  }
}
