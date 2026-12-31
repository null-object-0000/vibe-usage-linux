import { useLayoutEffect, useRef } from "react";
import { names, type Quota } from "./api";
import { alertFor, quotaAge, quotaMessage, remainder } from "./pace";
import { glyphs } from "./glyphs";

// The desktop panel can be shorter than the subscription list. Prefer below
// the row, flipping only when it gives more room for the actual contents.
export function useQuotaPopover(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pop = ref.current;
    if (!enabled || !pop) return;
    const row = pop.parentElement!;
    const layout = () => {
      if (!pop.offsetWidth) return;
      const rect = row.getBoundingClientRect();
      const below = innerHeight - rect.bottom - 44,
        above = rect.top - 50;
      const up = below < pop.scrollHeight + 2 && above > below;
      const maxHeight = Math.max(64, up ? above : below);
      const clipped = pop.scrollHeight + 2 > maxHeight;
      pop.classList.toggle("clipped", clipped);
      const offset = clipped ? "100%" : "calc(100% + 3px)";
      pop.style.top = up ? "auto" : offset;
      pop.style.bottom = up ? offset : "auto";
      pop.style.maxHeight = maxHeight + "px";
      pop.style.left =
        Math.max(
          8 - rect.left,
          Math.min(-8, innerWidth - rect.left - pop.offsetWidth - 8),
        ) + "px";
    };
    const observer = new ResizeObserver(layout);
    observer.observe(pop);
    observer.observe(row);
    if (pop.firstElementChild) observer.observe(pop.firstElementChild);
    window.addEventListener("resize", layout);
    window.addEventListener("scroll", layout, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", layout);
      window.removeEventListener("scroll", layout, true);
    };
  }, [enabled]);
  return ref;
}

export function QuotaFold({
  ids,
  quotas,
  used,
  open,
  toggle,
}: {
  ids: string[];
  quotas: Record<string, Quota>;
  used: boolean;
  open: boolean;
  toggle: () => void;
}) {
  const ref = useQuotaPopover(!open);
  const summary = remainder(ids.map((id) => quotas[id]));
  const rows = ids.map((id) => {
    const q = quotas[id];
    const windows =
      q?.meters.filter((m) => m.id !== "on-demand").slice(0, 2) ?? [];
    return { id, q, windows, alert: alertFor(q), age: quotaAge(q) };
  });
  const count = Math.max(1, ...rows.map((row) => row.windows.length));
  return (
    <div className="quota-fold">
      <button
        aria-expanded={open}
        aria-controls={open ? "more-quotas" : undefined}
        onClick={toggle}
      >
        <span>
          <span aria-hidden="true">{open ? "▾" : "▸"}</span>其余 {ids.length} 个
          {!open && rows.some((r) => r.alert.tone !== "neutral") && (
            <span className="fold-alert">!</span>
          )}
        </span>
        {!open &&
          ids.map((id) => (
            <svg
              key={id}
              viewBox="0 0 24 24"
              width="14"
              height="14"
              aria-hidden="true"
              fill="currentColor"
              fillRule="evenodd"
            >
              {glyphs[id]?.map((d, i) => (
                <path d={d} key={i} />
              ))}
            </svg>
          ))}
      </button>
      {!open && (
        <div className="tooltip" role="tooltip" ref={ref}>
          <div>
            {summary && summary !== "都正常" && (
              <div className="fold-summary">{summary}</div>
            )}
            <div
              className="fold-grid"
              style={{ gridTemplateColumns: "auto repeat(" + count + ",auto)" }}
            >
              {rows.map(({ id, q, windows, alert, age }) => (
                <div className="fold-item" key={id}>
                  <span>{names[id]}</span>
                  {Array.from({ length: count }, (_, i) => {
                    const m = windows[i];
                    if (!m)
                      return (
                        <small key={i}>{i === 0 ? quotaMessage(q) : ""}</small>
                      );
                    const expired =
                      (m.resetsAt && Date.parse(m.resetsAt) <= Date.now()) ||
                      Date.now() -
                        Date.parse(q?.dataAsOf || q?.fetchedAt || "") >
                        86400000;
                    return (
                      <small key={i}>
                        {m.label === "Month" ? "mo" : m.label}{" "}
                        <b className={alert.tone}>
                          {expired
                            ? "—"
                            : Math.round(
                                used ? m.utilization : 100 - m.utilization,
                              ) + "%"}
                        </b>
                      </small>
                    );
                  })}
                  {age && (
                    <small style={{ gridColumn: "1 / -1" }}>{age.note}</small>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
