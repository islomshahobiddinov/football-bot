import { fetchRound } from "@/lib/chess";
import { getUser, HttpError, route } from "@/lib/server";

type Ctx = RouteContext<"/api/chess/rounds/[id]">;

// Tur partiyalari va natijalari (jonli turda — 1 daqiqa kesh).
export const GET = route(async (request, ctx: Ctx) => {
  await getUser(request);
  const { id } = await ctx.params;
  if (!/^[\w-]{1,20}$/.test(id)) throw new HttpError(404, "Tur topilmadi");
  const data = await fetchRound(id);
  if (!data) throw new HttpError(503, "Turni yuklab bo'lmadi, keyinroq urinib ko'ring");
  return Response.json({ round: data.round, games: data.games });
});
