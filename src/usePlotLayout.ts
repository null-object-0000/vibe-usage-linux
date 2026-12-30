import { useLayoutEffect, useRef } from "react";
import { peakBox, readoutBox, figureBox } from "./plot";

// All coordinates are in the plot's CSS pixels. The four label widths
// change when fonts load, the currency changes or a hover reveals a table.
export function usePlotLayout(
  classic: boolean,
  peakX: number,
  x: number,
  y: number,
  hover: boolean,
) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const plot = ref.current;
    if (classic || !plot) return;
    const label = plot.querySelector<HTMLElement>(".chart-peak");
    const tip = plot.querySelector<HTMLElement>(".chart-readout");
    const buttons = plot.parentElement!.querySelectorAll<HTMLElement>(
      ".modern-figures button",
    );
    const place = (node: HTMLElement, box: { x: number; y: number }) => {
      node.style.left = box.x + "px";
      node.style.top = box.y + "px";
    };
    const layout = () => {
      const rect = plot.getBoundingClientRect(),
        width = rect.width;
      const peak = label
        ? peakBox(width, peakX * width, label.getBoundingClientRect())
        : undefined;
      if (label && peak) place(label, peak);
      if (tip)
        place(
          tip,
          readoutBox(
            width,
            x * width,
            y,
            tip.getBoundingClientRect(),
            tip.classList.contains("table"),
            peak,
          ),
        );
      buttons.forEach((button, i) => {
        const hint = button.querySelector<HTMLElement>(".figure-hint");
        if (!hint || !hint.offsetWidth) return;
        const box = figureBox(width, i, hint.getBoundingClientRect(), peak);
        const anchor = button.getBoundingClientRect();
        place(hint, {
          x: rect.left - anchor.left + box.x,
          y: rect.top - anchor.top + box.y,
        });
      });
    };
    const observer = new ResizeObserver(layout);
    observer.observe(plot);
    if (label) observer.observe(label);
    if (tip) observer.observe(tip);
    buttons.forEach((button) => {
      const hint = button.querySelector(".figure-hint");
      if (hint) observer.observe(hint);
    });
    layout();
    return () => observer.disconnect();
  }, [classic, peakX, x, y, hover]);
  return ref;
}
