import { parse } from "csv-parse/sync";

export class PositionInputError extends Error {}

export type PositionEntry = { keyword: string; position: number | null };

export function normalizeKeyword(value: unknown) {
  const keyword = typeof value === "string" ? value.trim().replace(/\s+/g, " ").toLowerCase() : "";
  if (!keyword || keyword.length > 200 || /[\u0000-\u001F\u007F]/.test(keyword)) {
    throw new PositionInputError("Enter a keyword between 1 and 200 characters.");
  }
  return keyword;
}

export function parseSearchConsoleCsv(csv: unknown) {
  if (typeof csv !== "string" || !csv.length || Buffer.byteLength(csv) > 512_000) {
    throw new PositionInputError("Choose a Queries CSV file under 500 KB.");
  }
  let rows: string[][];
  try {
    rows = parse(csv, { bom: true, trim: true, skip_empty_lines: true, max_record_size: 6_000 });
  } catch {
    throw new PositionInputError("The CSV could not be read. Use the Queries file from a Search Console export.");
  }
  const columns = rows.shift()?.map((value) => value.toLowerCase()) ?? [];
  const keyword = columns.findIndex((value) => ["query", "queries", "top queries", "keyword"].includes(value));
  const position = columns.findIndex((value) => ["position", "average position"].includes(value));
  if (keyword < 0 || position < 0) throw new PositionInputError("The CSV needs Query and Position columns.");
  if (rows.length > 1_000) throw new PositionInputError("Import a CSV with up to 1,000 queries at a time.");

  const entries = new Map<string, PositionEntry>();
  let skipped = 0;
  for (const row of rows) {
    const raw = row[position];
    if (!row[keyword] || !raw || raw === "-" || raw === "~" || Number(raw) === 0) {
      skipped++;
      continue;
    }
    const rank = Number(raw);
    if (!/^\d+(?:\.\d+)?$/.test(raw) || rank < 1 || rank > 10_000) {
      throw new PositionInputError("One or more positions are invalid. Use the English Queries CSV with a decimal point.");
    }
    const word = normalizeKeyword(row[keyword]);
    entries.set(word, { keyword: word, position: rank });
  }
  if (!entries.size) throw new PositionInputError("The CSV has no queries with a recorded position.");
  return { entries: Array.from(entries.values()), skipped };
}
