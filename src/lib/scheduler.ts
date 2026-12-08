import { runChess } from "./chess";
import { refreshCs } from "./cs";
import { runCsNotifications } from "./cs-notifications";
import { refreshMatches } from "./matches";
import { runMma } from "./mma";
import { runMovies } from "./movies";
import { runNews } from "./news";
import { runNotifications } from "./notifications";
import { runYoutube } from "./youtube";

/** `DISABLE` env'da o'chirib qo'yish mumkin bo'lgan bo'limlar. Futbol o'chirilmaydi. */
export const OPTIONAL_PARTS = ["cs", "news", "movies", "youtube", "chess", "mma"] as const;
type Part = (typeof OPTIONAL_PARTS)[number];

/**
 * O'chirilgan bo'limlar: DISABLE=movies,chess — vergul bilan, katta-kichik harf farqsiz.
 * Ular tick'da umuman ishlamaydi (tashqi so'rov ham, xabar ham yo'q) — serverless'da CPU tejaladi.
 */
function disabledParts(): Set<Part> {
  const known = new Set<string>(OPTIONAL_PARTS);
  const list = (process.env.DISABLE ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const name of list) {
    if (!known.has(name)) console.warn(`DISABLE: noma'lum bo'lim "${name}" (mavjudlari: ${OPTIONAL_PARTS.join(", ")})`);
  }
  return new Set(list.filter((name): name is Part => known.has(name)));
}

/** Bitta qadam: futbol va CS2 o'yinlarini yangilash, so'ng xabarlar, yangiliklar, kinolar, YouTube, shaxmat va MMA. */
export async function runTick(): Promise<number> {
  const off = disabledParts();
  try {
    await refreshMatches();
  } catch (err) {
    // API ishlamasa ham bazadagi jadval bo'yicha "1 soat oldin" xabarlari ketaveradi.
    console.error("O'yinlarni yangilash xatosi:", err);
  }
  if (!off.has("cs")) {
    try {
      await refreshCs();
    } catch (err) {
      console.error("CS2 o'yinlarini yangilash xatosi:", err);
    }
  }
  let sent = 0;
  try {
    sent += await runNotifications();
  } catch (err) {
    console.error("Futbol xabarlari xatosi:", err);
  }
  // Yangiliklar shaxmatdan oldin: shaxmatning birinchi tekshiruvi (o'nlab Lichess so'rovi) ularni kechiktirmasin.
  const steps: [Part, string, () => Promise<number>][] = [
    ["cs", "CS2 xabarlari", runCsNotifications],
    ["news", "Yangiliklar", runNews],
    ["movies", "Kinolar", runMovies],
    ["youtube", "YouTube", runYoutube],
    ["chess", "Shaxmat", runChess],
    ["mma", "MMA", runMma],
  ];
  for (const [part, label, run] of steps) {
    if (off.has(part)) continue;
    try {
      sent += await run();
    } catch (err) {
      console.error(`${label} xatosi:`, err);
    }
  }
  return sent;
}
