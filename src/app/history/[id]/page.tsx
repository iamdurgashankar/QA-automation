import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { Empty, PageHeader, Status } from "@/components/ui";
import { RunRefresh } from "@/components/run-refresh";
import { StopValidationButton } from "@/components/stop-validation-button";

export const dynamic = "force-dynamic";
export default async function RunDetail({ params }: { params: Promise<{ id: string }> }) {
  const run = await db.testRun.findUnique({ where: { id: (await params).id }, include: { website: true, pages: { include: { issues: true, screenshots: { select: { id: true, kind: true } } }, orderBy: { createdAt: "asc" } } } });
  if (!run) notFound();
  const passed = run.pages.filter((page) => page.status === "PASSED").length;
  const failed = run.pages.filter((page) => page.status === "FAILED").length;
  const completed = passed + failed;
  const loaded = run.pages.filter((page) => page.finalUrl !== null).length;
  return <>
    <RunRefresh active={run.status === "RUNNING"} />
    <PageHeader eyebrow="Validation results" title={run.website.name} description={`Started ${run.createdAt.toLocaleString()}`} action={<div className="flex flex-wrap items-center gap-2">{run.status === "RUNNING" && <StopValidationButton runId={run.id} />}<Link className="button-secondary" href="/history">Back to history</Link></div>} />
    <section className="card mb-6 p-5" aria-label="Run progress">
      <div className="flex flex-wrap items-center gap-3"><Status value={run.status} /><span className="text-sm font-semibold">{completed} of {run.pages.length} pages checked</span></div>
      <progress className="mt-4 h-3 w-full accent-indigo-600" value={completed} max={Math.max(run.pages.length, 1)} aria-label="Pages checked" />
      <p className="mt-2 text-sm text-slate-600">{loaded} page{loaded === 1 ? "" : "s"} loaded successfully · {passed} passed QA · {failed} failed QA
        {run.status === "RUNNING" && " · Results update automatically. You may leave this page."}
        {run.status === "FAILED" && " · The run stopped before completing. Check server logs."}
        {run.status === "CANCELED" && " · Stopped by the user. Pending pages were skipped."}
      </p>
    </section>
    <section className="mb-5">
      <h2 className="text-lg font-bold">Page results</h2>
      <p className="mt-1 text-sm text-slate-500">Open a page to see its checks, issues and screenshot.</p>
    </section>
    {!run.pages.length && <div className="card"><Empty text="No pages in this run." /></div>}
    <div className="space-y-4">{run.pages.map((page) => {
      const sections = page.issues.filter((issue) => issue.type === "PAGE_SECTION");
      const mainContent = page.issues.find((issue) => issue.type === "MAIN_CONTENT");
      const sectionChecks = page.issues.filter((issue) => issue.type === "CODE_SECTION");
      const issues = page.issues.filter((issue) => issue.type !== "PAGE_SECTION" && issue.type !== "CODE_SECTION" && issue.type !== "MAIN_CONTENT");
      const errors = issues.filter((issue) => issue.severity === "error").length;
      const warnings = issues.filter((issue) => issue.severity === "warning").length;
      const finished = page.status === "PASSED" || page.status === "FAILED";
      const fullScreenshot = page.screenshots.find((item) => item.kind === "FULL_PAGE");
      const sectionScreenshot = page.screenshots.find((item) => item.kind === "SECTION");
      return <details key={page.id} className="card overflow-hidden">
        <summary className="cursor-pointer p-5">
          <span className="font-bold">{page.regionName}</span> <span className="text-slate-500">· {page.slug}</span>
          <span className="ml-3"><Status value={page.status} /></span>
          <span className="ml-3 text-sm text-slate-500">{finished ? `${page.finalUrl ? "Page loaded" : "Page did not load"} · ${errors} error(s) · ${warnings} warning(s)` : "Waiting for results"}</span>
        </summary>
        <div className="space-y-5 border-t border-slate-100 p-5">
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {[["Requested URL", page.requestedUrl], ["Final URL", page.finalUrl ?? "Unavailable"], ["HTTP status", page.httpStatus?.toString() ?? "Unavailable"], ["Redirects", page.redirectStatus ?? "Unavailable"], ["Page title", page.title ?? "Unavailable"], ["H1", page.h1 ?? "Unavailable"], ["Load time", page.loadTimeMs === null ? "Unavailable" : `${page.loadTimeMs} ms`]].map(([label, value]) => <div key={label}><dt className="font-semibold text-slate-500">{label}</dt><dd className="mt-1 break-all">{value}</dd></div>)}
          </dl>
          <div><h3 className="font-bold">Page sections</h3>
            <p className="mt-1 text-xs text-slate-500">Visible HTML landmarks only. Not detected does not necessarily mean the section is missing or incorrect.</p>
            {mainContent && <div className={`mb-3 rounded-lg p-3 text-sm ${mainContent.severity === "info" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}><span className="font-bold">{mainContent.severity === "info" ? "Pass · Main content detected" : "Review · Main content not detected"}</span><p className="mt-1">{mainContent.message}</p></div>}
            {sections.length ? <ul className="mt-2 flex flex-wrap gap-2">{sections.map((section) => <li key={section.id} className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700">{section.message}</li>)}</ul> : <p className="mt-2 text-sm text-slate-500">Section checks are unavailable for this page.</p>}
          </div>
          {sectionChecks.length > 0 && <div><h3 className="font-bold">Requested section check</h3><ul className="mt-2 space-y-3">{sectionChecks.map((check) => <li key={check.id} className={`rounded-lg p-3 text-sm ${check.severity === "error" ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}><span className="font-bold">{check.severity === "error" ? "Missing" : "Found"}</span><p className="mt-1">{check.message}</p></li>)}</ul>{page.sectionContent && <div className="mt-3"><h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Detected section content</h4><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-700">{page.sectionContent}</pre></div>}{sectionScreenshot && <a href={`/api/screenshots/${sectionScreenshot.id}`} target="_blank" rel="noreferrer" className="mt-3 block"><img src={`/api/screenshots/${sectionScreenshot.id}`} alt={`Matched section on ${page.regionName} ${page.slug}`} className="max-h-72 max-w-full rounded-lg border border-slate-200 object-contain object-left" /></a>}</div>}
          <div><h3 className="font-bold">Issues and warnings</h3>
            {page.finalUrl && <p className="mt-1 text-sm text-emerald-700">The main page loaded successfully. The items below are QA findings, not navigation failures.</p>}
            {issues.some((issue) => issue.type === "ACCESS_DENIED") && <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">This 403 came from the destination website&apos;s security system. The requested section was not evaluated. Try an allowlisted/test network or a user session approved for this site.</p>}
            {issues.length ? <ul className="mt-2 space-y-3">{issues.map((issue) => <li key={issue.id} className="rounded-lg bg-slate-50 p-3 text-sm"><span className={issue.severity === "warning" ? "font-bold text-amber-700" : "font-bold text-rose-700"}>{issue.severity === "warning" ? "Warning" : "Error"} · {issue.type}</span><p className="mt-1 text-slate-700">{issue.message}</p>{issue.url && <p className="mt-1 break-all text-xs text-slate-500">{issue.url}</p>}</li>)}</ul> : <p className="mt-2 text-sm text-slate-500">{finished ? "No issues reported." : run.status === "FAILED" ? "This page was not completed." : "Validation has not completed."}</p>}
          </div>
          {fullScreenshot && <div><h3 className="mb-2 font-bold">Full-page screenshot</h3><a href={`/api/screenshots/${fullScreenshot.id}`} target="_blank" rel="noreferrer" className="text-sm font-semibold text-accent">Open full screenshot</a><img src={`/api/screenshots/${fullScreenshot.id}`} alt={`Full screenshot of ${page.regionName} ${page.slug}`} className="mt-2 max-h-80 w-full rounded-lg border border-slate-200 object-contain object-left" /></div>}
        </div>
      </details>;
    })}</div>
    {run.pages.length > 0 && <details className="card mt-6 overflow-hidden"><summary className="cursor-pointer p-5 font-bold">Compare all pages</summary><div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr>{["Store / path", "HTTP / redirects", "Title / H1", "Load time", "Broken links / images", "Result"].map((item) => <th className="table-head" key={item}>{item}</th>)}</tr></thead><tbody>{run.pages.map((page) => <tr key={page.id}><td className="table-cell">{page.regionName}<div className="text-xs text-slate-500">{page.slug}</div></td><td className="table-cell">{page.httpStatus ?? "—"}<div className="text-xs text-slate-500">{page.redirectStatus ?? "Unknown"}</div></td><td className="table-cell">{page.title ?? "—"}<div className="text-xs text-slate-500">{page.h1 ?? "—"}</div></td><td className="table-cell">{page.loadTimeMs === null ? "—" : `${page.loadTimeMs} ms`}</td><td className="table-cell">{page.status === "PASSED" || page.status === "FAILED" ? `${page.issues.filter((i) => i.type === "BROKEN_LINK").length} / ${page.issues.filter((i) => i.type === "BROKEN_IMAGE").length}` : "—"}</td><td className="table-cell"><Status value={page.status} /></td></tr>)}</tbody></table></div></details>}
  </>;
}
