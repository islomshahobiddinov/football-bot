import { runChess } from "./chess";
import { refreshCs } from "./cs";
import { runCsNotifications } from "./cs-notifications";
import { refreshMatches } from "./matches";
import { runMma } from "./mma";
import { runMovies } from "./movies";
import { runNews } from "./news";
import { runNotifications } from "./notifications";
import { runYoutube } from "./youtube";

/** Bitta qadam: futbol va CS2 o'yinlarini yangilash, so'ng xabarlar, yangiliklar, kinolar, YouTube, shaxmat va MMA. */
export async function runTick(): Promise<number> {
  try {
    await refreshMatches();
  } catch (err) {
    // API ishlamasa ham bazadagi jadval bo'yicha "1 soat oldin" xabarlari ketaveradi.
    console.error("O'yinlarni yangilash xatosi:", err);
  }
  try {
    await refreshCs();
  } catch (err) {
    console.error("CS2 o'yinlarini yangilash xatosi:", err);
  }
  let sent = 0;
  try {
    sent += await runNotifications();
  } catch (err) {
    console.error("Futbol xabarlari xatosi:", err);
  }
  try {
    sent += await runCsNotifications();
  } catch (err) {
    console.error("CS2 xabarlari xatosi:", err);
  }
  // Yangiliklar shaxmatdan oldin: shaxmatning birinchi tekshiruvi (o'nlab Lichess so'rovi) ularni kechiktirmasin.
  try {
    sent += await runNews();
  } catch (err) {
    console.error("Yangiliklar xatosi:", err);
  }
  try {
    sent += await runMovies();
  } catch (err) {
    console.error("Kinolar xatosi:", err);
  }
  try {
    sent += await runYoutube();
  } catch (err) {
    console.error("YouTube xatosi:", err);
  }
  try {
    sent += await runChess();
  } catch (err) {
    console.error("Shaxmat xatosi:", err);
  }
  try {
    sent += await runMma();
  } catch (err) {
    console.error("MMA xatosi:", err);
  }
  return sent;
}
