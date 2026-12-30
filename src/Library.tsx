import { useState, useEffect } from "react";
import { unpack } from "./packages";
import { call } from "./api";
type Item = { name: string; html: string };
function library(
  mode: IDBTransactionMode,
  item?: Item | string,
): Promise<Item[]> {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open("skins", 1);
    db.onupgradeneeded = () =>
      db.result.createObjectStore("library", { keyPath: "name" });
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const tx = db.result.transaction("library", mode),
        store = tx.objectStore("library");
      if (typeof item === "string") store.delete(item);
      else if (item) store.put(item);
      const results = store.getAll();
      tx.oncomplete = () => {
        db.result.close();
        resolve(results.result);
      };
      tx.onabort = () => {
        db.result.close();
        reject(tx.error);
      };
    };
  });
}
export function Library({
  draft,
  edit,
  fail,
}: {
  draft: string;
  edit: (s: string) => void;
  fail: (s: string) => void;
}) {
  const [items, list] = useState<Item[]>([]),
    [name, label] = useState("我的皮肤"),
    [watch, follow] = useState(false);
  useEffect(() => {
    library("readonly")
      .then(list)
      .catch((e) => fail(String(e)));
  }, []);
  useEffect(() => {
    if (!watch) return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const data = await call<string | null>("watchSkin");
        if (active && data !== null) edit(data);
      } catch {
        if (active) {
          follow(false);
          fail("无法继续读取皮肤文件");
        }
      }
    }, 1200);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [watch]);
  function load(item: Item) {
    follow(false);
    edit(item.html);
    label(item.name);
  }
  return (
    <>
      <p>皮肤库</p>
      <button
        onClick={async () =>
          load({
            name: "极简",
            html: await (await fetch("/minimal.html")).text(),
          })
        }
      >
        极简
      </button>
      {items.map((item) => (
        <div className="row" key={item.name}>
          <button onClick={() => load(item)}>{item.name}</button>
          <button
            onClick={() =>
              library("readwrite", item.name)
                .then(list)
                .catch((e) => fail(String(e)))
            }
          >
            移除
          </button>
        </div>
      ))}
      <p>
        <input
          type="text"
          aria-label="皮肤名称"
          maxLength={64}
          value={name}
          onChange={(e) => label(e.target.value)}
        />
        <button
          disabled={!name.trim() || !draft}
          onClick={() =>
            library("readwrite", { name, html: draft })
              .then(list)
              .catch((e) => fail(String(e)))
          }
        >
          保存到皮肤库
        </button>
      </p>
      <input
        type="file"
        accept=".html,.htm,.zip"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          e.target.value = "";
          try {
            const zip = /\.zip$/i.test(file.name);
            if (file.size > (zip ? 2097152 : 262144))
              throw Error("HTML 限 256 KiB，ZIP 限 2 MiB");
            const item = zip
              ? unpack(new Uint8Array(await file.arrayBuffer()))
              : { html: await file.text(), name: file.name };
            load({ ...item, name: item.name || file.name });
          } catch (e) {
            fail(String(e));
          }
        }}
      />
      <button
        onClick={async () => {
          try {
            if (watch) {
              follow(false);
              return;
            }
            const html = await call<string | null>("chooseSkin");
            if (html !== null) {
              edit(html);
              follow(true);
            }
          } catch (e) {
            fail(String(e));
          }
        }}
      >
        {watch ? "停止跟随文件" : "跟随 HTML 文件更新草稿…"}
      </button>
      <button
        onClick={async () => {
          try {
            const guide = await (
              await fetch("/SkinAuthorGuide.zh-CN.md")
            ).text();
            await navigator.clipboard.writeText(guide);
          } catch {
            fail("复制失败，请检查剪贴板权限");
          }
        }}
      >
        复制给 AI 的说明
      </button>
    </>
  );
}
