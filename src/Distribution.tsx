import { useState, useRef, useEffect } from "react";
import { format } from "./summary";
const colors = ["#789bd5", "#80b7a4", "#d7ad73", "#bb96d1", "#828790"];
export function Distribution({
  title,
  rows,
  cost = false,
  select,
}: {
  title: string;
  rows: [string, number][];
  cost?: boolean;
  select?: (name: string) => void;
}) {
  const [more, toggle] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more) return;
    const outside = (e: PointerEvent) => {
      if (!host.current?.contains(e.target as Node)) toggle(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        toggle(false);
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [more]);
  const sorted = rows
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1]);
  const sum = sorted.reduce((s, [, n]) => s + n, 0);
  const segments = sorted.slice(0, 4);
  const remainder = sorted.slice(4).reduce((s, [, n]) => s + n, 0);
  if (remainder) segments.push(["其余", remainder]);
  let cursor = 0;
  const stops = segments.map(([, value], i) => {
    const start = cursor;
    cursor += (100 * value) / sum;
    return colors[i] + " " + start + "% " + cursor + "%";
  });
  const display = (n: number) => format(n, cost ? 0 : 1);
  return (
    <div className="distribution" ref={host}>
      <h3>{title}</h3>
      <div
        className="donut"
        style={{
          background: sum
            ? "conic-gradient(" + stops.join(",") + ")"
            : "var(--line)",
        }}
      >
        <div>
          <b>{display(sum)}</b>
          <small>{cost ? "费用" : "Token"}</small>
        </div>
      </div>
      {sorted.slice(0, 4).map(([label, n], i) => (
        <button
          key={label}
          className="line"
          disabled={!select}
          onClick={() => select?.(label)}
          title={label + " · " + ((n * 100) / sum).toFixed(1) + "%"}
        >
          <span style={{ background: colors[Math.min(i, 4)] }} />
          <span>{label}</span>
          <small>{display(n)}</small>
        </button>
      ))}
      {remainder > 0 && (
        <button
          className="line"
          aria-expanded={more}
          onClick={() => toggle(!more)}
        >
          {more ? "收起" : "其余 " + (sorted.length - 4) + " 项"}
          <small>{display(remainder)}</small>
        </button>
      )}
      {more && remainder > 0 && (
        <div className="distribution-list">
          {sorted.slice(4).map(([label, n]) => (
            <button
              key={label}
              className="line"
              disabled={!select}
              onClick={() => {
                toggle(false);
                select?.(label);
              }}
            >
              <span>{label}</span>
              <small>{display(n)}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
