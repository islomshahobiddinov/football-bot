import { getStandings } from "@/lib/matches";
import { getUser, HttpError, route } from "@/lib/server";
import { isLeague } from "@/lib/users";

type Ctx = RouteContext<"/api/standings/[league]">;

export const GET = route(async (request, ctx: Ctx) => {
  await getUser(request);
  const { league } = await ctx.params;
  if (!isLeague(league)) throw new HttpError(404, "Chempionat topilmadi");
  const data = await getStandings(league);
  if (!data) throw new HttpError(503, "Jadvalni yuklab bo'lmadi, keyinroq urinib ko'ring");
  return Response.json(data);
});
