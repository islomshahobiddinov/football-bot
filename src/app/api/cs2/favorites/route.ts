import { csTeamsByIds } from "@/lib/cs";
import { getUser, HttpError, readJson, route, settingsOf } from "@/lib/server";
import { toggleFavorite, updateUser } from "@/lib/users";

// Sevimli CS2 jamoalari (nomi va logosi bilan).
export const GET = route(async (request) => {
  const user = await getUser(request);
  const list = await csTeamsByIds(user.csFavorites);
  return Response.json({ teams: list.sort((a, b) => a.name.localeCompare(b.name)) });
});

// Jamoani sevimlilarga qo'shadi yoki olib tashlaydi: { teamId }.
export const POST = route(async (request) => {
  const user = await getUser(request);
  const { teamId } = await readJson<{ teamId?: unknown }>(request);
  const id = Number(teamId);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Jamoa topilmadi");
  const updated = await updateUser(user, { csFavorites: toggleFavorite(user.csFavorites, id) });
  return Response.json({ settings: settingsOf(updated) });
});
