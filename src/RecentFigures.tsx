import { useLayoutEffect, useRef } from "react";
import { bigNumber, duration } from "./recent";
import { cnyPerUsd, metrics } from "./summary";

function Digits({ text }: { text: string }) {
  const parts = /^(<?[$¥]?)(\d+)\.(\d)(.*)$/.exec(text);
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts[1] && <span className="symbol">{parts[1]}</span>}
      {Array.from(parts[2], (digit, i) => (
        <b key={parts[2].length - i}>{digit}</b>
      ))}
      <em>.</em>
      <b key="fraction">{parts[3]}</b>
      {parts[4] && <span className="suffix">{parts[4]}</span>}
    </>
  );
}
type Props = {
  totals: number[];
  selection: string;
  empty: boolean;
  metric: number;
  cny: boolean;
  chinese: boolean;
  choose: (i: number) => void;
};
export function RecentFigures({
  totals,
  selection,
  empty,
  metric,
  cny,
  chinese,
  choose,
}: Props) {
  const row = useRef<HTMLDivElement>(null);
  const texts = totals.map((n, i) => bigNumber(n, i, cny, chinese));
  const previous = useRef<
    { selection: string; texts: string[]; totals: number[] } | undefined
  >(undefined);
  const signature = texts.join("|");
  useLayoutEffect(() => {
    const root = row.current!;
    const figures = Array.from(root.querySelectorAll<HTMLElement>("strong"));
    const resize = () => {
      const available = root.clientWidth / 4 - 16;
      let size = 30;
      function apply() {
        root.style.setProperty("--figure-size", size + "px");
        root.style.setProperty("--unit-size", Math.round(size * 0.6) + "px");
        return Math.max(
          ...figures.map((el) => el.getBoundingClientRect().width),
        );
      }
      figures.forEach((el) => el.style.removeProperty("transform"));
      const w = apply();
      if (w > available) {
        size = Math.max(20, Math.floor((size * available) / w));
        while (apply() > available && size > 20) size--;
        for (const el of figures) {
          if (el.offsetWidth > el.parentElement!.clientWidth)
            el.style.transform =
              "scaleX(" + el.parentElement!.clientWidth / el.offsetWidth + ")";
        }
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    document.fonts.addEventListener("loadingdone", resize);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", resize);
    };
  }, [signature]);
  useLayoutEffect(() => {
    const prev = previous.current;
    previous.current = { selection, texts, totals };
    if (
      !prev ||
      prev.selection === selection ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const animations: Animation[] = [];
    row.current!.querySelectorAll("strong").forEach((el, i) => {
      if (
        texts[i] === prev.texts[i] ||
        !Number.isFinite(prev.totals[i] + totals[i])
      )
        return;
      const direction = totals[i] > prev.totals[i] ? 1 : -1;
      const before = prev.texts[i].replace(/\D/g, "");
      const digits = el.querySelectorAll("b");
      digits.forEach((digit, j) => {
        const old = before[before.length - digits.length + j];
        if (old === digit.textContent) return;
        digit.dataset.old = old ?? "";
        digit.style.setProperty("--old-top", -direction * 100 + "%");
        const a = digit.animate(
          [
            { transform: "translateY(" + direction * 100 + "%)" },
            { transform: "translateY(0)" },
          ],
          { duration: 280, easing: "ease-in-out" },
        );
        animations.push(a);
        a.onfinish = () => delete digit.dataset.old;
      });
    });
    const root = row.current!;
    return () => {
      animations.forEach((a) => a.cancel());
      root
        .querySelectorAll<HTMLElement>("[data-old]")
        .forEach((el) => delete el.dataset.old);
    };
  }, [signature, selection]);
  return (
    <div ref={row} className="metrics modern-figures">
      {metrics.map((label, i) => {
        const value = totals[i];
        const help =
          i === 0
            ? cny
              ? "点一下换成美元"
              : "点一下换成人民币"
            : i === 1
              ? chinese
                ? "点一下换成 M、B"
                : "点一下换成万、亿"
              : "";
        const exact =
          i === 0
            ? (cny ? "¥" : "$") + (value * (cny ? cnyPerUsd : 1)).toFixed(4)
            : i === 3
              ? duration(value, true)
              : value.toLocaleString("en-US");
        return (
          <button
            key={label}
            aria-pressed={metric === i}
            aria-label={
              ["预估费用", "总 Token", "缓存 Token", "活跃时长"][i] +
              " " +
              texts[i]
            }
            onClick={() => choose(i)}
          >
            <span className="metric-name">{label}</span>
            <span className="metric-value">
              <strong className={(i === 3 ? !value : empty) ? "muted" : ""}>
                <Digits text={texts[i]} />
              </strong>
            </span>
            {(i === 3 ? Number.isFinite(value) : i === metric && !empty) && (
              <span className="figure-hint">
                {exact}
                {help && <span>{help}</span>}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
