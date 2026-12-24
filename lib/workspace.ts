import { cache } from "react";
import { redirect } from "next/navigation";
import { currentUser } from "./auth";
import { database } from "./database";
import { summarize, type Report, type SavedSite } from "./report";

export const requireWorkspaceUser = cache(async () => {
  const user = await currentUser(true);
  if (!user) redirect("/login");
  return user;
});

type ProjectRow = SavedSite & {
  latest_report: Report | null;
  audit_count: number;
  keyword_count: number;
  active_job: "queued" | "running" | null;
};

export const workspaceProjects = cache(async () => {
  const user = await requireWorkspaceUser();
  const db = database();
  if (!db) throw new Error("Workspace database is unavailable.");
  const { data, error } = await db.rpc("sitecompass_project_overview", { owner_id: user.id });
  if (error) throw error;
  return (data as ProjectRow[]).map(({ latest_report, ...project }) => ({
    ...project, score: latest_report ? summarize(latest_report).score : null, lastAudit: latest_report?.createdAt,
  }));
});
