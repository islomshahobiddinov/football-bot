import { getUser, readJson, route, settingsOf } from "@/lib/server";
import { isLeague, updateUser, type SettingsPatch } from "@/lib/users";
import { LEAGUES } from "@/lib/db";
import { CS_TIERS, isCsTier } from "@/lib/format";

export const GET = route(async (request) => {
  const user = await getUser(request);
  return Response.json({
    user: { fullName: user.fullName, username: user.username },
    botReady: !!process.env.BOT_TOKEN,
    dataReady: !!process.env.FOOTBALL_DATA_TOKEN,
    csReady: !!process.env.PANDASCORE_TOKEN,
    settings: settingsOf(user),
  });
});

// Chempionatlar, CS2 turnir darajalari va xabar sozlamalari.
export const PATCH = route(async (request) => {
  const user = await getUser(request);
  const body = await readJson(request);
  const patch: SettingsPatch = {};
  if (Array.isArray(body.leagues)) {
    patch.leagues = LEAGUES.filter((l) => (body.leagues as unknown[]).some((v) => isLeague(v) && v === l));
  }
  if (Array.isArray(body.csTiers)) {
    patch.csTiers = CS_TIERS.filter((t) => (body.csTiers as unknown[]).some((v) => isCsTier(v) && v === t));
  }
  for (const key of ["notifySoon", "notifyStart", "notifyEnd", "onlyFavorites", "csNotifyMaps", "csNotifyMapStart", "newsFootball", "newsCs", "newsChess", "chessRounds", "chessUzb", "mmaUfc", "mmaPfl", "mmaOctagon", "mmaBoxing", "mmaFights", "movieFilms", "movieSerials", "youtubeShorts"] as const) {
    if (typeof body[key] === "boolean") patch[key] = body[key];
  }
  const updated = Object.keys(patch).length ? await updateUser(user, patch) : user;
  return Response.json({ settings: settingsOf(updated) });
});
