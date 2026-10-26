import { csTournaments } from "@/lib/cs";
import { getUser, HttpError, route } from "@/lib/server";

// Davom etayotgan, kelgusi va yaqinda tugagan CS2 turnirlari.
export const GET = route(async (request) => {
  await getUser(request);
  const data = await csTournaments();
  if (!data) throw new HttpError(503, "Turnirlarni yuklab bo'lmadi, keyinroq urinib ko'ring");
  return Response.json({ ...data.data, fetchedAt: data.fetchedAt });
});
