"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, FolderKanban, LayoutDashboard, ScanLine, ChartNoAxesCombined } from "lucide-react";

const navigation = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { title: "Projects", href: "/dashboard/projects", icon: FolderKanban },
  { title: "Site Audit", href: "/dashboard/site-audit", icon: ScanLine },
  { title: "Position Tracking", href: "/dashboard/position-tracking", icon: ChartNoAxesCombined },
];

export default function WorkspaceShell({ username, children }: { username: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const current = navigation.find((entry) => entry.href === pathname);
  return <div className="shell">
    <aside className="sidebar workspace-sidebar">
      <Link className="brand" href="/" aria-label="Sitecompass home"><span className="brand-mark"><Compass size={23} aria-hidden="true" /></span><span>Sitecompass<span className="brand-dot">.</span></span></Link>
      <nav className="workspace-nav" aria-label="Workspace">
        {navigation.map(({ title, href, icon: Icon }) => <Link key={href} href={href} title={title} aria-label={title} aria-current={current?.href === href ? "page" : undefined} className={`nav-link ${current?.href === href ? "nav-active" : ""}`}>
          <Icon size={18} aria-hidden="true" /><span>{title}</span>
        </Link>)}
      </nav>
    </aside>
    <main className="main">
      <header className="topbar workspace-topbar">
        <div className="breadcrumb"><Compass size={17} aria-hidden="true" /><strong>{current?.title ?? "Workspace"}</strong></div>
        <form action="/auth/signout" method="post" className="account-actions">
          <span className="account-name" title={username}>{username}</span><button className="button secondary">Sign out</button>
        </form>
      </header>
      {children}
    </main>
  </div>;
}
