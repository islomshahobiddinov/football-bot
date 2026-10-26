import { csTeamStats } from "@/lib/cs";
import { getUser, HttpError, route } from "@/lib/server";

type Ctx = RouteContext<"/api/cs2/teams/[id]">;

// Jamoa statistikasi: so'nggi o'yinlar, g'alabalar foizi, xaritalar, kelgusi o'yinlar.
export const GET = route(async (request, ctx: Ctx) => {
  await getUser(request);
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, "Jamoa topilmadi");
  const data = await csTeamStats(id);
  if (!data) throw new HttpError(503, "Statistikani yuklab bo'lmadi, keyinroq urinib ko'ring");
  return Response.json(data);
});
