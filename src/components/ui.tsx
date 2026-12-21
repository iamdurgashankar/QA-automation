import { cn } from "@/lib/utils";

export function Status({ value }: { value: string }) {
  return <span className={cn("badge", value === "PASSED" || value === "COMPLETED" || value === "Active" ? "bg-emerald-50 text-emerald-700" : value === "FAILED" ? "bg-rose-50 text-rose-700" : value === "CANCELED" || value === "SKIPPED" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700")}><span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current" />{value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()}</span>;
}
export function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><p className="mb-1 text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">{eyebrow}</p><h1 className="text-xl font-semibold tracking-[-.02em] text-ink">{title}</h1><p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">{description}</p></div>{action}</div>;
}
export function Empty({ text }: { text: string }) { return <div className="px-5 py-10 text-center text-sm text-slate-400">{text}</div>; }
