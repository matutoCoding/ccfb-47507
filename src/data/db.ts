/**
 * IndexedDB 持久化层：焊材库 / 工件库 / 练习成绩
 * 单库三 store，所有写操作带 upsert 语义。
 */
import type { Electrode, SessionRecord, Workpiece } from '../types';
import { BUILTIN_ELECTRODES, BUILTIN_WORKPIECES } from '../data/presets';

const DB_NAME = 'arc-welding-sim';
const DB_VERSION = 1;
const STORE_ELECTRODES = 'electrodes';
const STORE_WORKPIECES = 'workpieces';
const STORE_SESSIONS = 'sessions';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ELECTRODES)) db.createObjectStore(STORE_ELECTRODES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_WORKPIECES)) db.createObjectStore(STORE_WORKPIECES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        const s = db.createObjectStore(STORE_SESSIONS, { keyPath: 'id' });
        s.createIndex('startedAt', 'startedAt');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

function getAll<T>(store: string): Promise<T[]> {
  return tx(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
}

function put<T>(store: string, value: T): Promise<IDBValidKey> {
  return tx(store, 'readwrite', (s) => s.put(value));
}

function remove(store: string, id: string): Promise<void> {
  return tx(store, 'readwrite', (s) => s.delete(id)).then(() => undefined);
}

/** 首次启动写入内置数据（已存在则保留用户修改，仅补齐缺失项） */
export async function ensureSeed(): Promise<void> {
  const electrodes = await getAll<Electrode>(STORE_ELECTRODES);
  if (electrodes.length === 0) {
    await Promise.all(BUILTIN_ELECTRODES.map((e) => put(STORE_ELECTRODES, e)));
  }
  const pieces = await getAll<Workpiece>(STORE_WORKPIECES);
  if (pieces.length === 0) {
    await Promise.all(BUILTIN_WORKPIECES.map((w) => put(STORE_WORKPIECES, w)));
  }
}

export const electrodeStore = {
  list: () => getAll<Electrode>(STORE_ELECTRODES),
  save: (e: Electrode) => put(STORE_ELECTRODES, e).then(() => e),
  remove: (id: string) => remove(STORE_ELECTRODES, id),
};

export const workpieceStore = {
  list: () => getAll<Workpiece>(STORE_WORKPIECES),
  save: (w: Workpiece) => put(STORE_WORKPIECES, w).then(() => w),
  remove: (id: string) => remove(STORE_WORKPIECES, id),
};

export const sessionStore = {
  list: async (): Promise<SessionRecord[]> => {
    const all = await getAll<SessionRecord>(STORE_SESSIONS);
    return all.sort((a, b) => b.startedAt - a.startedAt);
  },
  save: (r: SessionRecord) => put(STORE_SESSIONS, r).then(() => r),
  remove: (id: string) => remove(STORE_SESSIONS, id),
  clear: () => tx(STORE_SESSIONS, 'readwrite', (s) => s.clear()).then(() => undefined),
};

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
