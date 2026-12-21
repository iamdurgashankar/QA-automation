const state = globalThis as unknown as {
  qaRequests?: Map<string, number[]>;
  qaRunning?: boolean;
  qaRunId?: string;
  qaAbortController?: AbortController;
};
const requests = state.qaRequests ??= new Map<string, number[]>();

export function allowRequest(key: string) {
  const now = Date.now();
  for (const [entry, timestamps] of requests) {
    if (!timestamps.some((time) => now - time < 60000)) requests.delete(entry);
  }
  const recent = (requests.get(key) ?? []).filter((time) => now - time < 60000);
  if (recent.length >= 5) return false;
  recent.push(now);
  requests.set(key, recent);
  return true;
}

export function beginRun() {
  if (state.qaRunning) return false;
  state.qaRunning = true;
  state.qaAbortController = new AbortController();
  return true;
}
export function attachRun(runId: string) {
  state.qaRunId = runId;
  return state.qaAbortController?.signal;
}
export function activeRun() {
  return state.qaRunning ? { id: state.qaRunId ?? null } : null;
}
export function cancelRun(runId: string) {
  if (!state.qaRunning || state.qaRunId !== runId) return false;
  state.qaAbortController?.abort();
  return true;
}
export function endRun(runId?: string) {
  if (runId && state.qaRunId !== runId) return;
  state.qaRunning = false;
  state.qaRunId = undefined;
  state.qaAbortController = undefined;
}
