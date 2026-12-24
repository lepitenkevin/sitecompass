import { workspaceProjects } from "@/lib/workspace";
import AddProject from "./add-project";
import ProjectList from "./project-list";

export default async function ProjectsPage() {
  const projects = await workspaceProjects();
  return <div className="content workspace-content">
    <div className="page-header"><div><h1>Projects</h1><p>Manage your saved websites and open their SEO tools.</p></div></div>
    <AddProject />
    <section className="card list-card">
      <div className="card-heading"><h2>Saved projects</h2></div>
      <ProjectList projects={projects} />
    </section>
  </div>;
}
