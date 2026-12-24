import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import Dashboard from "./dashboard";

export default async function Home() {
  const user = await currentUser(true);
  if (!user) redirect("/login");
  return <Dashboard username={user.app_metadata.sitecompass_username as string} />;
}
