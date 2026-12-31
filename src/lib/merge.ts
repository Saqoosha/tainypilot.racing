export interface Row<T> { key: string; time: number; value: T }
/** The best row of each entrant, fastest first. Equal times keep their order: who was there first stays ahead. */
export function best<T>(rows: Row<T>[]): Row<T>[] {
  const m = new Map<string, Row<T>>();
  for (const r of rows) if (!m.has(r.key) || r.time < m.get(r.key)!.time) { m.delete(r.key); m.set(r.key, r); }
  return [...m.values()].sort((a, b) => a.time - b.time);
}
