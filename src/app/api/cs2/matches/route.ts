import { csMatchDtos, csMatchesOfDay } from "@/lib/cs";
import { CS_TIERS } from "@/lib/format";
import { getUser, route } from "@/lib/server";

// Toshkent vaqti bo'yicha bir kunlik CS2 o'yinlari (barcha darajalar): /api/cs2/matches?day=0
export const GET = route(async (request) => {
  await getUser(request);
  const day = Math.min(6, Math.max(-2, Math.round(Number(new URL(request.url).searchParams.get("day")) || 0)));
  return Response.json({ matches: await csMatchDtos(await csMatchesOfDay(day, CS_TIERS)) });
});
