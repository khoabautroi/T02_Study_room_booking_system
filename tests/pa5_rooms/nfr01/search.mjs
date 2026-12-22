// Run via qa_runtime.search_client from src/frontend so imports use the app's own modules.
import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";
import { roomApi } from "./src/shared/live.ts";
import { RoomService } from "./src/features/rooms/roomService.ts";

const { origin, day, scenario, expected } = JSON.parse(process.env.PA5_SEARCH_INPUT);
if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin)) {
  throw new Error("Use the local QA server");
}

const readers = 50;
const rounds = 5;
const warmupCount = 10;
const users = Array.from({ length: readers }, () => new RoomService(roomApi(origin)));
const query = { day, start: 10, end: 12, minSeats: 0, equipment: [] };
const shorter = scenario === "shorter";

// Record the HTTP result separately for every concurrent RoomService call.
const requests = new AsyncLocalStorage();
const rawFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  const state = requests.getStore();
  if (url !== origin + "/api/v1/rooms?day=" + day || options.method !== "GET") {
    throw new Error("Unexpected route");
  }
  state.gets++;
  const result = await rawFetch(url, { ...options, redirect: "error" });
  state.status = result.status;
  return result;
};

let active = 0;
let peak = 0;
function once(round, user, base) {
  const state = { gets: 0, status: null };
  return requests.run(state, async () => {
    let response;
    let error = null;
    const start = performance.now();
    active++;
    peak = Math.max(peak, active);
    try {
      response = await users[user].search(query);
    } catch (failure) {
      error = failure.name;
    } finally {
      active--;
    }
    const end = performance.now();
    const offers = (response?.offers ?? []).map(offer => offer.selection);
    const ids = offers.map(item => item.roomId).sort();
    const valid =
      !error && state.status === 200 && state.gets === 1 &&
      response?.shorter === shorter && JSON.stringify(ids) === JSON.stringify(expected) &&
      offers.every(item =>
        item.day === day && item.start === 10 && item.end === (shorter ? 11 : 12) &&
        item.roomId === "R" + item.room && item.floor === Number(item.room[0])
      );
    return {
      round,
      user: user + 1,
      start_ms: +(start - base).toFixed(6),
      end_ms: +(end - base).toFixed(6),
      ms: +(end - start).toFixed(6),
      http: state.status,
      gets: state.gets,
      rooms: ids.join(" "),
      shorter: response?.shorter ?? null,
      valid,
      error,
    };
  });
}

const warmups = [];
const warmStart = performance.now();
for (let i = 0; i < warmupCount; i++) {
  const row = await once(0, i, warmStart);
  warmups.push(row);
  if (!row.valid) {
    throw new Error("Unexpected warm-up result, status " + row.http + " returned " + row.rooms);
  }
}

const rows = [];
const peaks = [];
const startTime = new Date().toISOString();
const begin = performance.now();
for (let round = 1; round <= rounds; round++) {
  peak = 0;
  const batch = await Promise.all(users.map((_, i) => once(round, i, begin)));
  peaks.push(peak);
  rows.push(...batch);
}
const durationMs = performance.now() - begin;
console.log(JSON.stringify({
  scenario, query, expected, startTime, endTime: new Date().toISOString(),
  durationMs, peaks, readers, rounds, warmups, rows, node: process.version,
}));
