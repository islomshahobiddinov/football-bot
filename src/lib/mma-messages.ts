import { escapeHtml } from "./bot";
import { countryFlag, formatDay, formatLeft, formatTime, isUzbek } from "./format";
import type { MmaEvent, MmaFight, MmaFighter } from "./types";

export const hasUzbek = (f: MmaFight) => f.fighters.some((x) => isUzbek(x.country));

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

/** Bitta jang: "✅ <b>A</b> – B · KO/TKO, 1-raund 4:28"; hali bo'lmagan — vazn toifasi bilan. */
export function fightLine(f: MmaFight) {
  const [a, b] = f.fighters;
  if (f.status === "done") {
    const finish = finishText(f);
    const tail = finish ? ` · <i>${escapeHtml(finish)}</i>` : "";
    if (f.winner === null) return `🤝 ${fighterName(a)} – ${fighterName(b)}${tail}`;
    const [w, l] = f.winner === 0 ? [a, b] : [b, a];
    return `✅ ${fighterName(w, true)} – ${fighterName(l)}${tail}`;
  }
  const weight = f.weight ? ` · <i>${escapeHtml(f.weight)}</i>` : "";
  return `${f.status === "live" ? "🔴" : "▫️"} ${fighterName(a)} – ${fighterName(b)}${weight}`;
}

/** Turnir sarlavhasi: nomi, asosiy jang, sana va joy. */
function eventHead(event: MmaEvent) {
  const lines = [`🥊 <b>${escapeHtml(event.name)}</b>`];
  if (event.headline) lines.push(`Asosiy jang: ${escapeHtml(event.headline)}`);
  const when = `📅 ${formatDay(event.date)}, ${formatTime(event.date)}${event.promo === "ufc" ? " (asosiy kard)" : ""}`;
  lines.push(event.location ? `${when} · 📍 ${escapeHtml(event.location)}` : when);
  return lines;
}

/** Asosiy kard va dastlabki janglar bo'limlari. */
function cardLines(fights: MmaFight[], prelims = true) {
  const lines: string[] = [];
  const main = fights.filter((f) => f.card === "main");
  const pre = fights.filter((f) => f.card === "prelims");
  if (main.length) lines.push("", "<b>Asosiy kard</b>", ...main.map(fightLine));
  if (pre.length) {
    if (prelims) lines.push("", "<b>Dastlabki janglar</b>", ...pre.map(fightLine));
    // Dastlabki janglar ko'rsatilmasa ham o'zbek jangchilari ishtirokidagilari qoladi.
    else if (pre.some(hasUzbek)) lines.push("", "<b>Dastlabki janglarda 🇺🇿</b>", ...pre.filter(hasUzbek).map(fightLine));
  }
  return lines;
}

function sourceLink(event: MmaEvent) {
  return `<a href="${escapeHtml(event.url)}">${event.promo === "ufc" ? "ESPN'da" : "Octagon saytida"} koʻrish</a>`;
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
  if (event.fights.length) lines.push(...cardLines(event.fights));
  else lines.push("", "Jang kartasi hali eʼlon qilinmagan.");
  if (event.stream && event.status !== "done") lines.push("", `📺 <a href="${escapeHtml(event.stream)}">Translyatsiya</a>`);
  lines.push("", sourceLink(event));
  return lines.join("\n");
}

/** "1 soatdan keyin" eslatmasi: asosiy kard va o'zbek jangchilari. */
export function mmaSoonText(event: MmaEvent) {
  const what = event.promo === "ufc" ? "Asosiy kard" : "Turnir";
  const lines = [`⏰ ${what} ${formatLeft(event.date)}dan keyin boshlanadi`, "", ...eventHead(event)];
  lines.push(...cardLines(event.fights, false));
  if (event.stream) lines.push("", `📺 <a href="${escapeHtml(event.stream)}">Translyatsiya</a>`);
  return lines.join("\n");
}

/** UFC: jang yakunlandi; o'zbek jangchisi bo'lsa — uning natijasi sarlavhada. */
export function mmaFightText(event: MmaEvent, fight: MmaFight) {
  const [a, b] = fight.fighters;
  let head = "🥊 Jang yakunlandi";
  if (isUzbek(a.country) && isUzbek(b.country)) head = "🇺🇿 Oʻzbek jangchilari oʻzaro bellashdi";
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
  const where = [event.name, fight.card === "main" ? "asosiy kard" : "dastlabki janglar", fight.weight]
    .filter(Boolean)
    .map((s) => escapeHtml(s!))
    .join(" · ");
  return [`<b>${head}</b>`, where, "", fightLine(fight), "", sourceLink(event)].join("\n");
}

/** Turnir yakunlandi (Octagon — natijalar saytga kiritilganda): barcha natijalar. */
export function mmaResultsText(event: MmaEvent) {
  const head = event.promo === "ufc" ? "yakunlandi" : "— natijalar";
  const lines = [`🏁 <b>${escapeHtml(event.name)}</b> ${head}`];
  if (event.headline) lines.push(`Asosiy jang: ${escapeHtml(event.headline)}`);
  lines.push(...cardLines(event.fights), "", sourceLink(event));
  return lines.join("\n");
}
