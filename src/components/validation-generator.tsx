"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, FileUp, Link2, Play, Square, Trash2 } from "lucide-react";
import { api, json, type Region, type Website } from "@/lib/client";
import { presetStores, presetWebsiteId } from "@/lib/store-presets";
import { generateUrl } from "@/lib/urls";
import { Empty, PageHeader } from "@/components/ui";

type Preview = { regionId: string; regionName: string; slug: string; url: string };

const defaultWebsite: Website = {
  id: presetWebsiteId,
  name: "Regional stores",
  regions: presetStores.map((store) => ({ ...store, id: store.code, websiteId: presetWebsiteId })),
};

function forSelection(website: Website): Website {
  return website.id === presetWebsiteId
    ? { ...website, regions: website.regions.map((region) => ({ ...region, id: region.code })) }
    : website;
}

export function ValidationGenerator({ advanced = false }: { advanced?: boolean }) {
  const [websites, setWebsites] = useState<Website[]>([defaultWebsite]);
  const [websiteId, setWebsiteId] = useState(presetWebsiteId);
  const [selected, setSelected] = useState<string[]>([]);
  const [slugs, setSlugs] = useState("");
  const [sectionCode, setSectionCode] = useState("");
  const [expectedText, setExpectedText] = useState("");
  const [preview, setPreview] = useState<Preview[]>([]);
  const [error, setError] = useState("");
  const [databaseWarning, setDatabaseWarning] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeGroup, setActiveGroup] = useState("EMEA");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tabId = useId();
  const router = useRouter();

  useEffect(() => {
    api<Website[]>("/api/websites").then((data) => {
      const saved = data.map(forSelection);
      setWebsites(saved.some((site) => site.id === presetWebsiteId) ? saved : [defaultWebsite, ...saved]);
      setPreview([]);
    }).catch(() => setDatabaseWarning("Database unavailable. You can preview URLs, but PostgreSQL must be configured before validation can run."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const refresh = () => api<{ run: { id: string } | null }>("/api/runs")
      .then(({ run }) => setActiveRunId(run?.id ?? null))
      .catch(() => undefined);
    void refresh();
    const timer = window.setInterval(refresh, 3000);
    return () => window.clearInterval(timer);
  }, []);

  const website = websites.find((item) => item.id === websiteId);
  const activeRegions = website?.regions.filter((region) => region.active) ?? [];
  const groups: { name: string; regions: Region[] }[] = websiteId === presetWebsiteId
    ? ["EMEA", "APAC", "NA"].map((name) => ({ name, regions: activeRegions.filter((region) => region.code.startsWith(`${name}_`)) }))
        .concat([{ name: "Other", regions: activeRegions.filter((region) => !/^(APAC|EMEA|NA)_/.test(region.code)) }])
    : [{ name: "Regions", regions: activeRegions }];
  const availableGroups = groups.filter((group) => group.regions.length);
  const currentGroup = availableGroups.find((group) => group.name === activeGroup) ?? availableGroups[0];

  const generate = useCallback(() => {
    setError("");
    try {
      const unique = [...new Set(slugs.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))];
      if (!unique.length || !selected.length) throw new Error("Add at least one relative path and select a store.");
      const regions = website?.regions.filter((item) => item.active && selected.includes(item.id)) ?? [];
      const pages = unique.flatMap((slug) => regions.map((item) => ({ regionId: item.id, regionName: item.name, slug, url: generateUrl(item, slug) })));
      if (pages.length > 100) throw new Error("A validation can contain at most 100 generated URLs. Reduce the number of paths or stores.");
      setPreview(pages);
    } catch (e) { setError((e as Error).message); }
  }, [selected, slugs, website]);

  async function upload(file: File) {
    setError(""); setBusy(true);
    try {
      const form = new FormData(); form.set("file", file);
      const result = await api<{ slugs: string[] }>("/api/import", { method: "POST", body: form });
      setSlugs((current) => [current, ...result.slugs].filter(Boolean).join("\n")); setPreview([]);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ""; }
  }

  async function run() {
    setError(""); setBusy(true);
    try {
      let pages = preview.map(({ regionId, slug, url }) => ({ regionId, slug, url }));
      if (websiteId === presetWebsiteId) {
        await api("/api/store-presets", { method: "POST" });
        const savedWebsites = await api<Website[]>("/api/websites");
        const saved = savedWebsites.find((site) => site.id === presetWebsiteId);
        if (!saved) throw new Error("Regional store configuration could not be loaded.");
        const byCode = new Map(saved.regions.map((region) => [region.code, region]));
        pages = pages.map((page) => {
          const current = website?.regions.find((region) => region.id === page.regionId);
          const stored = current && byCode.get(current.code);
          if (!current || !stored || !stored.active || stored.name !== current.name ||
              stored.baseUrl !== current.baseUrl || stored.urlPrefix !== current.urlPrefix || stored.suffix !== current.suffix) {
            throw new Error("Store settings changed. Reload the page and generate URLs again.");
          }
          return { ...page, regionId: stored.id };
        });
        setDatabaseWarning("");
      }
      const result = await api<{ id: string }>("/api/runs", json("POST", { websiteId, pages, ...(sectionCode.trim() ? { sectionCode: sectionCode.trim() } : {}), ...(expectedText.trim() ? { expectedText: expectedText.trim() } : {}) }));
      setActiveRunId(result.id);
      router.push(`/history/${result.id}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }

  async function stopActiveRun() {
    if (!activeRunId || !window.confirm("Stop the active validation? Completed pages will be kept.")) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/runs/${activeRunId}/stop`, { method: "POST" });
      setActiveRunId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not stop validation.");
    } finally { setBusy(false); }
  }

  function setGroup(regions: Region[], checked: boolean) {
    const ids = new Set(regions.map((region) => region.id));
    setSelected((current) => checked ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.has(id)));
    setPreview([]);
  }

  function navigateTabs(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "ArrowDown") next = (index + 1) % availableGroups.length;
    else if (event.key === "ArrowUp") next = (index - 1 + availableGroups.length) % availableGroups.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = availableGroups.length - 1;
    else return;
    event.preventDefault();
    const name = availableGroups[next].name;
    setActiveGroup(name);
    tabRefs.current[name]?.focus();
  }

  return <><PageHeader eyebrow="Website QA" title={advanced ? "Advanced validation" : "Start a validation"} description={advanced ? "Use a custom website or import relative paths from a file." : "Check a page across your regional stores in a few simple steps."} action={<Link className="button-secondary" href={advanced ? "/" : "/generator"}>{advanced ? "Back to dashboard" : "Advanced options"}</Link>} />
    {databaseWarning && <div role="status" className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-800">{databaseWarning}</div>}
    {error && <div role="alert" className="mb-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-700">{error}</div>}
    <div className="grid items-start gap-4 2xl:grid-cols-[minmax(410px,0.72fr)_minmax(0,1.28fr)]">
      <section className="card overflow-hidden">
        <div className="panel-heading"><span className="panel-step">01</span><div><h2 className="text-[13px] font-semibold">Setup</h2><p className="mt-0.5 text-[11px] text-slate-500">Stores, paths and content checks.</p></div></div>
        <div className="p-4">
        {advanced && <div className="mb-5"><label className="label" htmlFor="website">Website</label>
          <select className="input" id="website" value={websiteId} onChange={(e) => { setWebsiteId(e.target.value); setSelected([]); setPreview([]); }}>
            <option value="">Select a website</option>{websites.map((w) => <option value={w.id} key={w.id}>{w.name}</option>)}
          </select>
        </div>}
        <div><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">Select stores</h3><p className="mt-1 text-[11px] text-slate-500">Choose a region, then select its stores.</p></div><div className="flex items-center gap-2"><span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700">{selected.length} selected</span>{selected.length > 0 && <button type="button" className="text-[11px] font-semibold text-slate-500 underline hover:text-slate-900" onClick={() => { setSelected([]); setPreview([]); }}>Clear</button>}</div></div>
          {!activeRegions.length && <p className="text-xs text-slate-400">No active stores. Add or activate one in Websites &amp; regions.</p>}
          {currentGroup && <div className="flex min-w-0 overflow-hidden rounded border border-slate-200 bg-white">
            <div role="tablist" aria-label="Store regions" aria-orientation="vertical" className="flex w-[105px] shrink-0 flex-col gap-1 border-r border-slate-200 bg-slate-50 p-2 sm:w-36">
              {availableGroups.map((group, index) => {
                const active = group.name === currentGroup.name;
                const count = group.regions.filter((region) => selected.includes(region.id)).length;
                return <button key={group.name} ref={(node) => { tabRefs.current[group.name] = node; }} type="button" role="tab" id={`${tabId}-tab-${group.name}`} aria-controls={`${tabId}-panel-${group.name}`} aria-selected={active} tabIndex={active ? 0 : -1} onClick={() => setActiveGroup(group.name)} onKeyDown={(event) => navigateTabs(event, index)} className={`rounded px-3 py-2.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${active ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:bg-white hover:text-slate-900"}`}>
                  <span className="block text-sm font-bold">{group.name}</span><span className="mt-1 block text-xs font-medium">{count} selected</span>
                </button>;
              })}
            </div>
            {availableGroups.map((group) => <div key={group.name} role="tabpanel" id={`${tabId}-panel-${group.name}`} aria-labelledby={`${tabId}-tab-${group.name}`} hidden={group.name !== currentGroup.name} className="min-w-0 flex-1">
              <div className="border-b border-slate-100 px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold text-slate-800">{group.name} stores</h4><span className="text-xs text-slate-500">{group.regions.length} available</span></div>
                <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" className="accent-indigo-600" checked={group.regions.every((region) => selected.includes(region.id))} onChange={(e) => setGroup(group.regions, e.target.checked)} /> Select all {group.name}</label>
              </div>
              <div className="max-h-64 overflow-y-auto" aria-label={`${group.name} stores`}>{group.regions.map((region) => <label key={region.id} className="flex cursor-pointer items-start gap-3 border-b border-slate-100 px-4 py-3 last:border-0 hover:bg-blue-50/40">
                <input type="checkbox" className="mt-0.5 shrink-0 accent-indigo-600" checked={selected.includes(region.id)} onChange={(e) => setGroup([region], e.target.checked)} />
                <span className="min-w-0"><span className="block text-sm font-medium text-slate-800">{region.name}</span><span className="mt-1 block break-all text-xs leading-5 text-slate-500">{region.locale} · {region.baseUrl}</span></span>
              </label>)}</div>
            </div>)}
          </div>}
        </div>
        <div className="mt-6 border-t border-slate-100 pt-6"><label className="label" htmlFor="slugs">Relative paths <span className="font-normal text-slate-400">· one per line</span></label>
          <textarea className="input min-h-28 resize-y font-mono" id="slugs" placeholder={"/about\n/products\n/"} value={slugs} onChange={(e) => { setSlugs(e.target.value); setPreview([]); }} />
          <p className="mt-2 text-xs leading-5 text-slate-500">Enter a path such as <code>/products</code>, or <code>/</code> for the homepage. Store locale prefixes are added automatically.</p>
        </div>
        {advanced && <><input ref={fileInput} type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => { if (e.target.files?.[0]) void upload(e.target.files[0]); }} />
        <button type="button" className="button-secondary mt-3 w-full" disabled={busy} onClick={() => fileInput.current?.click()}><FileUp size={16} /> Import paths from CSV or XLSX</button>
        <p className="mt-2 text-xs leading-5 text-slate-500">First column only; maximum file size 2 MB.</p></>}
        <div className="mt-6"><div className="flex items-center justify-between gap-3"><label className="label mb-0" htmlFor="section-code">Section check <span className="font-normal text-slate-400">· optional</span></label><span className="rounded bg-slate-100 px-2 py-1 font-mono text-[10px] text-slate-500">CSS or HTML</span></div>
          <textarea className="input mt-2 min-h-32 resize-y font-mono text-xs" id="section-code" placeholder={'[data-component="hero"]\n\nor paste HTML:\n<section class="hero">...</section>'} maxLength={20000} value={sectionCode} onChange={(e) => setSectionCode(e.target.value)} />
          <p className="mt-2 text-xs leading-5 text-slate-500">Paste a CSS selector for the block, or the block&apos;s HTML. Chromium will verify that it exists and is visible on every generated page.</p>
        </div>
        <div className="mt-5"><label className="label" htmlFor="expected-text">Expected text <span className="font-normal text-slate-400">· optional</span></label>
          <textarea className="input min-h-20 resize-y text-xs" id="expected-text" maxLength={2000} placeholder="Text that must appear inside the selected block" value={expectedText} onChange={(e) => setExpectedText(e.target.value)} />
        </div>
        <button className="button mt-6 w-full" disabled={busy || loading} onClick={generate}>{loading ? "Loading stores..." : "Generate URLs"} <ArrowRight size={16} /></button>
        </div>
      </section>
      <section className="card h-fit overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3"><div className="flex items-center gap-2.5"><span className="panel-step">02</span><div><h2 className="text-[13px] font-semibold">Generated URLs <span className="ml-1 text-slate-400">({preview.length})</span></h2><p className="mt-0.5 text-[11px] text-slate-500">Review generated regional page variants.</p></div></div><div className="flex items-center gap-2">{activeRunId && <button type="button" className="button-secondary border-rose-200 text-rose-700 hover:bg-rose-50" disabled={busy} onClick={stopActiveRun}><Square size={12} fill="currentColor" /> Stop</button>}<button className="button" disabled={!preview.length || busy || Boolean(activeRunId)} onClick={run}><Play size={13} /> {busy ? "Working..." : activeRunId ? "Running" : "Run validation"}</button></div></div>
        {busy && <div className="border-y border-indigo-100 bg-indigo-50 px-5 py-3 text-xs text-indigo-700">Working... please wait.</div>}
        {preview.length ? <div className="builder-canvas max-h-[720px] overflow-auto p-4"><div className="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm"><table className="w-full"><thead className="bg-slate-50"><tr>{["Store", "Path", "Generated URL", ""].map((s, i) => <th className="table-head" key={i}>{s}</th>)}</tr></thead><tbody>{preview.map((item, i) => <tr key={`${item.regionId}-${item.slug}-${i}`}><td className="table-cell font-semibold">{item.regionName}</td><td className="table-cell text-slate-500">{item.slug}</td><td className="table-cell min-w-[300px]"><input className="input font-mono text-xs" aria-label={`URL for ${item.slug} in ${item.regionName}`} value={item.url} onChange={(e) => setPreview(preview.map((page, index) => index === i ? { ...page, url: e.target.value } : page))} /></td><td className="table-cell"><button aria-label={`Remove ${item.slug} for ${item.regionName}`} onClick={() => setPreview(preview.filter((_, index) => index !== i))} className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button></td></tr>)}</tbody></table></div></div> : <div className="builder-canvas min-h-[520px] px-6 py-16"><div className="mx-auto max-w-md overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"><div className="flex h-10 items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-4"><span className="h-2.5 w-2.5 rounded-full bg-slate-300" /><span className="h-2.5 w-2.5 rounded-full bg-slate-300" /><span className="h-2.5 w-2.5 rounded-full bg-slate-300" /><div className="ml-3 h-5 flex-1 rounded border border-slate-200 bg-white" /></div><div className="px-8 py-16 text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500"><Link2 size={20} /></div><h3 className="mt-5 text-sm font-bold text-slate-800">Build your validation set</h3><p className="mt-2 text-xs leading-5 text-slate-500">Select stores and add relative paths. Generated regional URLs will appear on this canvas.</p></div></div></div>}
      </section>
    </div>
  </>;
}
