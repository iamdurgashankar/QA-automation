import Link from "next/link";
import { ArrowRight, CheckCircle2, CircleAlert, FileCheck2, Globe2, ImageOff, Link2, Plus, TrendingUp } from "lucide-react";
import { db } from "@/lib/db";
import { Empty, PageHeader, Status } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  let data;
  try {
    const [websites, pages, passed, failed, links, images, recent, trend] = await Promise.all([
      db.website.count(), db.testPage.count({ where: { status: { in: ["PASSED", "FAILED"] } } }), db.testPage.count({ where: { status: "PASSED" } }),
      db.testPage.count({ where: { status: "FAILED" } }), db.testIssue.count({ where: { type: "BROKEN_LINK" } }),
      db.testIssue.count({ where: { type: "BROKEN_IMAGE" } }),
      db.testRun.findMany({ take: 6, orderBy: { createdAt: "desc" }, include: { website: true, pages: { select: { status: true } } } }),
      db.testPage.findMany({ where: { createdAt: { gte: new Date(Date.now() - 6 * 86400000) } }, select: { createdAt: true, status: true } }),
    ]);
    data = { websites, pages, passed, failed, links, images, recent, trend };
  } catch (error) {
    console.error("Dashboard database error:", error);
    return <><PageHeader eyebrow="Overview" title="Dashboard" description="Your website quality, all in one place." /><div className="card border-amber-200 p-6 text-amber-800"><strong>Database unavailable.</strong><p className="mt-2">Configure DATABASE_URL, start PostgreSQL, and apply the Prisma migrations. See the setup instructions in the README.</p></div></>;
  }
  const stats = [
    { label: "Total websites", value: data.websites, icon: Globe2, tone: "bg-blue-50 text-blue-600", sub: "Configured websites" },
    { label: "Pages tested", value: data.pages, icon: FileCheck2, tone: "bg-violet-50 text-violet-600", sub: "Across all validations" },
    { label: "Passed pages", value: data.passed, icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600", sub: "No errors found" },
    { label: "Failed pages", value: data.failed, icon: CircleAlert, tone: "bg-rose-50 text-rose-600", sub: "Need your attention" },
    { label: "Broken links", value: data.links, icon: Link2, tone: "bg-amber-50 text-amber-600", sub: "Issues detected" },
    { label: "Broken images", value: data.images, icon: ImageOff, tone: "bg-pink-50 text-pink-600", sub: "Issues detected" },
  ];
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - (6 - index));
    const next = new Date(date); next.setDate(next.getDate() + 1);
    return { label: date.toLocaleDateString("en-US", { weekday: "short" }), passed: data.trend.filter((p) => p.createdAt >= date && p.createdAt < next && p.status === "PASSED").length, failed: data.trend.filter((p) => p.createdAt >= date && p.createdAt < next && p.status === "FAILED").length };
  });
  const max = Math.max(1, ...days.map((day) => day.passed + day.failed));
  return <>
    <PageHeader eyebrow="Overview" title="Statistics" description="See results from your saved validations." action={<Link className="button" href="/"><Plus size={16} /> New validation</Link>} />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">{stats.map(({ label, value, icon: Icon, tone, sub }) => <div className="card p-5" key={label}><div className="flex items-start justify-between"><span className="text-xs font-semibold text-slate-500">{label}</span><span className={`rounded-lg p-2 ${tone}`}><Icon size={17} /></span></div><div className="mt-3 text-[27px] font-bold tracking-tight">{value.toLocaleString()}</div><div className="mt-1 text-xs text-slate-400">{sub}</div></div>)}</div>
    <div className="mt-6 grid gap-6 xl:grid-cols-3"><section className="card xl:col-span-2"><div className="flex items-center justify-between border-b border-slate-100 p-5"><div><h2 className="font-bold">Validation trends</h2><p className="mt-1 text-xs text-slate-400">Page results over the last 7 days</p></div><span className="rounded-lg bg-slate-50 p-2 text-slate-400"><TrendingUp size={17} /></span></div><div className="p-6"><div className="mb-4 flex gap-4 text-xs text-slate-500"><span><i className="mr-2 inline-block h-2 w-2 rounded-full bg-indigo-500" />Passed</span><span><i className="mr-2 inline-block h-2 w-2 rounded-full bg-rose-400" />Failed</span></div><div className="flex h-44 items-end justify-around border-b border-slate-100">{days.map((day, i) => <div key={i} className="flex h-full flex-col items-center justify-end gap-2" title={`${day.passed} passed, ${day.failed} failed`}><div className="flex h-[145px] items-end gap-1"><div className="w-5 rounded-t bg-indigo-500" style={{ height: `${day.passed / max * 100}%` }} /><div className="w-5 rounded-t bg-rose-400" style={{ height: `${day.failed / max * 100}%` }} /></div><span className="pb-2 text-[11px] text-slate-400">{day.label}</span></div>)}</div></div></section>
    <section className="card p-5"><h2 className="font-bold">Quick start</h2><p className="mt-1 text-xs text-slate-400">From setup to results in a few steps</p><div className="mt-6 space-y-5">{[{ n: "01", title: "Choose stores", text: "Select EMEA, APAC or NA stores.", link: "/" }, { n: "02", title: "Generate URLs", text: "Enter relative paths and review URLs.", link: "/" }, { n: "03", title: "See results", text: "Review browser checks and screenshots.", link: "/history" }].map((step) => <Link href={step.link} key={step.n} className="flex gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-indigo-50 text-xs font-bold text-accent">{step.n}</span><span><span className="block text-sm font-semibold">{step.title}</span><span className="mt-1 block text-xs leading-5 text-slate-400">{step.text}</span></span><ArrowRight className="ml-auto mt-2 text-slate-300" size={15} /></Link>)}</div></section></div>
    <section className="card mt-6 overflow-hidden"><div className="flex items-center justify-between p-5"><div><h2 className="font-bold">Recent validations</h2><p className="mt-1 text-xs text-slate-400">Your latest testing activity</p></div><Link href="/history" className="flex items-center gap-1 text-xs font-semibold text-accent">View all <ArrowRight size={14} /></Link></div>{data.recent.length ? <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50/70"><tr>{["Website", "Date", "Pages", "Passed", "Failed", "Run status"].map((item) => <th className="table-head" key={item}>{item}</th>)}</tr></thead><tbody>{data.recent.map((run) => <tr key={run.id}><td className="table-cell font-semibold"><Link href={`/history/${run.id}`}>{run.website.name}</Link></td><td className="table-cell text-slate-500">{run.createdAt.toLocaleString()}</td><td className="table-cell">{run.pages.length}</td><td className="table-cell text-emerald-600">{run.pages.filter((p) => p.status === "PASSED").length}</td><td className="table-cell text-rose-600">{run.pages.filter((p) => p.status === "FAILED").length}</td><td className="table-cell"><Status value={run.status} /></td></tr>)}</tbody></table></div> : <Empty text="No validations yet. Configure a website to get started." />}</section>
  </>;
}
