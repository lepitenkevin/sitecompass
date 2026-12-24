import Link from "next/link";
import { ChartNoAxesCombined } from "lucide-react";
import { database } from "@/lib/database";
import { siteColumns } from "@/lib/sites";
import { requireWorkspaceUser } from "@/lib/workspace";
import PositionTracker from "./position-tracker";

export default async function PositionTrackingPage({ searchParams }: PageProps<"/dashboard/position-tracking">) {
  const user = await requireWorkspaceUser();
  const db = database();
  if (!db) throw new Error("Workspace database is unavailable.");
  const { data: sites, error } = await db.from("audit_sites").select(siteColumns)
    .eq("user_id", user.id).order("created_at", { ascending: false });
  if (error) throw error;
  const selected = (await searchParams).site;
  const site = sites.find((entry) => entry.origin === selected) ?? sites[0];
  return <div className="content workspace-content">
    <div className="page-header"><div><h1>Position Tracking</h1><p>Record keyword positions and compare them across dates.</p></div></div>
    {site ? <PositionTracker key={site.created_at + site.origin} sites={sites} site={site} /> :
      <section className="card empty"><ChartNoAxesCombined size={22} aria-hidden="true" /><div>Save a project to track keyword positions. <Link className="text-button" href="/dashboard/projects">Add a project</Link></div></section>}
  </div>;
}
