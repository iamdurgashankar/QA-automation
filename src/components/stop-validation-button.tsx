"use client";

import { useState } from "react";
import { Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

export function StopValidationButton({ runId, compact = false }: { runId: string; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function stop() {
    if (!window.confirm("Stop this validation? Completed pages will be kept and remaining pages will be skipped.")) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/runs/${runId}/stop`, { method: "POST" });
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not stop validation.");
      setBusy(false);
    }
  }

  return <span className="inline-flex flex-col items-end gap-1">
    <button type="button" className={compact ? "button-secondary text-rose-700" : "button-secondary border-rose-200 text-rose-700 hover:bg-rose-50"} disabled={busy} onClick={stop}>
      <Square size={13} fill="currentColor" /> {busy ? "Stopping..." : "Stop validation"}
    </button>
    {error && <span className="max-w-xs text-right text-xs text-rose-700" role="alert">{error}</span>}
  </span>;
}
