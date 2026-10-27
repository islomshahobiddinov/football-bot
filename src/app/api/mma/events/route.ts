import { mmaSchedule } from "@/lib/mma";
import { getUser, route } from "@/lib/server";

// UFC va Octagon: kelgusi (va hozir ketayotgan) hamda so'nggi turnirlar.
export const GET = route(async (request) => {
  await getUser(request);
  const { upcoming, recent } = await mmaSchedule();
  return Response.json({ upcoming: upcoming.slice(0, 12), recent: recent.slice(0, 12) });
});
