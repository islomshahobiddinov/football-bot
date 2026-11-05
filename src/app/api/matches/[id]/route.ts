import { footballMatchView } from "@/lib/match-details";
import { getUser, HttpError, route } from "@/lib/server";

type Ctx = RouteContext<"/api/matches/[id]">;

// Bitta futbol o'yini: hisob, gollar, kartochkalar, statistika, o'yinchilar baholari.
export const GET = route(async (request, ctx: Ctx) => {
  await getUser(request);
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, "O'yin topilmadi");
  const match = await footballMatchView(id);
  if (!match) throw new HttpError(404, "O'yin topilmadi");
  return Response.json({ match });
});
