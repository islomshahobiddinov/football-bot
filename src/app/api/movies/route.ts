import { movieFeed } from "@/lib/movies";
import { getUser, route } from "@/lib/server";

// So'nggi tarjima kinolar, seriallar va multfilmlar (saytlararo takrorlarsiz).
export const GET = route(async (request) => {
  await getUser(request);
  return Response.json({ movies: await movieFeed() });
});
