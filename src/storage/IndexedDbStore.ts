export const DEFAULT_DB_NAME = 'deadly-roads-db';
export const DEFAULT_STORE_NAME = 'saves';
export const DEFAULT_DB_VERSION = 1;

const LS_FALLBACK_PREFIX = 'deadly-roads-fallback:';

const savedAtMs = (value: unknown): number =>
  Date.parse((value as { savedAtIso?: string } | null)?.savedAtIso ?? '') || 0;

export class IndexedDbStore {
  private readonly dbName: string;
  private readonly storeName: string;
  private readonly version: number;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(
    dbName = DEFAULT_DB_NAME,
    storeName = DEFAULT_STORE_NAME,
    version = DEFAULT_DB_VERSION,
  ) {
    this.dbName = dbName;
    this.storeName = storeName;
    this.version = version;
  }

  private getIndexedDbFactory(): IDBFactory | null {
    if (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis && globalThis.indexedDB) {
      return globalThis.indexedDB;
    }
    return null;
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    const factory = this.getIndexedDbFactory();
    if (!factory) {
      return Promise.reject(new Error('IndexedDB unavailable'));
    }

    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(this.dbName, this.version);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => {
          this.dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        this.dbPromise = null;
        reject(request.error ?? new Error('Failed to open IndexedDB'));
      };
    });

    return this.dbPromise;
  }

  public async get<T>(key: string): Promise<T | null> {
    const emergency = this.readLocalStorageFallback<T>(key);
    let db: IDBDatabase;
    try {
      db = await this.openDb();
    } catch {
      return emergency;
    }
    // A failed read must not look like "no save": the caller would start a new
    // game and write over the one that could not be read.
    const stored = await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readonly');
      const store = tx.objectStore(this.storeName);
      const req = store.get(key);
      req.onsuccess = () => {
        resolve((req.result as T | undefined) ?? null);
      };
      req.onerror = () => {
        reject(req.error ?? new Error(`IndexedDB get failed for ${key}`));
      };
    });
    if (stored === null || emergency === null) return stored ?? emergency;
    return savedAtMs(emergency) > savedAtMs(stored) ? emergency : stored;
  }

  public async put<T>(key: string, value: T): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        store.put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error(`IndexedDB put failed for ${key}`));
        tx.onabort = () => reject(tx.error ?? new Error(`IndexedDB put aborted for ${key}`));
      });
    } catch {
      this.writeLocalStorageFallback(key, value);
      return;
    }
    this.removeLocalStorageFallback(key);
  }

  public async delete(key: string): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error(`IndexedDB delete failed for ${key}`));
      });
    } catch {
      // Database unavailable: the emergency copy below is then the only one.
    }
    this.removeLocalStorageFallback(key);
  }

  public async close(): Promise<void> {
    if (!this.dbPromise) return;
    try {
      const db = await this.dbPromise;
      db.close();
    } catch {
      // Ignore close failures
    } finally {
      this.dbPromise = null;
    }
  }

  private readLocalStorageFallback<T>(key: string): T | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(LS_FALLBACK_PREFIX + key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  /** Throws when this storage is full or blocked too, so the player can be told. */
  private writeLocalStorageFallback<T>(key: string, value: T): void {
    localStorage.setItem(LS_FALLBACK_PREFIX + key, JSON.stringify(value));
  }

  private removeLocalStorageFallback(key: string): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(LS_FALLBACK_PREFIX + key);
    } catch {
      // Ignore storage errors
    }
  }
}
