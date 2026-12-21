"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileBarChart, Globe2, History, LayoutDashboard, ScanSearch, Images, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

const main = [
  { href: "/", label: "Validation", icon: LayoutDashboard },
  { href: "/websites", label: "Websites", icon: Globe2 },
  { href: "/history", label: "Results", icon: History },
];
const later = [{ label: "Visual comparison", icon: Images }, { label: "Content validation", icon: FileText }, { label: "Reports", icon: FileBarChart }];

export function Sidebar() {
  const path = usePathname();
  return <aside className="sidebar">
    <Link href="/" className="sidebar-brand"><span className="grid h-7 w-7 place-items-center rounded bg-slate-800 text-white"><ScanSearch size={15} /></span><span className="text-sm font-semibold tracking-tight">Website QA</span></Link>
    <div className="p-3"><div className="sidebar-section-title">Workspace</div><nav className="space-y-0.5">{main.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={cn("sidebar-link", path === href && "sidebar-link-active")}><Icon size={15} /> <span className="truncate">{label}</span></Link>)}</nav>
    <details className="mt-6 border-t border-slate-200 pt-4"><summary className="sidebar-summary">Planned modules</summary><div className="mt-1 space-y-0.5">{later.map(({ label, icon: Icon }) => <div key={label} title="Not yet available" className="sidebar-link opacity-40"><Icon size={15} />{label}</div>)}</div></details>
    </div>
  </aside>;
}
