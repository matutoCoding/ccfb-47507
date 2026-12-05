// IndexedDB 封装:焊材、工件、成绩记录三个表

import { Electrode, Workpiece, WeldRecord, SEED_ELECTRODES, SEED_WORKPIECES } from './models';

const DB_NAME = 'weldsim';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('electrodes')) db.createObjectStore('electrodes', { keyPath: 'id', autoIncrement: true });
        if (!db.objectStoreNames.contains('workpieces')) db.createObjectStore('workpieces', { keyPath: 'id', autoIncrement: true });
        if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = async () => {
        const db = req.result;
        await seedIfEmpty(db);
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function seedIfEmpty(db: IDBDatabase) {
  const count = await storeOp<number>(db, 'electrodes', 'readonly', s => {
    const r = s.count();
    return () => r.result;
  });
  if (count === 0) {
    await storeOp(db, 'electrodes', 'readwrite', s => {
      SEED_ELECTRODES.forEach(e => s.add(e));
      return () => undefined;
    });
    await storeOp(db, 'workpieces', 'readwrite', s => {
      SEED_WORKPIECES.forEach(w => s.add(w));
      return () => undefined;
    });
  }
}

function storeOp<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const s = tx.objectStore(store);
    const getResult = fn(s);
    tx.oncomplete = () => resolve(getResult());
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function listAll<T>(store: 'electrodes' | 'workpieces' | 'records'): Promise<T[]> {
  const db = await open();
  return storeOp<T[]>(db, store, 'readonly', s => {
    const r = s.getAll();
    return () => r.result as T[];
  });
}

export async function addItem(store: 'electrodes' | 'workpieces' | 'records', item: Electrode | Workpiece | WeldRecord): Promise<number> {
  const db = await open();
  return storeOp<number>(db, store, 'readwrite', s => {
    const r = s.add(item);
    return () => r.result as number;
  });
}

export async function deleteItem(store: 'electrodes' | 'workpieces' | 'records', id: number): Promise<void> {
  const db = await open();
  return storeOp<void>(db, store, 'readwrite', s => {
    s.delete(id);
    return () => undefined;
  });
}

export const listElectrodes = () => listAll<Electrode>('electrodes');
export const listWorkpieces = () => listAll<Workpiece>('workpieces');
export const listRecords = () => listAll<WeldRecord>('records');
