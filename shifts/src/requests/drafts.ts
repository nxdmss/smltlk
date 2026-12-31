import type { Submission } from "./model";

export type Fields = Record<string, string>;
export type Attempt = { version: number; data: Submission };
export type Draft = {
  order: Fields; stock: Fields; kamila: Fields; needs: string[];
  token: string; version: number; orderUnit: string; date?: string;
  previous?: Fields; attempt?: Attempt;
};

const changed = "st-request-draft-changed";
const memory = new Map<string, string | null>();

export function readDraft(key: string) {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null) return saved;
  } catch {}
  try { return sessionStorage.getItem(key); } catch { return null; }
}

export function parseDraft(source: string | null): Draft | undefined {
  if (!source) return;
  try {
    const draft: Draft = JSON.parse(source);
    if (!/^[\da-f-]{36}$/i.test(draft.token) || !Number.isSafeInteger(draft.version) ||
        !Array.isArray(draft.needs) || !draft.needs.every(value => typeof value === "string")) return;
    return draft;
  } catch { return; }
}

export function saveDraft(key: string, draft: Draft | null) {
  const raw = draft ? JSON.stringify(draft) : null;
  try {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
    memory.delete(key);
  } catch { memory.set(key, raw); }
  try {
    if (raw !== null && memory.has(key)) sessionStorage.setItem(key, raw);
    else sessionStorage.removeItem(key);
  } catch {}
  window.dispatchEvent(new CustomEvent(changed, { detail: key }));
}

export function migrateDraft(key: string) {
  try {
    if (localStorage.getItem(key) !== null) return;
    const draft = parseDraft(sessionStorage.getItem(key));
    if (draft) saveDraft(key, draft);
  } catch {}
}

export function watchDraft(key: string, notify: () => void) {
  function local(event: Event) {
    if ((event as CustomEvent<string>).detail === key) notify();
  }
  function other(event: StorageEvent) {
    if (event.key === key || event.key === null) notify();
  }
  window.addEventListener(changed, local);
  window.addEventListener("storage", other);
  return () => {
    window.removeEventListener(changed, local);
    window.removeEventListener("storage", other);
  };
}
