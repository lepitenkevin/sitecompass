export type PositionSource = "manual" | "search-console";
export type PositionSnapshot = { observed_on: string; position: number };
export type TrackedKeyword = { id: string; keyword: string; snapshots: PositionSnapshot[] };
export const positionPageSize = 25;

export function isPositionSource(value: unknown): value is PositionSource {
  return value === "manual" || value === "search-console";
}
