import type { Metadata } from "next";
import { Sidebar } from "@/components/sidebar";
import "./globals.css";

export const metadata: Metadata = { title: "Website QA | Multi-Region Validation", description: "Website quality assurance across regions" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><body suppressHydrationWarning><div className="min-h-screen md:flex"><Sidebar /><div className="min-w-0 flex-1"><header className="app-toolbar"><div className="flex min-w-0 items-center gap-2.5"><span className="text-[13px] font-semibold text-slate-800">Regional website validation</span><span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500">Local</span></div><div className="flex items-center gap-3"><span className="hidden items-center gap-1.5 text-[11px] text-slate-500 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Ready</span><div className="grid h-7 w-7 place-items-center rounded-full border border-slate-200 bg-white text-[10px] font-semibold text-slate-600">QA</div></div></header><main className="workspace">{children}</main></div></div></body></html>;
}
