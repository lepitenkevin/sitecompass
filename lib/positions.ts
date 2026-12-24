export type PositionSource = "manual" | "search-console";
export type PositionSnapshot = { observed_on: string; position: number };
export type TrackedKeyword = { id: string; keyword: string; snapshots: PositionSnapshot[] };
export const positionPageSize = 25;

export type PositionBucket = {
  observed_on: string;
  observed: number;
  average: number;
  bands: [number, number, number, number, number];
};
export type PositionLeader = { keyword: string; position: number; change: number | null };
export type PositionOverview = {
  tracked: number;
  dates: string[];
  selected_date: string | null;
  comparison_date: string | null;
  history: PositionBucket[];
  improved_count: number;
  declined_count: number;
  unchanged_count: number;
  leaders: PositionLeader[];
  improved: PositionLeader[];
  declined: PositionLeader[];
};

export function isPositionSource(value: unknown): value is PositionSource {
  return value === "manual" || value === "search-console";
}

export function isPositionDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
