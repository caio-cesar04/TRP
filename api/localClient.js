/*
 * Cliente de dados do app. Mesma interface (entities / auth / integrations) em dois modos:
 *  - servidor (PC):  fala com server/index.js, que grava em data/db.json
 *  - local (Android): grava em IndexedDB dentro do aparelho (build com --mode mobile)
 */
import * as idb from "@/api/idbBackend";

export const IS_LOCAL = import.meta.env.VITE_STORAGE === "local";

async function request(path, options = {}) {
  const res = await fetch(path, options);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(text || `Erro ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}
const post = (path, body) =>
  request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });

const entity = (name) => {
  const run = IS_LOCAL
    ? (op, params) => idb.entityOp(name, op, params)
    : (op, params) => post(`/api/entities/${name}/${op}`, params);
  return {
    filter: (query = {}, options = {}) => run("filter", { query, options }),
    list: (options = {}) => run("filter", { query: {}, options }),
    create: (data) => run("create", { data }),
    bulkCreate: (items) => run("bulkCreate", { items }),
    update: (id, data) => run("update", { id, data }),
    delete: (id) => run("delete", { id }),
    deleteMany: (query) => run("deleteMany", { query }),
    aggregate: (params) => run("aggregate", params),
  };
};

const entities = new Proxy({}, { get: (_, name) => (typeof name === "string" ? entity(name) : undefined) });

const downloadJson = (data, filename) => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

export const api = {
  entities,
  auth: {
    me: () => (IS_LOCAL ? idb.getProfile() : request("/api/profile")),
    updateMe: (data) => (IS_LOCAL ? idb.setProfile(data) : post("/api/profile", data)),
  },
  files: {
    /* Devolve a URL (ou uma Promise dela) para exibir o arquivo. */
    url: (fileUri) => (IS_LOCAL ? idb.fileUrl(fileUri) : `/api/files/${encodeURIComponent(fileUri)}`),
  },
  integrations: {
    Core: {
      UploadPrivateFile: async ({ file }) => {
        if (IS_LOCAL) return idb.uploadFile(file);
        const res = await fetch("/api/upload", {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name || "foto") },
          body: file,
        });
        if (!res.ok) throw new Error("Falha no upload");
        return res.json();
      },
    },
  },
  backup: {
    export: async () => {
      const data = IS_LOCAL ? await idb.exportBackup() : await request("/api/backup");
      downloadJson(data, `trp-backup-${new Date().toISOString().slice(0, 10)}.json`);
    },
    import: async (file) => {
      const data = JSON.parse(await file.text());
      if (IS_LOCAL) return idb.importBackup(data);
      return post("/api/import", data);
    },
  },
};
