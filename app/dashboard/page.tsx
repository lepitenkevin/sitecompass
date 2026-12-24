import Link from "next/link";
import { Activity, FolderKanban, ListChecks, Plus } from "lucide-react";
import { workspaceProjects } from "@/lib/workspace";
import ProjectList from "./projects/project-list";

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const projects = await workspaceProjects();
  const signoutFailed = (await searchParams).auth === "signout-failed";
  const totals = [
    { label: "Saved projects", value: projects.length, icon: FolderKanban },
    { label: "Completed audits", value: projects.reduce((sum, project) => sum + project.audit_count, 0), icon: Activity },
    { label: "Tracked keywords", value: projects.reduce((sum, project) => sum + project.keyword_count, 0), icon: ListChecks },
  ];
  return <div className="content workspace-content">
    <div className="page-header">
      <div><h1>Dashboard</h1><p>See audit activity and keyword tracking across your projects.</p></div>
      <Link className="button primary" href="/dashboard/projects"><Plus size={16} aria-hidden="true" /> Add project</Link>
    </div>
    {signoutFailed && <p className="status-message" role="alert">Sign-out failed. Try again.</p>}
    <div className="stats-grid">
      {totals.map(({ label, value, icon: Icon }) => <div className="card stat-card workspace-stat" key={label}>
        <div className="stat-top"><span className="severity-icon notice"><Icon size={18} aria-hidden="true" /></span>{label}</div>
        <strong>{value.toLocaleString()}</strong>
      </div>)}
    </div>
    <section className="card list-card">
      <div className="card-heading"><h2>Project activity</h2><Link className="text-button" href="/dashboard/projects">All projects</Link></div>
      <ProjectList projects={projects.slice(0, 8)} />
    </section>
  </div>;
}
