import { useState, useEffect } from "react";
import {
  materialize,
  watchedSkin,
  type SkinRead,
  unpack,
  archiveLimit,
  folder,
} from "./packages";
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
  watch,
  follow,
  edit,
  fail,
}: {
  draft: string;
  watch: boolean;
  follow: (v: boolean) => void;
  edit: (s: string) => void;
  fail: (s: string) => void;
}) {
  const [items, list] = useState<Item[]>([]),
    [name, label] = useState("我的皮肤");
  useEffect(() => {
    library("readonly")
      .then(list)
      .catch((e) => fail(String(e)));
  }, []);
  useEffect(() => {
    if (!watch) return;
    let active = true,
      reading = false;
    const timer = setInterval(async () => {
      if (reading) return;
      reading = true;
      try {
        const data = await watchedSkin(await call<SkinRead>("watchSkin"));
        if (active && data !== null) edit(data);
      } catch {
        if (active) {
          fail("无法更新草稿，请检查皮肤文件和模块路径");
        }
      } finally {
        reading = false;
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
      <nav className="builtins">
        {[
          ["minimal", "极简"],
          ["all-data", "全部数据（开发参考）"],
          ["template", "新建皮肤"],
        ].map(([file, title]) => (
          <button
            key={file}
            onClick={async () => {
              try {
                // Load as plain text so Tauri does not inject a per-request nonce into saved skins.
                const response = await fetch("/" + file + ".html.txt");
                if (!response.ok) throw Error();
                load({
                  name: file === "template" ? "新皮肤" : title,
                  html: await response.text(),
                });
              } catch {
                fail("内置皮肤读取失败");
              }
            }}
          >
            {title}
          </button>
        ))}
      </nav>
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
            if (file.size > (zip ? archiveLimit : 262144))
              throw Error("HTML 限 256 KiB，ZIP 限 20 MiB");
            const item = zip
              ? await materialize(
                  unpack(new Uint8Array(await file.arrayBuffer())),
                )
              : { html: await file.text(), name: file.name };
            load({ ...item, name: item.name || file.name });
          } catch (e) {
            fail(String(e));
          }
        }}
      />
      <label className="folder">
        导入皮肤目录
        <input
          type="file"
          multiple
          {...{ webkitdirectory: "" }}
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (!files.length) return;
            try {
              const item = await materialize(await folder(files));
              load({
                ...item,
                name: item.name || files[0].webkitRelativePath.split("/")[0],
              });
            } catch (e) {
              fail(String(e));
            }
          }}
        />
      </label>
      {watch ? (
        <button onClick={() => follow(false)}>停止跟随草稿</button>
      ) : (
        <nav className="builtins">
          {["file", "folder"].map((kind) => (
            <button
              key={kind}
              onClick={async () => {
                try {
                  const html = await watchedSkin(
                    await call<SkinRead>("chooseSkin", kind),
                  );
                  if (html !== null) {
                    edit(html);
                    follow(true);
                  }
                } catch (e) {
                  fail(String(e));
                }
              }}
            >
              {kind === "file"
                ? "跟随 HTML 文件更新草稿…"
                : "跟随皮肤目录更新草稿…"}
            </button>
          ))}
        </nav>
      )}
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
