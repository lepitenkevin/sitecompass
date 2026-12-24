import { requireWorkspaceUser } from "@/lib/workspace";
import WorkspaceShell from "./workspace-shell";
import "./workspace.css";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await requireWorkspaceUser();
  return <WorkspaceShell username={String(user.app_metadata.sitecompass_username)}>{children}</WorkspaceShell>;
}
