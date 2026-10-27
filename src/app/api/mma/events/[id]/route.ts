import { isMmaEventId, mmaEvent } from "@/lib/mma";
import { getUser, HttpError, route } from "@/lib/server";

type Ctx = RouteContext<"/api/mma/events/[id]">;

// Turnir: jang kartasi va natijalar.
export const GET = route(async (request, ctx: Ctx) => {
  await getUser(request);
  const { id } = await ctx.params;
  if (!isMmaEventId(id)) throw new HttpError(404, "Turnir topilmadi");
  const event = await mmaEvent(id);
  if (!event) throw new HttpError(503, "Turnirni yuklab bo'lmadi, keyinroq urinib ko'ring");
  return Response.json(event);
});
