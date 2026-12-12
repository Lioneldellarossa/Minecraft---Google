import type { ChestTileData } from '../gameplay/ChestManager';
import type { FurnaceTileData } from '../gameplay/FurnaceManager';
import type { InventorySerialized, ItemStack } from '../gameplay/Inventory';
import type { ChunkDeltaRecord } from './ChunkDelta';

export interface WorldMeta {
  readonly id: string;
  readonly name: string;
  readonly seed: number;
  readonly gameMode: 'survival' | 'creative';
  readonly keepInventory: boolean;
  readonly worldTimeTicks: number;
  readonly createdAt: number;
  readonly lastPlayedAt: number;
}

export interface SavedPlayerData {
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly yaw: number;
  readonly pitch: number;
  readonly health: number;
  readonly hunger: number;
  readonly saturation: number;
  readonly oxygen: number;
  readonly gameMode: 'survival' | 'creative';
  readonly inventory: InventorySerialized;
}

export interface SavedDroppedItemData {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly stack: ItemStack;
}

export interface SavedWorldPayload {
  readonly meta: WorldMeta;
  readonly player: SavedPlayerData;
  readonly furnaces: readonly FurnaceTileData[];
  readonly chests: readonly ChestTileData[];
  readonly droppedItems: readonly SavedDroppedItemData[];
  readonly chunkDeltas: readonly ChunkDeltaRecord[];
}

export interface WorldStorageBackend {
  listWorlds(): Promise<WorldMeta[]>;
  saveWorld(payload: SavedWorldPayload): Promise<void>;
  loadWorld(worldId: string): Promise<SavedWorldPayload | null>;
  deleteWorld(worldId: string): Promise<void>;
}

export class MemoryWorldStorage implements WorldStorageBackend {
  private readonly worlds = new Map<string, Omit<SavedWorldPayload, 'chunkDeltas'>>();
  private readonly deltas = new Map<string, Map<string, ChunkDeltaRecord>>();

  public async listWorlds(): Promise<WorldMeta[]> {
    return Array.from(this.worlds.values(), (w) => w.meta).sort(
      (a, b) => b.lastPlayedAt - a.lastPlayedAt,
    );
  }

  public async saveWorld(payload: SavedWorldPayload): Promise<void> {
    this.worlds.set(payload.meta.id, {
      meta: payload.meta,
      player: payload.player,
      furnaces: payload.furnaces,
      chests: payload.chests,
      droppedItems: payload.droppedItems,
    });
    let map = this.deltas.get(payload.meta.id);
    if (!map) {
      map = new Map<string, ChunkDeltaRecord>();
      this.deltas.set(payload.meta.id, map);
    }
    for (const d of payload.chunkDeltas) {
      const k = `${d.cx},${d.cz}`;
      if (d.count === 0) map.delete(k);
      else map.set(k, d);
    }
  }

  public async loadWorld(worldId: string): Promise<SavedWorldPayload | null> {
    const base = this.worlds.get(worldId);
    if (!base) return null;
    const map = this.deltas.get(worldId);
    return {
      ...base,
      chunkDeltas: map ? Array.from(map.values()) : [],
    };
  }

  public async deleteWorld(worldId: string): Promise<void> {
    this.worlds.delete(worldId);
    this.deltas.delete(worldId);
  }
}

const DB_NAME = 'voxelcraft_db';
const DB_VERSION = 1;

interface StoredDeltaRow {
  readonly key: string;
  readonly worldId: string;
  readonly delta: ChunkDeltaRecord;
}

export class IndexedDbWorldStorage implements WorldStorageBackend {
  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('worlds')) {
          db.createObjectStore('worlds', { keyPath: 'meta.id' });
        }
        if (!db.objectStoreNames.contains('chunkDeltas')) {
          const store = db.createObjectStore('chunkDeltas', { keyPath: 'key' });
          store.createIndex('byWorld', 'worldId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  public async listWorlds(): Promise<WorldMeta[]> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('worlds', 'readonly');
      const req = tx.objectStore('worlds').getAll();
      req.onsuccess = () => {
        const rows = req.result as Omit<SavedWorldPayload, 'chunkDeltas'>[];
        resolve(rows.map((r) => r.meta).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt));
      };
      req.onerror = () => reject(req.error);
    });
  }

  public async saveWorld(payload: SavedWorldPayload): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['worlds', 'chunkDeltas'], 'readwrite');
      const worldStore = tx.objectStore('worlds');
      const deltaStore = tx.objectStore('chunkDeltas');

      worldStore.put({
        meta: payload.meta,
        player: payload.player,
        furnaces: payload.furnaces,
        chests: payload.chests,
        droppedItems: payload.droppedItems,
      });

      for (const delta of payload.chunkDeltas) {
        const key = `${payload.meta.id}:${delta.cx},${delta.cz}`;
        if (delta.count === 0) {
          deltaStore.delete(key);
        } else {
          const row: StoredDeltaRow = { key, worldId: payload.meta.id, delta };
          deltaStore.put(row);
        }
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  public async loadWorld(worldId: string): Promise<SavedWorldPayload | null> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['worlds', 'chunkDeltas'], 'readonly');
      const wReq = tx.objectStore('worlds').get(worldId);
      const dIndex = tx.objectStore('chunkDeltas').index('byWorld');
      const dReq = dIndex.getAll(worldId);

      tx.oncomplete = () => {
        const worldRow = wReq.result as Omit<SavedWorldPayload, 'chunkDeltas'> | undefined;
        if (!worldRow) {
          resolve(null);
          return;
        }
        const deltaRows = (dReq.result as StoredDeltaRow[]) ?? [];
        resolve({
          ...worldRow,
          chunkDeltas: deltaRows.map((r) => r.delta),
        });
      };
      tx.onerror = () => reject(tx.error);
    });
  }

  public async deleteWorld(worldId: string): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['worlds', 'chunkDeltas'], 'readwrite');
      tx.objectStore('worlds').delete(worldId);
      const deltaStore = tx.objectStore('chunkDeltas');
      const dIndex = deltaStore.index('byWorld');
      const keysReq = dIndex.getAllKeys(worldId);
      keysReq.onsuccess = () => {
        for (const k of keysReq.result) {
          deltaStore.delete(k);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

export function createWorldStorage(): WorldStorageBackend {
  if (typeof indexedDB !== 'undefined') {
    return new IndexedDbWorldStorage();
  }
  return new MemoryWorldStorage();
}
