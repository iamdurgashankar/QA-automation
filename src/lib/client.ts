export type Region = { id: string; websiteId: string; name: string; code: string; baseUrl: string; urlPrefix: string; locale: string; suffix: string | null; active: boolean };
export type Website = { id: string; name: string; regions: Region[] };

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: "Unexpected server response." }));
    throw new Error(body.error ?? "Request failed.");
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
export function json(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}
