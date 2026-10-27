import { getUser, HttpError, readJson, route } from "@/lib/server";
import { addChannel, listChannels, removeChannel } from "@/lib/youtube";

// Kuzatilayotgan YouTube kanallar.
export const GET = route(async (request) => {
  await getUser(request);
  return Response.json({ channels: await listChannels() });
});

// Kanal qo'shadi: { url } — havola, @handle yoki video havolasi.
export const POST = route(async (request) => {
  await getUser(request);
  const { url } = await readJson<{ url?: unknown }>(request);
  if (typeof url !== "string") throw new HttpError(400, "Kanal havolasini kiriting");
  await addChannel(url);
  return Response.json({ channels: await listChannels() });
});

// Kanalni olib tashlaydi: { id }.
export const DELETE = route(async (request) => {
  await getUser(request);
  const { id } = await readJson<{ id?: unknown }>(request);
  if (typeof id !== "string") throw new HttpError(400, "Kanal topilmadi");
  await removeChannel(id);
  return Response.json({ channels: await listChannels() });
});
