import { useState, useEffect } from "react";
import { call } from "./api";
type Sources = {
  sources: { name: string; id: string; detected: boolean }[];
  supported: string[];
  roots: Record<string, string[]>;
};
export function Sources({
  linked,
  directories = false,
}: {
  linked: boolean;
  directories?: boolean;
}) {
  const [data, set] = useState<Sources>(),
    [source, select] = useState("codex"),
    [path, input] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function update(change?: {
    source: string;
    path: string;
    remove: boolean;
  }) {
    wait(true);
    fail("");
    try {
      set(await call<Sources>("sources", change ?? null));
      if (change && !change.remove) input("");
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void update();
  }, []);
  return (
    <div>
      <h2>{directories ? "数据目录" : "用量来源"}</h2>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          {!directories && (
            <>
              <p>
                {data.sources
                  .filter((s) => s.detected)
                  .map((s) => s.name)
                  .join(" · ") || "未检测到来源"}
              </p>
              <details>
                <summary>全部支持的来源</summary>
                {data.sources.map((s) => (
                  <div key={s.id} className="row">
                    {s.name}
                    <small>{s.detected ? "已检测" : "未检测"}</small>
                  </div>
                ))}
              </details>
            </>
          )}
          {directories && !linked && <p>请先链接账号，再管理额外目录。</p>}
          {directories && linked && (
            <>
              <p>
                添加后，CLI
                下次同步会包含该目录的用量统计。移除只停止采集，保留文件和已上传记录。
              </p>
              {Object.entries(data.roots).map(([id, paths]) =>
                paths.map((p) => (
                  <div key={id + p} className="row">
                    <p>
                      {id} · {p}
                    </p>
                    <button
                      disabled={busy}
                      onClick={() =>
                        update({ source: id, path: p, remove: true })
                      }
                    >
                      移除
                    </button>
                  </div>
                )),
              )}
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  void update({ source, path, remove: false });
                }}
              >
                <select
                  aria-label="来源"
                  value={source}
                  onChange={(e) => select(e.target.value)}
                >
                  {data.supported.map((id) => (
                    <option key={id}>{id}</option>
                  ))}
                </select>
                <input
                  aria-label="额外根目录"
                  style={{ minWidth: 0, flex: 1 }}
                  placeholder="绝对路径或 ~/…"
                  value={path}
                  onChange={(e) => input(e.target.value)}
                />
                <button disabled={busy || !path.trim()}>添加目录</button>
              </form>
            </>
          )}
        </>
      )}
    </div>
  );
}
