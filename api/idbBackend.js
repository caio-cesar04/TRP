/* Armazenamento dentro do próprio aparelho (IndexedDB) — usado no app Android. */
import { ENTITIES, runOp } from "@/lib/dbops";

const DB_NAME = "trp-veiculo";
const DB_VERSION = 1;
let dbPromise;

const open = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        ENTITIES.forEach((name) => db.createObjectStore(name, { keyPath: "id" }));
        db.createObjectStore("meta");
        db.createObjectStore("files");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
};

const wrap = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
const done = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

export async function entityOp(name, op, params) {
  if (!ENTITIES.includes(name)) throw new Error(`Entidade desconhecida: ${name}`);
  const db = await open();
  const rows = await wrap(db.transaction(name).objectStore(name).getAll());
  const { result, put, remove } = runOp(op, name, rows, params);
  if (put.length || remove.length) {
    const tx = db.transaction(name, "readwrite");
    const store = tx.objectStore(name);
    remove.forEach((id) => store.delete(id));
    put.forEach((row) => store.put(row));
    await done(tx);
  }
  return result;
}

const DEFAULT_PROFILE = { id: "local", role: "admin", display_name: "" };

export async function getProfile() {
  const db = await open();
  const saved = await wrap(db.transaction("meta").objectStore("meta").get("profile"));
  return { ...DEFAULT_PROFILE, ...(saved || {}) };
}

export async function setProfile(data) {
  const current = await getProfile();
  const next = { ...current };
  if (typeof data.display_name === "string") next.display_name = data.display_name.slice(0, 40);
  const db = await open();
  const tx = db.transaction("meta", "readwrite");
  tx.objectStore("meta").put(next, "profile");
  await done(tx);
  return next;
}

/* Reduz a foto (máx. 1280 px, JPEG) para não encher o armazenamento do celular. */
async function shrinkImage(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob || file;
  } catch {
    return file;
  }
}

export async function uploadFile(file) {
  if (!file.type?.startsWith("image/")) throw new Error("Envie uma imagem");
  const blob = await shrinkImage(file);
  const id = `${crypto.randomUUID()}.jpg`;
  const db = await open();
  const tx = db.transaction("files", "readwrite");
  tx.objectStore("files").put(blob, id);
  await done(tx);
  return { file_uri: id };
}

const urlCache = new Map();
export async function fileUrl(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const db = await open();
  const blob = await wrap(db.transaction("files").objectStore("files").get(id));
  if (!blob) return "";
  const url = URL.createObjectURL(blob);
  urlCache.set(id, url);
  return url;
}

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

export async function exportBackup() {
  const db = await open();
  const entities = {};
  for (const name of ENTITIES) {
    entities[name] = await wrap(db.transaction(name).objectStore(name).getAll());
  }
  const store = db.transaction("files").objectStore("files");
  const keys = await wrap(store.getAllKeys());
  const files = {};
  for (const key of keys) files[key] = await blobToDataUrl(await wrap(store.get(key)));
  return { entities, profile: await getProfile(), files };
}

export async function importBackup(data) {
  if (!data?.entities || typeof data.entities !== "object") throw new Error("Arquivo de backup inválido");
  const filesToWrite = [];
  for (const [id, dataUrl] of Object.entries(data.files || {})) {
    filesToWrite.push([id, await (await fetch(dataUrl)).blob()]);
  }
  const currentProfile = await getProfile(); // antes de abrir a transação (ela fecha sozinha se ficar esperando)
  const db = await open();
  const tx = db.transaction([...ENTITIES, "meta", "files"], "readwrite");
  ENTITIES.forEach((name) => {
    const store = tx.objectStore(name);
    store.clear();
    (Array.isArray(data.entities[name]) ? data.entities[name] : []).forEach((row) => store.put(row));
  });
  filesToWrite.forEach(([id, blob]) => tx.objectStore("files").put(blob, id));
  if (data.profile?.display_name) {
    tx.objectStore("meta").put({ ...currentProfile, display_name: String(data.profile.display_name).slice(0, 40) }, "profile");
  }
  await done(tx);
  urlCache.clear();
}
