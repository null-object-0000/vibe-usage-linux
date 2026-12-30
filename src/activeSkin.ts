// The active skin can exceed localStorage's quota after images and fonts are inlined.
function active(html?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("vul-active", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("skin");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(
        "skin",
        html === undefined ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("skin");
      const result =
        html === undefined ? store.get("current") : store.put(html, "current");
      tx.oncomplete = () => {
        db.close();
        resolve(html ?? result.result ?? "");
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export async function applySkin(html: string) {
  await active(html);
  localStorage.removeItem("skin");
  localStorage.setItem("skinRevision", crypto.randomUUID());
}
export async function loadSkin() {
  if (!localStorage.getItem("skinRevision"))
    return JSON.parse(localStorage.getItem("skin") || '""') as string;
  return active();
}
