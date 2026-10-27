import { escapeHtml } from "./bot";
import { countryFlag, formatDay, formatLeft, formatTime, isUzbek } from "./format";
import type { MmaEvent, MmaFight, MmaFighter, MmaPromo } from "./types";

export const hasUzbek = (f: MmaFight) => f.fighters.some((x) => isUzbek(x.country));

// Boksda "asosiy kard" o'rniga — asosiy va titul janglari; manba havolasi va vaqt izohi ham ligaga qarab.
const CARD_NAMES = { main: "Asosiy kard", prelims: "Dastlabki janglar" };
const BOX_CARD_NAMES = { main: "Asosiy va titul janglari", prelims: "Boshqa janglar" };
const cardNames = (e: MmaEvent) => (e.promo === "boxing" ? BOX_CARD_NAMES : CARD_NAMES);
const SOURCE: Record<MmaPromo, string> = {
  ufc: "ESPN'da",
  pfl: "ESPN'da",
  octagon: "Octagon saytida",
  boxing: "Boxerbook'da",
};
const TIME_NOTE: Record<MmaPromo, string> = { ufc: " (asosiy kard)", pfl: " (asosiy kard)", octagon: "", boxing: " (asosiy jang)" };

/** "🇺🇿 Ramazan Temirov" (g'olib — qalin). */
export function fighterName(f: MmaFighter, bold = false) {
  const flag = countryFlag(f.country);
  const name = escapeHtml(f.name);
  return `${flag ? `${flag} ` : ""}${bold ? `<b>${name}</b>` : name}`;
}

/** "KO/TKO (Punches), 2-raund 4:54". */
export function finishText(f: MmaFight) {
  const round = f.round ? `${f.round}-raund${f.time ? ` ${f.time}` : ""}` : null;
  return [f.method, round].filter(Boolean).join(", ");
}

/** Titul jangi: " · 🏆 WBC super middleweight title". */
const titleTag = (f: MmaFight) => (f.title ? ` · 🏆 ${escapeHtml(f.title)}` : "");

/** Bitta jang: "✅ <b>A</b> – B · KO/TKO, 1-raund 4:28"; hali bo'lmagan — vazn toifasi bilan. */
export function fightLine(f: MmaFight) {
  const [a, b] = f.fighters;
  if (f.status === "done") {
    const finish = finishText(f);
    const tail = finish ? ` · <i>${escapeHtml(finish)}</i>` : "";
    if (f.winner === null) return `🤝 ${fighterName(a)} – ${fighterName(b)}${tail}${titleTag(f)}`;
    const [w, l] = f.winner === 0 ? [a, b] : [b, a];
    return `✅ ${fighterName(w, true)} – ${fighterName(l)}${tail}${titleTag(f)}`;
  }
  const weight = f.weight ? ` · <i>${escapeHtml(f.weight)}</i>` : "";
  return `${f.status === "live" ? "🔴" : "▫️"} ${fighterName(a)} – ${fighterName(b)}${weight}${titleTag(f)}`;
}

/** Turnir sarlavhasi: nomi, asosiy jang, sana va joy. */
function eventHead(event: MmaEvent) {
  const lines = [`🥊 <b>${escapeHtml(event.name)}</b>`];
  if (event.headline) lines.push(`Asosiy jang: ${escapeHtml(event.headline)}`);
  const when = `📅 ${formatDay(event.date)}, ${formatTime(event.date)}${TIME_NOTE[event.promo]}`;
  lines.push(event.location ? `${when} · 📍 ${escapeHtml(event.location)}` : when);
  return lines;
}

/** Asosiy kard va dastlabki janglar bo'limlari. */
function cardLines(event: MmaEvent, prelims = true) {
  const names = cardNames(event);
  const lines: string[] = [];
  const main = event.fights.filter((f) => f.card === "main");
  const pre = event.fights.filter((f) => f.card === "prelims");
  if (main.length) lines.push("", `<b>${names.main}</b>`, ...main.map(fightLine));
  if (pre.length) {
    if (prelims) lines.push("", `<b>${names.prelims}</b>`, ...pre.map(fightLine));
    // Dastlabki janglar ko'rsatilmasa ham o'zbek jangchilari ishtirokidagilari qoladi.
    else if (pre.some(hasUzbek)) lines.push("", `<b>${names.prelims}: 🇺🇿</b>`, ...pre.filter(hasUzbek).map(fightLine));
  }
  return lines;
}

function sourceLink(event: MmaEvent) {
  return `<a href="${escapeHtml(event.url)}">${SOURCE[event.promo]} koʻrish</a>`;
}

/** Bot va xabarlar uchun to'liq turnir kartasi. */
export function mmaEventText(event: MmaEvent) {
  const lines = eventHead(event);
  const done = event.fights.filter((f) => f.status === "done").length;
  if (event.status === "live") {
    lines.push(event.fights.length ? `🔴 Jonli · ${done}/${event.fights.length} ta jang tugadi` : "🔴 Davom etmoqda");
  } else if (event.status === "done") {
    lines.push(done ? "🏁 Yakunlandi" : "⏳ Natijalar hali eʼlon qilinmagan");
  }
  if (event.fights.length) lines.push(...cardLines(event));
  else lines.push("", "Jang kartasi hali eʼlon qilinmagan.");
  if (event.stream && event.status !== "done") lines.push("", `📺 <a href="${escapeHtml(event.stream)}">Translyatsiya</a>`);
  lines.push("", sourceLink(event));
  return lines.join("\n");
}

/** "1 soatdan keyin" eslatmasi: asosiy kard va o'zbek jangchilari. */
export function mmaSoonText(event: MmaEvent) {
  const what = { ufc: "Asosiy kard", pfl: "Asosiy kard", octagon: "Turnir", boxing: "Asosiy jang" }[event.promo];
  const lines = [`⏰ ${what} ${formatLeft(event.date)}dan keyin boshlanadi`, "", ...eventHead(event)];
  lines.push(...cardLines(event, false));
  if (event.stream) lines.push("", `📺 <a href="${escapeHtml(event.stream)}">Translyatsiya</a>`);
  return lines.join("\n");
}

/** Jang yakunlandi (UFC, PFL, boks); o'zbek sportchisi bo'lsa — uning natijasi sarlavhada. */
export function mmaFightText(event: MmaEvent, fight: MmaFight) {
  const [a, b] = fight.fighters;
  let head = "🥊 Jang yakunlandi";
  if (isUzbek(a.country) && isUzbek(b.country)) {
    head = `🇺🇿 Oʻzbek ${event.promo === "boxing" ? "bokschilari" : "jangchilari"} oʻzaro bellashdi`;
  }
  else if (hasUzbek(fight)) {
    const side = isUzbek(a.country) ? 0 : 1;
    const name = escapeHtml(fight.fighters[side].name);
    head =
      fight.winner === side
        ? `🇺🇿 ${name} gʻalaba qozondi! 🎉`
        : fight.winner === null
          ? `🇺🇿 ${name} — durang`
          : `🇺🇿 ${name} magʻlub boʻldi`;
  }
  const where = [event.name, cardNames(event)[fight.card].toLowerCase(), fight.weight]
    .filter(Boolean)
    .map((s) => escapeHtml(s!))
    .join(" · ");
  return [`<b>${head}</b>`, where, "", fightLine(fight), "", sourceLink(event)].join("\n");
}

/** Turnir yakunlandi (Octagon — natijalar saytga kiritilganda): barcha natijalar. */
export function mmaResultsText(event: MmaEvent) {
  const head = event.promo !== "octagon" ? "yakunlandi" : "— natijalar";
  const lines = [`🏁 <b>${escapeHtml(event.name)}</b> ${head}`];
  if (event.headline) lines.push(`Asosiy jang: ${escapeHtml(event.headline)}`);
  lines.push(...cardLines(event), "", sourceLink(event));
  return lines.join("\n");
}
