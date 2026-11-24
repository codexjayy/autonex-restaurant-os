/**
 * IndexedDB Client Storage for ORDINO POS / AutoNex Restaurant OS
 *
 * Provides zero-dependency, transactional browser storage for:
 * - Cached menu items and modifier options
 * - Cached tables and floor layouts
 * - Cached outlet tax rules and staff PIN verifiers
 * - Offline outbox mutation queue
 * - Local offline KOT tickets
 */

import { MutationSyncStatus, OfflineMutation } from '@autonex/shared';

const DB_NAME = 'OrdinoOfflineDB';
const DB_VERSION = 1;

export type StoreName = 'menu_items' | 'tables' | 'settings' | 'outbox' | 'local_tickets';

export class OrdinoIndexedDb {
  private db: IDBDatabase | null = null;
  private initPromise: Promise<IDBDatabase> | null = null;

  async init(): Promise<IDBDatabase> {
    if (this.db) return this.db;
    if (this.initPromise) return this.initPromise;

    if (typeof window === 'undefined' || !window.indexedDB) {
      throw new Error('IndexedDB is not available in this environment');
    }

    this.initPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        // 1. Menu items store
        if (!db.objectStoreNames.contains('menu_items')) {
          const menuStore = db.createObjectStore('menu_items', { keyPath: 'id' });
          menuStore.createIndex('categoryId', 'categoryId', { unique: false });
        }

        // 2. Tables store
        if (!db.objectStoreNames.contains('tables')) {
          const tableStore = db.createObjectStore('tables', { keyPath: 'id' });
          tableStore.createIndex('floorSection', 'floorSection', { unique: false });
        }

        // 3. Settings & Staff store
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }

        // 4. Outbox mutation queue
        if (!db.objectStoreNames.contains('outbox')) {
          const outboxStore = db.createObjectStore('outbox', { keyPath: 'id' });
          outboxStore.createIndex('status', 'status', { unique: false });
          outboxStore.createIndex('clientTimestamp', 'clientTimestamp', { unique: false });
        }

        // 5. Local KOT tickets
        if (!db.objectStoreNames.contains('local_tickets')) {
          const kotStore = db.createObjectStore('local_tickets', { keyPath: 'id' });
          kotStore.createIndex('tableNumber', 'tableNumber', { unique: false });
          kotStore.createIndex('station', 'station', { unique: false });
        }
      };

      request.onsuccess = (event) => {
        this.db = (event.target as IDBOpenDBRequest).result;
        resolve(this.db);
      };

      request.onerror = (event) => {
        reject((event.target as IDBOpenDBRequest).error);
      };
    });

    return this.initPromise;
  }

  async put<T>(storeName: StoreName, value: T): Promise<void> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(value);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async get<T>(storeName: StoreName, key: IDBValidKey): Promise<T | null> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  async getAll<T>(storeName: StoreName): Promise<T[]> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result ?? []);
      req.onerror = () => reject(req.error);
    });
  }

  async delete(storeName: StoreName, key: IDBValidKey): Promise<void> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async clear(storeName: StoreName): Promise<void> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  /**
   * Enqueue a new mutation into the outbox
   */
  async enqueueMutation(mutation: OfflineMutation): Promise<void> {
    await this.put('outbox', mutation);
  }

  /**
   * Retrieve all pending mutations ordered chronologically
   */
  async getPendingMutations(): Promise<OfflineMutation[]> {
    const all = await this.getAll<OfflineMutation>('outbox');
    return all
      .filter(
        (m) => m.status === MutationSyncStatus.PENDING || m.status === MutationSyncStatus.FAILED,
      )
      .sort(
        (a, b) => new Date(a.clientTimestamp).getTime() - new Date(b.clientTimestamp).getTime(),
      );
  }

  /**
   * Update mutation status in outbox
   */
  async updateMutationStatus(
    id: string,
    status: MutationSyncStatus,
    error?: string,
    serverAck?: Record<string, unknown>,
  ): Promise<void> {
    const existing = await this.get<OfflineMutation>('outbox', id);
    if (!existing) return;

    existing.status = status;
    if (error) existing.lastError = error;
    if (serverAck) existing.serverAck = serverAck;
    if (status === MutationSyncStatus.FAILED) {
      existing.retryCount = (existing.retryCount ?? 0) + 1;
    }

    await this.put('outbox', existing);
  }

  /**
   * Save a complete bootstrap data payload
   */
  async saveBootstrap(data: {
    categories?: any[];
    tables?: any[];
    settings?: any;
    offlineStaffAuth?: any[];
    printers?: any[];
  }): Promise<void> {
    if (data.categories) {
      const allItems: any[] = [];
      for (const cat of data.categories) {
        if (Array.isArray(cat.items)) {
          for (const it of cat.items) {
            allItems.push({ ...it, categoryName: cat.name, categoryId: cat.id });
          }
        }
      }
      for (const item of allItems) {
        await this.put('menu_items', item);
      }
    }

    if (data.tables) {
      for (const table of data.tables) {
        await this.put('tables', table);
      }
    }

    if (data.settings) {
      await this.put('settings', { key: 'outlet_settings', value: data.settings });
    }
    if (data.offlineStaffAuth) {
      await this.put('settings', { key: 'offline_staff_auth', value: data.offlineStaffAuth });
    }
    if (data.printers) {
      await this.put('settings', { key: 'printers', value: data.printers });
    }
  }
}

export const offlineDb = new OrdinoIndexedDb();
