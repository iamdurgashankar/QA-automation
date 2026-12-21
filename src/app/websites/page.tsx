"use client";

import { useCallback, useEffect, useState } from "react";
import { Globe2, Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { api, json, type Region, type Website } from "@/lib/client";
import { Empty, PageHeader, Status } from "@/components/ui";

type RegionForm = Omit<Region, "id">;
const blankRegion = (websiteId: string): RegionForm => ({ websiteId, name: "", code: "", baseUrl: "", urlPrefix: "", locale: "en", suffix: null, active: true });

export default function WebsitesPage() {
  const [websites, setWebsites] = useState<Website[]>([]);
  const [selected, setSelected] = useState("");
  const [websiteName, setWebsiteName] = useState("");
  const [editingWebsite, setEditingWebsite] = useState<string | null>(null);
  const [region, setRegion] = useState<RegionForm | null>(null);
  const [editingRegion, setEditingRegion] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const data = await api<Website[]>("/api/websites"); setWebsites(data); setSelected((current) => data.some((w) => w.id === current) ? current : data[0]?.id ?? ""); }, []);
  useEffect(() => { load().catch((e: Error) => setError(e.message)); }, [load]);
  const website = websites.find((item) => item.id === selected);
  async function saveWebsite(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { await api(editingWebsite ? `/api/websites/${editingWebsite}` : "/api/websites", json(editingWebsite ? "PUT" : "POST", { name: websiteName })); setWebsiteName(""); setEditingWebsite(null); await load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function saveRegion(event: React.FormEvent) {
    event.preventDefault(); if (!region) return; setBusy(true); setError("");
    try { await api(editingRegion ? `/api/regions/${editingRegion}` : "/api/regions", json(editingRegion ? "PUT" : "POST", { ...region, suffix: region.suffix || null })); setRegion(null); setEditingRegion(null); await load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function remove(url: string, message: string) {
    if (!window.confirm(message)) return;
    setError(""); try { await api(url, { method: "DELETE" }); await load(); } catch (e) { setError((e as Error).message); }
  }
  return <><PageHeader eyebrow="Settings" title="Websites & regions" description="Change store URLs or add a custom website. The predefined stores are saved when you start your first validation." action={<Link className="button-secondary" href="/">Back to validation</Link>} />
    {error && <div role="alert" className="mb-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]"><section className="card h-fit p-5"><div className="flex items-center justify-between"><div><h2 className="font-bold">Websites</h2><p className="mt-1 text-xs text-slate-400">{websites.length} configured</p></div><Globe2 size={18} className="text-slate-400" /></div>
      <form className="mt-5 flex gap-2" onSubmit={saveWebsite}><input className="input min-w-0" aria-label="Website name" placeholder="Website name" value={websiteName} onChange={(e) => setWebsiteName(e.target.value)} required maxLength={100} /><button className="button shrink-0" disabled={busy} aria-label={editingWebsite ? "Save website" : "Add website"}>{editingWebsite ? "Save" : "Add"}</button>{editingWebsite && <button className="button-secondary" type="button" onClick={() => { setEditingWebsite(null); setWebsiteName(""); }} aria-label="Cancel edit"><X size={15} /></button>}</form>
      <div className="mt-5 space-y-1">{websites.map((item) => <div key={item.id} className={`flex items-center rounded-lg ${selected === item.id ? "bg-indigo-50" : "hover:bg-slate-50"}`}><button className="min-w-0 flex-1 px-3 py-3 text-left" onClick={() => setSelected(item.id)}><span className="block truncate text-sm font-semibold">{item.name}</span><span className="mt-1 block text-xs text-slate-400">{item.regions.length} regions</span></button><button aria-label={`Edit ${item.name}`} className="p-2 text-slate-400 hover:text-accent" onClick={() => { setEditingWebsite(item.id); setWebsiteName(item.name); }}><Pencil size={14} /></button><button aria-label={`Delete ${item.name}`} className="p-2 text-slate-400 hover:text-rose-600" onClick={() => remove(`/api/websites/${item.id}`, `Delete ${item.name} and its regions? Websites with history cannot be deleted.`)}><Trash2 size={14} /></button></div>)}</div>
      {!websites.length && <Empty text="Add your first website above." />}</section>
      <section className="card overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 p-5"><div><h2 className="font-bold">{website ? `${website.name} regions` : "Regions"}</h2><p className="mt-1 text-xs text-slate-400">Configure a base URL and locale for each region.</p></div><button className="button" disabled={!website} onClick={() => { setEditingRegion(null); setRegion(blankRegion(selected)); }}><Plus size={16} /> Add region</button></div>
      {website?.regions.length ? <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50/70"><tr>{["Region", "Base URL / prefix", "Locale", "Status", ""].map((s, i) => <th key={i} className="table-head">{s}</th>)}</tr></thead><tbody>{website.regions.map((r) => <tr key={r.id}><td className="table-cell"><div className="font-semibold">{r.name}</div><div className="mt-1 text-xs text-slate-400">{r.code}</div></td><td className="table-cell"><div className="max-w-[260px] truncate text-slate-600">{r.baseUrl}</div><div className="mt-1 text-xs text-slate-400">{r.urlPrefix || "/"} {r.suffix ? ` · ${r.suffix}` : ""}</div></td><td className="table-cell text-slate-500">{r.locale}</td><td className="table-cell"><Status value={r.active ? "Active" : "Inactive"} /></td><td className="table-cell whitespace-nowrap"><button aria-label={`Edit ${r.name}`} className="p-2 text-slate-400 hover:text-accent" onClick={() => { setEditingRegion(r.id); setRegion({ websiteId: r.websiteId, name: r.name, code: r.code, baseUrl: r.baseUrl, urlPrefix: r.urlPrefix, locale: r.locale, suffix: r.suffix, active: r.active }); }}><Pencil size={15} /></button><button aria-label={`Delete ${r.name}`} className="p-2 text-slate-400 hover:text-rose-600" onClick={() => remove(`/api/regions/${r.id}`, `Delete ${r.name}? Saved history will be retained.`)}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div> : <Empty text={website ? "No regions yet. Add one to start generating URLs." : "Select or add a website to configure regions."} />}</section></div>
    {region && <div className="fixed inset-0 z-10 flex items-center justify-center bg-slate-900/40 p-4"><form onSubmit={saveRegion} className="card max-h-[90vh] w-full max-w-xl overflow-auto p-6"><div className="mb-5 flex justify-between"><div><h2 className="text-lg font-bold">{editingRegion ? "Edit region" : "Add region"}</h2><p className="mt-1 text-xs text-slate-400">Set up the regional URL structure.</p></div><button type="button" onClick={() => setRegion(null)} aria-label="Close"><X size={18} /></button></div><div className="grid gap-4 sm:grid-cols-2">{([["name", "Region name", "e.g. EMEA"], ["code", "Region code", "e.g. emea"], ["baseUrl", "Base URL", "https://example.com"], ["urlPrefix", "URL prefix", "e.g. /en-gb"], ["locale", "Locale", "e.g. en-GB"], ["suffix", "Optional suffix", "e.g. .html"]] as const).map(([field, label, placeholder]) => <label key={field}><span className="label">{label}</span><input className="input" required={["name", "code", "baseUrl", "locale"].includes(field)} placeholder={placeholder} value={region[field] ?? ""} onChange={(e) => setRegion({ ...region, [field]: e.target.value })} /></label>)}</div><label className="mt-5 flex items-center gap-2 text-sm"><input type="checkbox" checked={region.active} onChange={(e) => setRegion({ ...region, active: e.target.checked })} /> Active region</label><div className="mt-6 flex justify-end gap-3"><button className="button-secondary" type="button" onClick={() => setRegion(null)}>Cancel</button><button className="button" disabled={busy}>Save region</button></div></form></div>}
  </>;
}
