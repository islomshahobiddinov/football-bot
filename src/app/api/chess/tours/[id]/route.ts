import { fetchStandings, fetchTour } from "@/lib/chess";
import { getUser, HttpError, route } from "@/lib/server";

type Ctx = RouteContext<"/api/chess/tours/[id]">;

// Turnir: ma'lumot, turlar va jadval.
export const GET = route(async (request, ctx: Ctx) => {
  await getUser(request);
  const { id } = await ctx.params;
  if (!/^[\w-]{1,20}$/.test(id)) throw new HttpError(404, "Turnir topilmadi");
  const [data, standings] = await Promise.all([fetchTour(id), fetchStandings(id)]);
  if (!data) throw new HttpError(503, "Turnirni yuklab bo'lmadi, keyinroq urinib ko'ring");
  const { tour, rounds } = data;
  return Response.json({
    tour: { id: tour.id, name: tour.name, url: tour.url, dates: tour.dates ?? [], info: tour.info ?? {} },
    rounds,
    standings: [...(standings ?? [])].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)),
  });
});
