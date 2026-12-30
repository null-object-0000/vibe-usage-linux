// The active skin can exceed localStorage's quota after images and fonts are inlined.
// Keep its native watch generation and content in the same transaction.
type Skin = { html: string; followId: string };
function active(next?: Skin, expected?: string): Promise<Skin | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("vul-active", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("skin");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("skin", next ? "readwrite" : "readonly");
      const store = tx.objectStore("skin");
      const read = store.get("current");
      let result: Skin | null = null;
      read.onsuccess = () => {
        const current: Skin =
          typeof read.result === "string"
            ? { html: read.result, followId: "" }
            : (read.result ?? { html: "", followId: "" });
        // A slow compilation must not replace a newly selected skin.
        if (
          expected !== undefined &&
          (current.followId !== expected || current.html === next?.html)
        )
          return;
        if (next) store.put(next, "current");
        result = next ?? current;
      };
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export async function applySkin(html: string, followId = "", refresh = false) {
  if (!(await active({ html, followId }, refresh ? followId : undefined)))
    return false;
  localStorage.removeItem("skin");
  localStorage.setItem("skinRevision", crypto.randomUUID());
  return true;
}
export async function loadSkin(): Promise<Skin> {
  if (!localStorage.getItem("skinRevision"))
    return {
      html: JSON.parse(localStorage.getItem("skin") || '""'),
      followId: "",
    };
  return (await active())!;
}
