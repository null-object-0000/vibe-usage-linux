// Serialized with the package and executed only in its sandbox. Never fall
// through to native fetch, including on lookup failure or invalid input.
export function packageFetch(
  entry: string,
  resources: [string, string, string][],
): typeof fetch {
  const files = new Map(
    resources.map(([name, mime, bytes]) => [name, { mime, bytes }]),
  );
  return async (input, init) => {
    const request = input instanceof Request ? input : null;
    const signal = init?.signal ?? request?.signal;
    if (signal?.aborted) throw signal.reason;
    const raw = request?.url ?? String(input);
    const reject = (): never => {
      throw new TypeError("只能读取皮肤包内的相对路径");
    };
    if (
      (init?.method ?? request?.method ?? "GET").toUpperCase() !== "GET" ||
      init?.body != null ||
      /^(?:[a-z][a-z\d+.\-]*:|\/)|[\\\x00-\x1f]/i.test(raw.trim())
    )
      reject();
    const parts = entry.split("/").slice(0, -1);
    for (const encoded of raw.split(/[?#]/)[0].split("/")) {
      const part = decodeURIComponent(encoded);
      if (/[\\/\x00]/.test(part)) reject();
      if (part === "..") {
        if (!parts.length) reject();
        parts.pop();
      } else if (part && part !== ".") parts.push(part);
    }
    const file = files.get(parts.join("/"));
    if (!file) return reject();
    const bytes = Uint8Array.from(atob(file.bytes), (c) => c.charCodeAt(0));
    return new Response(bytes, {
      headers: {
        "Content-Type": file.mime,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  };
}
