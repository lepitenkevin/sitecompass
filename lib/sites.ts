import type { database } from "./database";

export const siteColumns = "origin,start_url,created_at";

export async function saveSite(db: NonNullable<ReturnType<typeof database>>, userId: string, site: URL) {
  const added = await db.from("audit_sites").upsert({
    user_id: userId, origin: site.origin, start_url: site.href,
  }, { onConflict: "user_id,origin", ignoreDuplicates: true }).select(siteColumns).maybeSingle();
  if (added.error) throw added.error;
  if (added.data) return added.data;

  const existing = await db.from("audit_sites").select(siteColumns)
    .eq("user_id", userId).eq("origin", site.origin).single();
  if (existing.error) throw existing.error;
  return existing.data;
}
