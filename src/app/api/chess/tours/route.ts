import { trackedTours, upcomingTours } from "@/lib/chess";
import { getUser, route } from "@/lib/server";

// Kuzatilayotgan faol turnirlar (elita va o'zbeklar qatnashayotganlari) va tez orada boshlanadiganlar.
export const GET = route(async (request) => {
  await getUser(request);
  const [active, upcoming] = await Promise.all([trackedTours(), upcomingTours()]);
  const summary = (b: Awaited<ReturnType<typeof upcomingTours>>[number], uzb: boolean) => ({
    id: b.tour.id,
    name: b.tour.name,
    tier: b.tour.tier ?? null,
    dates: b.tour.dates ?? [],
    uzb,
    round: b.round ?? null,
  });
  return Response.json({
    active: active.map((b) => summary(b, b.uzb)),
    upcoming: upcoming.slice(0, 10).map((b) => summary(b, false)),
  });
});
