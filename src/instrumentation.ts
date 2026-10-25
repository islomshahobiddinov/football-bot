export async function register() {
  // Serverless'da (Vercel) doimiy jarayon yo'q: bot webhook orqali, yangilanish va xabarlar /api/cron orqali.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL) return;
  try {
    const { startBackground } = await import("./lib/background");
    startBackground();
  } catch (err) {
    // Fon ishlari buzilsa ham ilova ishlashda davom etadi.
    console.error("Fon jarayonlarini ishga tushirib bo'lmadi:", err);
  }
}
