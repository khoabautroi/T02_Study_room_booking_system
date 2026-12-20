import { useEffect, useRef, useState } from "react";
import { roomService } from "../../shared/preview";
import { initialQuery, type Query, type Results } from "./roomService";

type SearchState = { kind: "idle" | "loading" } | { kind: "ready"; results: Results } | { kind: "error"; message: string };
export function useRoomSearch() {
  const [query, setQuery] = useState(() => initialQuery(Date.now()));
  const [state, setState] = useState<SearchState>({ kind: "idle" });
  const generation = useRef(0);
  const pending = useRef<number | null>(null);
  function change(next: Query) {
    generation.current++;
    setQuery(next);
    setState({ kind: "idle" });
  }
  async function run(criteria: Query, force = false) {
    if (!force && pending.current === generation.current) return;
    const request = ++generation.current;
    pending.current = request;
    setState({ kind: "loading" });
    try {
      const results = await roomService.search(criteria);
      if (generation.current === request) setState({ kind: "ready", results });
    } catch (error) {
      if (generation.current === request) setState({ kind: "error", message: error instanceof Error ? error.message : "Không tải được phòng." });
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }
  function reset() {
    const next = initialQuery(Date.now());
    change(next);
    void run(next);
  }
  useEffect(() => {
    void run(query);
    return () => { generation.current++; };
  }, []);
  return { query, state, change, search: () => run(query), refresh: () => run(query, true), reset };
}
