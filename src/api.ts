import { invoke } from "@tauri-apps/api/core";
export const call = <T = boolean>(action: string, payload: unknown = null) =>
  invoke<T>("desktop", { action, payload });
export const stamp = (v: string | number) =>
  new Date(v).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export type Quota = {
  id: string;
  planLabel?: string;
  resetCreditsCount?: number;
  refreshing?: boolean;
  liveFailed?: boolean;
  extraUsage?: {
    enabled: boolean;
    spend: number;
    limit: number;
    utilization: number | null;
  } | null;
  fetchedAt: string;
  dataAsOf?: string;
  status: string;
  source: string;
  message?: string;
  pauseReason?: string;
  signIn?: "required" | "expired";
  emptyReason?: string;
  failureReason?: string;
  httpStatus?: number;
  meters: {
    id?: string;
    windowSeconds?: number;
    breakdown?: { label: string; utilization: number }[];
    label: string;
    utilization: number;
    resetsAt?: string;
  }[];
};
export type Status = {
  scope: string;
  project?: boolean;
  region?: string;
  linked: boolean;
  external: boolean;
  managed: boolean;
  enabled: boolean;
  version: string;
  server: string;
  node: string;
  update: string;
  check?: number;
  claude?: Quota;
  hasClaude: boolean;
  products: { id: string; detected: boolean }[];
  history: {
    endedAt: string;
    result: string;
    cliVersion: string;
    durationMs: number;
  }[];
};
export const names: Record<string, string> = {
  codex: "Codex",
  claude: "Claude",
  cursor: "Cursor",
  grok: "Grok",
  "kimi-code": "Kimi Code",
  zcode: "ZCode",
  "opencode-go": "OpenCode Go",
  antigravity: "Antigravity",
};
export function preference<T>(key: string, initial: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? initial;
  } catch {
    return initial;
  }
}
