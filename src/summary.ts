export type WindowQuota = { minutes: number; remaining: number; reset: number };
export type Local = {
  quota: { at: string; windows: WindowQuota[] } | null;
  sync: string | null;
  ok: boolean;
  version: string | null;
};

export function available(at: string, w: WindowQuota, now: number) {
  const age = now - Date.parse(at);
  return age >= 0 && age < 86400000 && w.reset * 1000 > now;
}

export function parseSummary(raw: string) {
  if (raw.includes("暂无数据。")) return null;
  const match = raw.match(
    /\*\*总览\*\*:\s*\$([\d.]+) · (\S+) tokens · (\d+) sessions · ([\d.]+)h active/,
  );
  if (!match) throw Error("无法识别当前 CLI 的用量格式，请检查版本。");
  const [, cost, tokens, sessions, hours] = match;
  const tools =
    raw
      .split("## 按工具")[1]
      ?.split("##")[0]
      .split("\n")
      .flatMap((line) => {
        const parts = line.split("|").map((x) => x.trim());
        if (
          parts.length !== 6 ||
          !parts[2].startsWith("$") ||
          !/^\d+%$/.test(parts[4])
        )
          return [];
        return [
          {
            name: parts[1],
            cost: parts[2],
            tokens: parts[3],
            share: parseInt(parts[4]),
          },
        ];
      }) ?? [];
  return { cost, tokens, sessions, hours, tools };
}
