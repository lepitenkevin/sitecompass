import type { database } from "./database";

export const siteColumns = "origin,start_url";

export async function saveSite(db: NonNullable<ReturnType<typeof database>>, userId: string, site: URL) {
  const { error } = await db.from("audit_sites").upsert({
    user_id: userId, origin: site.origin, start_url: site.href,
  }, { onConflict: "user_id,origin", ignoreDuplicates: true });
  if (error) throw error;
  return { origin: site.origin, start_url: site.href };
}
