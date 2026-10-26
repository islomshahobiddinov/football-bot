import { csTournament } from "@/lib/cs";
import { getUser, HttpError, route } from "@/lib/server";

type Ctx = RouteContext<"/api/cs2/tournaments/[id]">;

// Turnir: jadval va o'yinlar.
export const GET = route(async (request, ctx: Ctx) => {
  await getUser(request);
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, "Turnir topilmadi");
  const data = await csTournament(id);
  if (!data) throw new HttpError(503, "Turnirni yuklab bo'lmadi, keyinroq urinib ko'ring");
  return Response.json(data);
});
