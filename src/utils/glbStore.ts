/**
 * IndexedDB storage for user-uploaded .glb / .gltf binary models so custom 3D
 * Block assets persist across page reloads without overflowing localStorage.
 */

export interface StoredGlbAsset {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  data: ArrayBuffer;
}

const DB_NAME = 'fs_glb_assets_v1';
const STORE_NAME = 'assets';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB không khả dụng trong môi trường này.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Không mở được IndexedDB.'));
  });
}

export const MAX_GLB_FILE_BYTES = 25 * 1024 * 1024; // 25 MB safety cap

export async function saveGlbFile(file: File): Promise<{ id: string; fileName: string; sizeBytes: number }> {
  if (file.size > MAX_GLB_FILE_BYTES) {
    throw new Error(`Tệp vượt giới hạn ${Math.round(MAX_GLB_FILE_BYTES / 1024 / 1024)}MB.`);
  }
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
    throw new Error('Chỉ hỗ trợ định dạng mô hình .glb hoặc .gltf.');
  }
  const data = await file.arrayBuffer();
  const id = `glb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const record: StoredGlbAsset = {
    id,
    fileName: file.name,
    mimeType: file.type || (lower.endsWith('.glb') ? 'model/gltf-binary' : 'model/gltf+json'),
    sizeBytes: file.size,
    createdAt: new Date().toISOString(),
    data,
  };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Không lưu được tệp GLB vào IndexedDB.'));
  });
  db.close();
  return { id, fileName: record.fileName, sizeBytes: record.sizeBytes };
}

export async function loadGlbAsset(id: string): Promise<StoredGlbAsset | null> {
  if (!id) return null;
  try {
    const db = await openDb();
    const result = await new Promise<StoredGlbAsset | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredGlbAsset) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteGlbAsset(id: string): Promise<void> {
  if (!id) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore deletion errors
  }
}

export async function listGlbAssetsMeta(): Promise<Array<Omit<StoredGlbAsset, 'data'>>> {
  try {
    const db = await openDb();
    const items = await new Promise<Array<Omit<StoredGlbAsset, 'data'>>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = (req.result as StoredGlbAsset[]) ?? [];
        resolve(list.map(({ data: _unused, ...meta }) => meta));
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items;
  } catch {
    return [];
  }
}
