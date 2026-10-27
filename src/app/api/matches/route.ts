import { LEAGUES } from "@/lib/db";
import { matchesOfDay, teamCrests } from "@/lib/matches";
import { getUser, route } from "@/lib/server";

// Toshkent vaqti bo'yicha bir kunlik o'yinlar: /api/matches?day=0 (bugun), -1 (kecha), 1 (ertaga)...
export const GET = route(async (request) => {
  await getUser(request);
  const day = Math.min(6, Math.max(-2, Math.round(Number(new URL(request.url).searchParams.get("day")) || 0)));
  const list = await matchesOfDay(day, LEAGUES);
  const ids = list.flatMap((m) => [m.homeId, m.awayId]).filter((id): id is number => id !== null);
  const crests = await teamCrests([...new Set(ids)]);
  return Response.json({
    matches: list.map((m) => ({
      id: m.id,
      league: m.league,
      matchday: m.matchday,
      kickoff: m.kickoff,
      status: m.status,
      home: {
        id: m.homeId,
        name: m.homeName,
        crest: m.homeId ? (crests.get(m.homeId) ?? null) : null,
        country: m.homeCountry,
      },
      away: {
        id: m.awayId,
        name: m.awayName,
        crest: m.awayId ? (crests.get(m.awayId) ?? null) : null,
        country: m.awayCountry,
      },
      homeScore: m.homeScore,
      awayScore: m.awayScore,
    })),
  });
});
