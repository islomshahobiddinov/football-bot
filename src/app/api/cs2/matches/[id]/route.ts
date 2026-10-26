import { csMatchView } from "@/lib/cs";
import { getUser, HttpError, route } from "@/lib/server";

type Ctx = RouteContext<"/api/cs2/matches/[id]">;

// Bitta o'yin: hisob, xaritalar, translyatsiya.
export const GET = route(async (request, ctx: Ctx) => {
  await getUser(request);
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, "O'yin topilmadi");
  const match = await csMatchView(id);
  if (!match) throw new HttpError(404, "O'yin topilmadi");
  return Response.json({ match });
});
