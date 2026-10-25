import { teamsByIds } from "@/lib/matches";
import { getUser, HttpError, readJson, route, settingsOf } from "@/lib/server";
import { toggleFavorite, updateUser } from "@/lib/users";

// Sevimli jamoalar ro'yxati (nomi va gerbi bilan).
export const GET = route(async (request) => {
  const user = await getUser(request);
  const list = await teamsByIds(user.favorites);
  return Response.json({ teams: list.sort((a, b) => a.shortName.localeCompare(b.shortName)) });
});

// Jamoani sevimlilarga qo'shadi yoki olib tashlaydi: { teamId }.
export const POST = route(async (request) => {
  const user = await getUser(request);
  const { teamId } = await readJson<{ teamId?: unknown }>(request);
  const id = Number(teamId);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Jamoa topilmadi");
  const updated = await updateUser(user, { favorites: toggleFavorite(user.favorites, id) });
  return Response.json({ settings: settingsOf(updated) });
});
