import {
  appendIssue,
  type Issue,
  SkinIssues,
  previewScript,
  navigationGuard,
} from "./SkinIssues";
import { capabilities, skinActions, skinSize } from "./packages";
import { cnyPerUsd } from "./summary";
import { alertFor, skinReadState } from "./pace";
import { useLayoutEffect, useEffect, useRef, useState, useMemo } from "react";
import { call, names, type Quota } from "./api";
import {
  skinData,
  parseSelection,
  type Filters,
  type summarize,
  type range,
  type Data,
} from "./summary";

export const example = `<!doctype html><style>
body{margin:0;padding:22px;background:#112e2b;color:#b4f5d6;font:14px system-ui;border-radius:16px}
strong{display:block;color:white;font-size:38px;margin:8px 0}
</style>近期消耗<strong id="cost"></strong><div id="tokens"></div>
<script>
vibeUsage.onUpdate(({usage})=>{
document.querySelector('#cost').textContent=usage.total ? '$'+usage.total.costUsd.toFixed(2) : '—'
document.querySelector('#tokens').textContent=usage.total ? usage.total.tokens.toLocaleString()+' tokens' : '—'
})
</script>`;

type Props = {
  scope: string;
  data: Data;
  filters: Filters;
  change: (f: Filters) => void;
  setDates: (d: string[]) => void;
  preview: boolean;
  used: boolean;
  sync?: object;
  onAction?: (name: string, args: Record<string, string>) => boolean;
  html: string;
  quotas: Quota[];
  period: string;
  requested: { period: string; span: ReturnType<typeof range> };
  loading: boolean;
  failed: boolean;
  figures: "fresh" | "stale" | "none";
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
const cooldown = new Map<string, number>();
function snapshot({
  stats,
  requested,
  loading,
  failed,
  figures,
  period,
  quotas,
  span,
  activity,
  data,
  filters,
  used,
  sync,
}: Props) {
  const [costUsd, tokens, cached] = stats.totals;
  const now = Date.now();
  const describe = (period: string, span: Props["span"]) => ({
    id: Object.keys(periods).find((k) => periods[k] === period) ?? "custom",
    start: new Date(span.from),
    end: new Date(Math.min(span.to + 1, now)),
    granularity: span.hourly
      ? "hour"
      : span.to - span.from >= 60 * 86400000
        ? "week"
        : "day",
  });
  return {
    meta: {
      generatedAt: new Date(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      appearance: getComputedStyle(document.documentElement).colorScheme,
      quotaDisplayMode: used ? "used" : "remaining",
      cnyPerUsd,
      appVersion: "0.5.0",
    },
    sync: sync ?? { state: "idle", lastSuccessAt: null },
    app: { platform: "linux", updateAvailable: false, updateVersion: null },
    account: { linked: true },
    usage: {
      period: describe(requested.period, requested.span),
      ...skinData(data, filters, stats),
      loading,
      error: failed ? "readFailed" : null,
      figures,
      figuresPeriod: figures === "none" ? null : describe(period, span),
      total:
        figures === "none"
          ? null
          : {
              costUsd,
              tokens,
              cached,
              input: stats.tokens[0],
              output: stats.tokens[1] + stats.tokens[2],
            },
      series: !stats.groups.get("source")?.size
        ? []
        : stats.points.map(([start, v], i) => ({
            start: new Date(Math.max(start, span.from)),
            end: new Date(stats.points[i + 1]?.[0] ?? span.to),
            costUsd: v[0],
            tokens: v[1],
            cached: v[2],
            input: v[4],
            output: v[5],
          })),
    },
    activity: {
      available: !!activity,
      loading,
      activeSeconds: activity?.activeSeconds ?? null,
      workSeconds: activity?.workSeconds ?? null,
      parallel: activity?.parallel ?? null,
      since: activity?.since ?? null,
      series: stats.points.map(([t, v], i) => {
        const end = stats.points[i + 1]?.[0] ?? span.to;
        const known =
          activity && (!activity.since || Date.parse(activity.since) < end);
        return {
          start: new Date(Math.max(span.from, t)),
          end: new Date(end),
          activeSeconds: known ? v[3] : null,
          workSeconds: known ? v[6] : null,
        };
      }),
    },
    quota: quotas.map((q) => {
      const all = q.meters
        .filter((m) => m.id !== "on-demand")
        .map((m) => {
          const reset = Date.parse(m.resetsAt ?? "");
          const seconds =
            m.windowSeconds ??
            (
              { "5h": 18000, "7d": 604800, "1d": 86400 } as Record<
                string,
                number
              >
            )[m.label] ??
            null;
          const expired =
            reset <= now ||
            now - Date.parse(q.dataAsOf ?? q.fetchedAt) > 86400000;
          return {
            id: m.id ?? m.label,
            label: m.label,
            utilization: expired ? null : m.utilization,
            resetsAt: m.resetsAt ?? null,
            windowSeconds: seconds,
            expectedUtilization:
              !expired && seconds && Number.isFinite(reset)
                ? Math.min(100, Math.max(0, 100 - (reset - now) / seconds / 10))
                : null,
            breakdown: m.breakdown ?? [],
          };
        });
      const peak = all
        .filter((m) => m.utilization !== null)
        .sort((a, b) => Number(b.utilization) - Number(a.utilization))[0];
      return {
        provider: q.id === "claude" ? "claude-code" : q.id,
        name: names[q.id],
        plan: q.planLabel ?? null,
        read: {
          reason: q.pauseReason ?? q.emptyReason ?? q.failureReason ?? null,
          refreshing: q.refreshing ?? false,
          source:
            q.source === "local"
              ? q.id === "codex"
                ? "localLog"
                : "cache"
              : q.source || null,
          state: skinReadState(q),
          fetchedAt: q.fetchedAt || null,
          dataAsOf: q.dataAsOf || q.fetchedAt || null,
        },
        tightestMeterId: peak?.id ?? null,
        alert: (({ tone, comment }) => ({ tone, comment }))(alertFor(q, now)),
        meters: all.filter(
          (m) => q.id !== "claude" || ["5h", "7d"].includes(m.label),
        ),
        modelMeters:
          q.id === "claude"
            ? all.filter((m) => !["5h", "7d"].includes(m.label))
            : [],
        extraUsage:
          q.extraUsage ??
          (q.meters.some((m) => m.id === "on-demand")
            ? {
                enabled: true,
                spend: null,
                limit: null,
                utilization: q.meters.find((m) => m.id === "on-demand")
                  ?.utilization,
              }
            : null),
      };
    }),
  };
}
// srcdoc has an opaque origin. Resolve only these shipped faces, keeping
// font-src data: in the sandbox and the editable HTML free of binary data.
const bundledFaces = [
  "SchibstedGrotesk-Regular",
  "SchibstedGrotesk-Medium",
  "JetBrainsMono-Light",
  "JetBrainsMono-Regular",
];
let fontData: Promise<string[]> | undefined;
function fonts() {
  return (fontData ??= Promise.all(
    bundledFaces.map(async (face) => {
      const response = await fetch("/fonts/" + face + ".ttf");
      if (!response.ok) throw Error();
      const blob = new Blob([await response.arrayBuffer()], {
        type: "font/ttf",
      });
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    }),
  ));
}
export function Skin(props: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const initial = skinSize(props.html);
  const [height, size] = useState(initial.height);
  useEffect(() => {
    size(skinSize(props.html).height);
  }, [props.html]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const issueHeight = issues.length ? 42 + Math.min(3, issues.length) * 54 : 0;
  const reportIssue = (issue: Issue) =>
    setIssues((list) => appendIssue(list, issue));
  const visibleHeight = Math.min(
    Math.max(80, Math.ceil(height)),
    Math.max(80, screen.availHeight - 96 - issueHeight),
  );
  useEffect(() => {
    void call("fit", {
      width: initial.width,
      height: visibleHeight + (props.preview ? issueHeight : 32),
      skin: true,
    }).catch(() => {});
  }, [initial.width, visibleHeight, props.preview, issueHeight]);
  useEffect(
    () => () => {
      if (!props.preview)
        void call("fit", { width: 520, height: 606 }).catch(() => {});
    },
    [props.preview],
  );
  const nonce =
    document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || "";
  const script = nonce ? 'nonce="' + nonce + '"' : "";
  const needsFonts = props.html.includes(
    'url("fonts/SchibstedGrotesk-Regular.ttf")',
  );
  const [faces, setFaces] = useState<string[]>();
  useEffect(() => {
    if (needsFonts) void fonts().then(setFaces, () => setFaces([]));
  }, [needsFonts]);
  const html = useMemo(() => {
    let text = props.html.replace(/<script(?=[\s>])/gi, "<script " + script);
    if (needsFonts)
      faces?.forEach((url, i) => {
        text = text.replace(
          'url("fonts/' + bundledFaces[i] + '.ttf")',
          'url("' + url + '")',
        );
      });
    return text;
  }, [props.html, script, faces, needsFonts]);
  // Bind data and replies to the document that booted our bridge. A later
  // iframe navigation keeps the WindowProxy, but cannot inherit its port.
  const bridgeId = useMemo(() => crypto.randomUUID(), [html]);
  const port = useRef<MessagePort | null>(null);
  const prefix = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src ${nonce ? "'nonce-" + nonce + "'" : "'unsafe-inline'"}; font-src data:; img-src data:; base-uri 'none'; form-action 'none'"><script ${script}>
 (()=>{
 ${props.preview ? previewScript : ""}
 ${navigationGuard}
 const {port1,port2}=new MessageChannel();
 parent.postMessage({bridge:${JSON.stringify(bridgeId)}},"*",[port2]);
 const callbacks=new Set(),pending=new Map()
 let seq=0
 const store=(name,key,value)=>new Promise(resolve=>{
 try{
 if(typeof key!=='string'||(name==='set'&&JSON.stringify(value)===undefined))throw Error()
 const id=++seq;pending.set(id,resolve)
 port1.postMessage({name,key,id,value:name==='set'?JSON.parse(JSON.stringify(value)):null})
 }catch{resolve({ok:false,reason:'invalidArgs'})}
 })
 const actions=${JSON.stringify(skinActions)}
 window.vibeUsage={storage:{get:key=>store("get",key),set:(key,value)=>store("set",key,value)},interfaceVersion:1,capabilities:${JSON.stringify(capabilities)},data:null,onUpdate(fn){callbacks.add(fn);return ()=>callbacks.delete(fn)},action(name,args={}){
 if(!actions.includes(name))return Promise.resolve({ok:false,reason:'unknownAction'})
 return new Promise(resolve=>{const id=++seq;pending.set(id,resolve);try{port1.postMessage({name,args,id})}catch{pending.delete(id);resolve({ok:false,reason:'invalidArgs'})}})
 }}
 port1.onmessage=e=>{if(e.data.reply){pending.get(e.data.reply)?.(e.data.result);pending.delete(e.data.reply);return}vibeUsage.data=e.data;callbacks.forEach(fn=>{try{fn(e.data)}catch(error){if(typeof report==="function")report("script",error?.message)}})}
 })();
 </script>`;
  const doc = prefix + html;
  const deadline = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!props.preview || !ref.current) return;
    setIssues([]);
    const offset = prefix.split("\n").length - 1;
    const lines = html.split(/\r\n?|\n/).length;
    const receive = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || e.data?.skinIssue !== true)
        return;
      const { kind, detail, line } = e.data;
      if (
        !["script", "navigation", "load", "policy"].includes(kind) ||
        typeof detail !== "string"
      )
        return;
      reportIssue({
        kind,
        detail: detail.slice(0, 4096),
        line:
          Number.isSafeInteger(line) && line > offset && line <= offset + lines
            ? line - offset
            : undefined,
      });
    };
    window.addEventListener("message", receive);
    deadline.current = window.setTimeout(
      () => reportIssue({ kind: "timeout", detail: "3 秒内未完成加载" }),
      3000,
    );
    return () => {
      window.clearTimeout(deadline.current);
      window.removeEventListener("message", receive);
    };
  }, [props.preview, html, prefix]);
  const send = () =>
    port.current?.postMessage(JSON.parse(JSON.stringify(snapshot(props))));
  const handle = useRef<(event: MessageEvent) => void>(() => {});
  const refresh = useRef(send);
  useEffect(() => {
    if (!props.preview) return;
    const tick = window.setInterval(() => refresh.current(), 30000);
    return () => window.clearInterval(tick);
  }, [props.preview]);
  useLayoutEffect(() => {
    const connect = (event: MessageEvent) => {
      if (
        port.current ||
        event.source !== ref.current?.contentWindow ||
        event.data?.bridge !== bridgeId ||
        !event.ports[0]
      )
        return;
      port.current = event.ports[0];
      port.current.onmessage = (e) => handle.current(e);
      refresh.current();
    };
    window.addEventListener("message", connect);
    return () => {
      window.removeEventListener("message", connect);
      port.current?.close();
      port.current = null;
    };
  }, [bridgeId]);
  useLayoutEffect(() => {
    refresh.current = send;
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
      const sender = port.current;
      if (!sender || event.target !== sender) return;
      const { name, args } = event.data ?? {};
      if (name === "get" || name === "set") {
        const { key, value, id } = event.data;
        const respond = (result: object) =>
          sender.postMessage({ reply: id, result });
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
          if (props.preview)
            return respond({ ok: false, reason: "unavailable" });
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
      const reply = (reason?: string) =>
        sender.postMessage({
          reply: event.data.id,
          result: reason ? { ok: false, reason } : { ok: true },
        });
      if (!args || typeof args !== "object" || Array.isArray(args))
        return reply("invalidArgs");
      if (name === "resizeHeight") {
        if (!Number.isFinite(args.height)) return reply("invalidArgs");
        size(Math.max(200, Math.round(args.height)));
        return reply();
      }
      if (props.preview && skinActions.includes(name))
        reportIssue({ kind: "action", detail: name });
      if (props.preview || document.hidden) return reply("unavailable");
      if (name === "useDefaultPanel") {
        reply();
        props.restore();
        return;
      }
      if (
        !navigator.userActivation?.isActive ||
        document.activeElement !== ref.current
      )
        return reply("needsUserActivation");
      if (name === "setPeriod") {
        if (args.id === "custom") {
          const dates = [args.from, args.to];
          if (
            dates.some(
              (d) =>
                typeof d !== "string" ||
                !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
                !Number.isFinite(Date.parse(d)) ||
                new Date(d).toISOString().slice(0, 10) !== d ||
                new Date(d + "T00:00:00").getTime() > Date.now(),
            ) ||
            args.from > args.to
          )
            return reply("invalidArgs");
          props.setDates(
            dates.map((d) => (d < "2023-01-01" ? "2023-01-01" : d)),
          );
          props.setPeriod("自定义");
        } else if (Object.hasOwn(periods, args.id))
          props.setPeriod(periods[args.id]);
        else return reply("invalidArgs");
        return reply();
      }
      if (name === "setFilters") {
        const next = parseSelection(props.data, props.filters, args);
        if (!next) return reply("invalidArgs");
        if (JSON.stringify(next) !== JSON.stringify(props.filters))
          props.change(next);
        return reply();
      }
      if (name === "checkForUpdates") return reply("unavailable");
      if (name === "openWeb" && !["dashboard", "leaderboard"].includes(args.id))
        return reply("invalidArgs");
      if (
        name === "openSettings" &&
        args.page &&
        ![
          "general",
          "appearance",
          "skins",
          "quotas",
          "sources",
          "sync",
          "directories",
          "about",
        ].includes(args.page)
      )
        return reply("invalidArgs");
      if (
        name === "refreshQuotas" &&
        (!props.quotas.length ||
          (args.provider &&
            !props.quotas.some(
              (q) =>
                (q.id === "claude" ? "claude-code" : q.id) === args.provider,
            )))
      )
        return reply("unavailable");
      const limited = name === "refreshQuotas" || name === "syncUsage";
      const keys =
        name === "refreshQuotas"
          ? args.provider
            ? [args.provider]
            : props.quotas.map((q) =>
                q.id === "claude" ? "claude-code" : q.id,
              )
          : [name];
      if (
        limited &&
        keys.some((key) => Date.now() - (cooldown.get(key) ?? 0) < 15000)
      )
        return reply("cooldown");
      if (!props.onAction?.(name, args))
        return reply(limited ? "cooldown" : "unavailable");
      if (limited) keys.forEach((key) => cooldown.set(key, Date.now()));
      reply();
    };
    handle.current = receive;
  }, [props]);
  if (needsFonts && !faces) return <div role="status">加载皮肤…</div>;
  return (
    <>
      <iframe
        key={props.html}
        ref={ref}
        sandbox="allow-scripts"
        title="自定义皮肤"
        style={{
          display: "block",
          width: "100%",
          border: 0,
          height: visibleHeight,
        }}
        srcDoc={doc}
        onLoad={() => {
          window.clearTimeout(deadline.current);
          send();
        }}
      />
      {issueHeight > 0 && <SkinIssues items={issues} height={issueHeight} />}
    </>
  );
}
