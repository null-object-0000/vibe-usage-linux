import { useEffect, useRef, useState } from "react";
import { names, type Quota } from "./api";
import type { summarize, range, Data } from "./summary";

export const example = `<!doctype html><style>
body{margin:0;padding:22px;background:#112e2b;color:#b4f5d6;font:14px system-ui;border-radius:16px}
strong{display:block;color:white;font-size:38px;margin:8px 0}
</style>近期消耗<strong id="cost"></strong><div id="tokens"></div>
<script>
vibeUsage.onUpdate(({usage})=>{
document.querySelector('#cost').textContent='$'+usage.total.costUsd.toFixed(2)
document.querySelector('#tokens').textContent=usage.total.tokens.toLocaleString()+' tokens'
})
</script>`;

type Props = {
  scope: string;
  html: string;
  quotas: Quota[];
  period: string;
  stats: ReturnType<typeof summarize>;
  span: ReturnType<typeof range>;
  activity: Data["activity"];
  setPeriod: (s: string) => void;
  restore: () => void;
};
const periods: Record<string, string> = {
  today: "今天",
  "24h": "24H",
  "7d": "7D",
  "30d": "30D",
  "90d": "90D",
};
function snapshot({ stats, period, quotas, span, activity }: Props) {
  const [costUsd, tokens, cached] = stats.totals;
  const now = Date.now();
  const current = {
    id: Object.keys(periods).find((k) => periods[k] === period) ?? "custom",
    start: new Date(span.from),
    end: new Date(span.to),
    granularity: span.hourly ? "hour" : "day",
  };
  return {
    meta: { generatedAt: new Date() },
    app: { platform: "linux" },
    account: { linked: true },
    usage: {
      period: current,
      figures: "fresh",
      figuresPeriod: current,
      total: {
        costUsd,
        tokens,
        cached,
        input: stats.tokens[0],
        output: stats.tokens[1] + stats.tokens[2],
      },
      series: stats.points.map(([start, v], i) => ({
        start: new Date(start),
        end: new Date(stats.points[i + 1]?.[0] ?? span.to),
        costUsd: v[0],
        tokens: v[1],
        cached: v[2],
        input: v[4],
        output: v[5],
      })),
    },
    activity,
    quota: quotas.map((q) => ({
      provider: q.id === "claude" ? "claude-code" : q.id,
      name: names[q.id],
      plan: q.planLabel ?? null,
      read: {
        source: q.source,
        state: q.status,
        fetchedAt: q.fetchedAt,
        dataAsOf: q.dataAsOf ?? q.fetchedAt,
      },
      meters: q.meters.map((m) => ({
        id: m.label,
        label: m.label,
        resetsAt: m.resetsAt,
        utilization:
          (m.resetsAt && Date.parse(m.resetsAt) <= now) ||
          now - Date.parse(q.dataAsOf ?? q.fetchedAt) > 86400000
            ? null
            : m.utilization,
      })),
    })),
  };
}
export function Skin(props: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, size] = useState(200);
  const nonce =
    document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || "";
  const script = nonce ? 'nonce="' + nonce + '"' : "";
  const html = props.html.replace(/<script(?=[\s>])/gi, "<script " + script);
  const doc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src ${nonce ? "'nonce-" + nonce + "'" : "'unsafe-inline'"}; img-src data:; base-uri 'none'; form-action 'none'"><script ${script}>
 const callbacks=new Set(),pending=new Map()
 let seq=0
 const store=(name,key,value)=>new Promise(resolve=>{
 try{
 if(typeof key!=='string'||(name==='set'&&JSON.stringify(value)===undefined))throw Error()
 const id=++seq;pending.set(id,resolve)
 parent.postMessage({name,key,id,value:name==='set'?JSON.parse(JSON.stringify(value)):null},'*')
 }catch{resolve({ok:false,reason:'invalidArgs'})}
 })
 window.vibeUsage={storage:{get:key=>store("get",key),set:(key,value)=>store("set",key,value)},interfaceVersion:1,capabilities:['usage','activity','quota','meta','app','account','resizeHeight','useDefaultPanel','setPeriod'],data:null,onUpdate(fn){callbacks.add(fn);return ()=>callbacks.delete(fn)},async action(name,args={}){if(!['resizeHeight','useDefaultPanel','setPeriod'].includes(name))return {ok:false,reason:'unknownAction'};parent.postMessage({name,args},'*');return {ok:true}}}
 addEventListener('message',e=>{if(e.source!==parent)return;if(e.data.reply){pending.get(e.data.reply)?.(e.data.result);pending.delete(e.data.reply);return}vibeUsage.data=e.data;callbacks.forEach(fn=>{try{fn(e.data)}catch{}})})
 </script>${html}`;
  const send = () =>
    ref.current?.contentWindow?.postMessage(snapshot(props), "*");
  useEffect(() => {
    send();
    const keyPromise = crypto.subtle
      ?.digest("SHA-256", new TextEncoder().encode(props.html))
      .then(
        (buffer) =>
          "vul-skin-" +
          Array.from(new Uint8Array(buffer), (n) =>
            n.toString(16).padStart(2, "0"),
          ).join(""),
      );
    const receive = async (event: MessageEvent) => {
      if (!ref.current || event.source !== ref.current.contentWindow) return;
      const { name, args } = event.data ?? {};
      if (name === "get" || name === "set") {
        const { key, value, id } = event.data;
        const respond = (result: object) =>
          ref.current?.contentWindow?.postMessage({ reply: id, result }, "*");
        if (typeof key !== "string" || !props.scope)
          return respond({ ok: false, reason: "invalidArgs" });
        try {
          const storageKey = await keyPromise;
          if (!storageKey) return respond({ ok: false, reason: "unavailable" });
          const state = JSON.parse(localStorage.getItem(storageKey) ?? "null");
          const entries = Object.assign(
            Object.create(null),
            state?.scope === props.scope ? state.entries : {},
          );
          if (name === "get")
            return respond({ ok: true, value: entries[key] ?? null });
          if (value === null) delete entries[key];
          else entries[key] = value;
          if (new TextEncoder().encode(JSON.stringify(entries)).length > 65536)
            return respond({ ok: false, reason: "storageFull" });
          localStorage.setItem(
            storageKey,
            JSON.stringify({ scope: props.scope, entries }),
          );
          return respond({ ok: true });
        } catch {
          return respond({ ok: false, reason: "storageFull" });
        }
      }
      if (name === "resizeHeight" && Number.isFinite(args?.height))
        size(Math.max(150, Math.min(800, args.height)));
      if (name === "useDefaultPanel") props.restore();
      if (name === "setPeriod" && Object.hasOwn(periods, args?.id))
        props.setPeriod(periods[args.id]);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [props]);
  return (
    <iframe
      ref={ref}
      sandbox="allow-scripts"
      title="自定义皮肤"
      style={{ width: "100%", border: 0, height }}
      srcDoc={doc}
      onLoad={send}
    />
  );
}
