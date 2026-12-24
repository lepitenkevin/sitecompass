import Link from "next/link";
import { ArrowUpRight, Globe2 } from "lucide-react";
import { domain } from "@/lib/report";
import type { workspaceProjects } from "@/lib/workspace";

const date = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default function ProjectList({ projects }: { projects: Awaited<ReturnType<typeof workspaceProjects>> }) {
  if (!projects.length) return <div className="empty"><Globe2 size={20} /> No saved projects yet.</div>;
  return <div className="table-scroll">
    <table className="workspace-table">
      <thead><tr><th scope="col">Project</th><th scope="col">Site health</th><th scope="col">Latest audit</th><th scope="col">Keywords</th><th scope="col">Tools</th></tr></thead>
      <tbody>
        {projects.map((project) => {
          const site = encodeURIComponent(project.origin);
          return <tr key={project.origin}>
            <td><strong>{domain(project.origin)}</strong><small>{project.origin}</small></td>
            <td>{project.score === null ? "—" : `${project.score}%`}</td>
            <td>
              {project.lastAudit ? date.format(new Date(project.lastAudit)) : "No audit yet"}
              {project.active_job && <small className="workspace-running">{project.active_job === "queued" ? "Audit queued" : "Audit running"}</small>}
            </td>
            <td>{project.keyword_count.toLocaleString()}</td>
            <td><div className="project-links">
              <Link href={`/dashboard/site-audit?site=${site}`}>Audit <ArrowUpRight size={13} aria-hidden="true" /></Link>
              <Link href={`/dashboard/position-tracking?site=${site}`}>Positions <ArrowUpRight size={13} aria-hidden="true" /></Link>
            </div></td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}
