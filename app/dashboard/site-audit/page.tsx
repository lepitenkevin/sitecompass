import { requireWorkspaceUser } from "@/lib/workspace";
import Dashboard from "../../dashboard";

export default async function SiteAuditPage() {
  await requireWorkspaceUser();
  return <Dashboard />;
}
