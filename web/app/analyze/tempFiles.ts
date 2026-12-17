// Uploaded files wait in the browser's own storage (IndexedDB) until the person
// deletes them or shares the report. Nothing here touches the server.

export type Slot = "resume" | "job_description";

export const MAX_BYTES = 3_000_000;
export const ACCEPT = ".pdf,.docx,.txt,.md";
export const accepted = (name: string) => ACCEPT.split(",").some((ending) => name.toLowerCase().endsWith(ending));

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("myjob-temp", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction("files", mode).objectStore("files"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export const putTemp = (slot: Slot, file: File) => run("readwrite", (store) => store.put(file, slot));
export const removeTemp = (slot: Slot) => run("readwrite", (store) => store.delete(slot));
export const clearTemp = () => run("readwrite", (store) => store.clear());

export async function loadTemp(): Promise<Partial<Record<Slot, File>>> {
  const [resume, jd] = await Promise.all([
    run<File | undefined>("readonly", (store) => store.get("resume")),
    run<File | undefined>("readonly", (store) => store.get("job_description")),
  ]);
  return { ...(resume && { resume }), ...(jd && { job_description: jd }) };
}

export async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
