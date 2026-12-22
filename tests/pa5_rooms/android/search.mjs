// The Python runner passes this script to Node with src/frontend as its working directory.
import { roomApi } from "./src/shared/live.ts";
import { RoomService, conflict } from "./src/features/rooms/roomService.ts";

const { origin, now, query } = JSON.parse(process.env.PA5_SEARCH_INPUT);
if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin)) {
  throw new Error("Controlled data only");
}

const service = new RoomService(roomApi(origin), () => now);
try {
  const found = await service.search(query);
  const details = [];
  for (const { selection } of found.offers) {
    const item = await service.details(selection);
    details.push({ ...item, reason: conflict(item, selection, now) });
  }
  console.log(JSON.stringify({
    shorter: found.shorter,
    offers: found.offers.map(({ selection }) => selection),
    details,
  }));
} catch (error) {
  console.log(JSON.stringify({ error: error.message }));
}
