import { runChess } from "./chess";
import { refreshCs } from "./cs";
import { runCsNotifications } from "./cs-notifications";
import { refreshMatches } from "./matches";
import { runNews } from "./news";
import { runNotifications } from "./notifications";

/** Bitta qadam: futbol va CS2 o'yinlarini yangilash, so'ng xabarlar, shaxmat natijalari va yangiliklar. */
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
  let sent = await runNotifications();
  try {
    sent += await runCsNotifications();
  } catch (err) {
    console.error("CS2 xabarlari xatosi:", err);
  }
  try {
    sent += await runChess();
  } catch (err) {
    console.error("Shaxmat xatosi:", err);
  }
  try {
    sent += await runNews();
  } catch (err) {
    console.error("Yangiliklar xatosi:", err);
  }
  return sent;
}
