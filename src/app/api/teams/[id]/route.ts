import { getUser, HttpError, route } from "@/lib/server";
import { teamProfile } from "@/lib/team-profile";

type Ctx = RouteContext<"/api/teams/[id]">;

// Futbol jamoasi profili: ma'lumotlar, tarkib, so'nggi natijalar, kelgusi o'yinlar.
export const GET = route(async (request, ctx: Ctx) => {
  await getUser(request);
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, "Jamoa topilmadi");
  const data = await teamProfile(id);
  if (!data) throw new HttpError(503, "Jamoa ma'lumotlarini yuklab bo'lmadi, keyinroq urinib ko'ring");
  return Response.json(data);
});
