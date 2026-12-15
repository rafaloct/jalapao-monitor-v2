/**
 * Lado do aparelho das contribuições (só navegador): id aleatório do
 * aparelho, Turnstile, redução da foto, data de captura e fila offline
 * (IndexedDB) para o Jalapão sem sinal.
 */
import { MAX_SIDE_PX, exifCaptureDate } from './rules';

const DEVICE_KEY = 'jm-device-id';
const DB_NAME = 'jm-contribuicoes';
const STORE = 'fila';
export const OUTBOX_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
export const OUTBOX_EVENT = 'jm-contrib-outbox';

export function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

// ── Turnstile ──────────────────────────────────────────────────────────────
interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  execute: (id: string) => void;
  reset: (id: string) => void;
  remove: (id: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loader: Promise<TurnstileApi> | null = null;

export function loadTurnstile(): Promise<TurnstileApi> {
  if (typeof window === 'undefined') return Promise.reject(new Error('sem navegador'));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loader) {
    loader = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
      s.onerror = () => {
        loader = null;
        reject(new Error('turnstile'));
      };
      document.head.appendChild(s);
    });
  }
  return loader;
}

/** Token novo do Turnstile (o widget é removido depois). */
export async function turnstileToken(siteKey: string, container: HTMLElement, lang: string): Promise<string> {
  const ts = await loadTurnstile();
  return new Promise((resolve, reject) => {
    const id = ts.render(container, {
      sitekey: siteKey,
      language: lang === 'pt' ? 'pt-br' : lang,
      appearance: 'interaction-only',
      callback: (token: string) => {
        resolve(token);
        setTimeout(() => ts.remove(id), 0);
      },
      'error-callback': () => {
        reject(new Error('turnstile'));
        setTimeout(() => ts.remove(id), 0);
      },
    });
  });
}

// ── Foto ───────────────────────────────────────────────────────────────────
/** Data de captura: EXIF do arquivo original ou data do arquivo. */
export async function readCaptureDate(file: File): Promise<string | null> {
  try {
    const head = new Uint8Array(await file.slice(0, 128 * 1024).arrayBuffer());
    const exif = exifCaptureDate(head);
    if (exif) return exif.toISOString();
  } catch {
    /* sem EXIF */
  }
  return file.lastModified ? new Date(file.lastModified).toISOString() : null;
}

/** Reduz para ≤ 1600 px em JPEG (3G no Jalapão). Falhou: devolve o original. */
export async function reduceImage(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    const scale = Math.min(1, MAX_SIDE_PX / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')?.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

// ── Envio ──────────────────────────────────────────────────────────────────
export interface PhotoMeta {
  place: string;
  caption: string;
  capturedAt: string | null;
  lat: number | null;
  lng: number | null;
  acc: number | null;
}

export type SendResult =
  | { kind: 'ok' }
  | { kind: 'rejected'; code: string }
  | { kind: 'retry' }; // sem rede ou servidor fora: fica na fila

export async function sendPhoto(meta: PhotoMeta, blob: Blob, token: string): Promise<SendResult> {
  const form = new FormData();
  form.set('place', meta.place);
  form.set('file', blob, 'foto.jpg');
  form.set('device', deviceId());
  form.set('turnstile', token);
  if (meta.caption) form.set('caption', meta.caption);
  if (meta.capturedAt) form.set('captured_at', meta.capturedAt);
  if (meta.lat !== null && meta.lng !== null) {
    form.set('lat', String(meta.lat));
    form.set('lng', String(meta.lng));
    if (meta.acc !== null) form.set('acc', String(meta.acc));
  }
  let res: Response;
  try {
    res = await fetch('/api/contribuicoes/foto', { method: 'POST', body: form });
  } catch {
    return { kind: 'retry' };
  }
  if (res.ok) return { kind: 'ok' };
  if (res.status >= 500) {
    const body = (await res.json().catch(() => ({}))) as { code?: string };
    return body.code === 'desligado' ? { kind: 'rejected', code: 'desligado' } : { kind: 'retry' };
  }
  const body = (await res.json().catch(() => ({}))) as { code?: string };
  return { kind: 'rejected', code: body.code ?? 'outra' };
}

// ── Fila offline (IndexedDB) ───────────────────────────────────────────────
export interface OutboxItem {
  id: string;
  createdAt: number;
  meta: PhotoMeta;
  blob: Blob;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const r = fn(db.transaction(STORE, mode).objectStore(STORE));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally {
    db.close();
  }
}

export async function outboxAdd(meta: PhotoMeta, blob: Blob): Promise<void> {
  await tx('readwrite', (s) => s.put({ id: crypto.randomUUID(), createdAt: Date.now(), meta, blob } satisfies OutboxItem));
  window.dispatchEvent(new Event(OUTBOX_EVENT));
}

export async function outboxList(): Promise<OutboxItem[]> {
  try {
    return await tx('readonly', (s) => s.getAll() as IDBRequest<OutboxItem[]>);
  } catch {
    return [];
  }
}

export async function outboxRemove(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
  window.dispatchEvent(new Event(OUTBOX_EVENT));
}
