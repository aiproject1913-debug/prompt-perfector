/**
 * src/integrations/django/client.ts
 *
 * Replaces: src/integrations/supabase/client.ts
 *
 * Drop-in replacement for all Supabase calls.
 * Points to Django backend at http://127.0.0.1:8000
 */

const BASE_URL = import.meta.env.VITE_DJANGO_API_URL || "http://127.0.0.1:8000";

// ─── Token Storage ────────────────────────────────────────────────────────────

export function getToken(): string | null {
  return localStorage.getItem("auth_token");
}

export function setToken(token: string) {
  localStorage.setItem("auth_token", token);
}

export function clearToken() {
  localStorage.removeItem("auth_token");
  localStorage.removeItem("auth_user");
}

export function getUser(): { id: string; email: string } | null {
  const raw = localStorage.getItem("auth_user");
  return raw ? JSON.parse(raw) : null;
}

function setUser(user: { id: string; email: string }) {
  localStorage.setItem("auth_user", JSON.stringify(user));
}

// ─── Base fetch helper ────────────────────────────────────────────────────────

async function apiFetch(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  return fetch(`${BASE_URL}${path}`, { ...options, headers });
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export const djangoAuth = {
  async signUp(email: string, password: string, displayName?: string) {
    const res = await apiFetch("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password, display_name: displayName || email }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Signup failed");
    setToken(data.token);
    setUser(data.user);
    return data;
  },

  async signInWithPassword(email: string, password: string) {
    const res = await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Login failed");
    setToken(data.token);
    setUser(data.user);
    return data;
  },

  async signOut() {
    await apiFetch("/api/auth/logout", { method: "POST" });
    clearToken();
  },

  getSession() {
    const token = getToken();
    const user = getUser();
    if (!token || !user) return null;
    return { user, token };
  },
};

// ─── Database helper (mimics supabase.from().select() etc.) ──────────────────

/**
 * djangoDb mirrors the Supabase chainable API pattern so existing
 * page components need minimal changes.
 *
 * Usage examples (same as before but hits Django):
 *   djangoDb.from("prompt_history").select().eq("user_id", id)
 *   djangoDb.from("prompt_history").insert({...})
 *   djangoDb.from("prompt_history").delete().eq("id", id)
 */
export const djangoDb = {
  from(table: string) {
    return new QueryBuilder(table);
  },
};

class QueryBuilder {
  private _table: string;
  private _filters: Record<string, string> = {};
  private _order?: { column: string; ascending: boolean };

  constructor(table: string) {
    this._table = table;
  }

  eq(column: string, value: string) {
    this._filters[column] = value;
    return this;
  }

  order(column: string, opts?: { ascending: boolean }) {
    this._order = { column, ascending: opts?.ascending ?? true };
    return this;
  }

  select(_cols = "*") {
    return this; // chainable
  }

  async single() {
    const result = await this._doGet();
    const data = result.data?.[0] ?? null;
    return { data, error: result.error };
  }

  // Execute GET
  async then(resolve: (v: { data: any; error: any }) => void, reject?: (e: any) => void) {
    try {
      resolve(await this._doGet());
    } catch (e) {
      reject ? reject(e) : resolve({ data: null, error: e });
    }
  }

  private async _doGet() {
    const url = _tableToUrl(this._table, this._filters, this._order);
    const res = await apiFetch(url);
    if (!res.ok) return { data: null, error: await res.text() };
    const json = await res.json();
    return { data: json.data ?? json, error: null };
  }

  async insert(payload: Record<string, any>) {
    const url = _tableToUrl(this._table);
    const res = await apiFetch(url, { method: "POST", body: JSON.stringify(payload) });
    if (!res.ok) return { error: await res.text() };
    return { error: null };
  }

  async update(payload: Record<string, any>) {
    const url = _tableToUrl(this._table, this._filters);
    const res = await apiFetch(url, { method: "PATCH", body: JSON.stringify(payload) });
    if (!res.ok) return { error: await res.text() };
    return { error: null };
  }

  async delete() {
    const params = new URLSearchParams(this._filters).toString();
    const url = _tableToUrl(this._table) + (params ? `?${params}` : "");
    const res = await apiFetch(url, { method: "DELETE" });
    if (!res.ok) return { error: await res.text() };
    return { error: null };
  }
}

// ─── Table → URL mapping ──────────────────────────────────────────────────────

function _tableToUrl(
  table: string,
  filters: Record<string, string> = {},
  order?: { column: string; ascending: boolean }
): string {
  const routes: Record<string, string> = {
    prompt_history:    "/api/history",
    prompt_collections: "/api/collections",
    collection_prompts: filters.collection_id
      ? `/api/collections/${filters.collection_id}/prompts`
      : "/api/collections",
    profiles: "/api/profile",
  };

  let url = routes[table] ?? `/api/${table}`;

  // Append non-routing filters as query params
  const params: Record<string, string> = { ...filters };
  delete params.collection_id; // already in path
  const qs = new URLSearchParams(params).toString();
  if (qs) url += `?${qs}`;

  return url;
}

// ─── Prompt optimizer (replaces Supabase Edge Function) ──────────────────────

export async function djangoGenerateSuggestions(query: string) {
  const res = await apiFetch("/api/prompts/suggest", {
    method: "POST",
    body: JSON.stringify({ query }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to generate suggestions");
  return data.suggestions as Array<{ label: string; prompt: string }>;
}

export async function djangoChat(
  prompt: string,
  onDelta: (text: string) => void,
  onDone: () => void
) {
  const res = await apiFetch("/api/prompts/chat", {
    method: "POST",
    body: JSON.stringify({ prompt }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to get AI response");

  // Simulate streaming by chunking the response text
  const text: string = data.response || "";
  const words = text.split(" ");
  for (let i = 0; i < words.length; i++) {
    await new Promise((r) => setTimeout(r, 20));
    onDelta((i === 0 ? "" : " ") + words[i]);
  }
  onDone();
}
