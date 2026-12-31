import type { Quota } from "./api";

// Keep pending reads independent of panel visibility. A new account or
// credential configuration gets its own reader, including its own cooldown.
export class QuotaReads {
  private pending = new Map<string, Promise<Quota>>();
  private recent = new Map<string, { at: number; value: Quota }>();

  read(id: string, manual: boolean, fetch: () => Promise<Quota>) {
    const active = this.pending.get(id);
    if (active) return active;
    const last = this.recent.get(id);
    if (!manual && last && Date.now() - last.at < 60_000)
      return Promise.resolve(last.value);

    const task = fetch()
      .then((value) => {
        this.recent.set(id, { at: Date.now(), value });
        return value;
      })
      .finally(() => this.pending.delete(id));
    this.pending.set(id, task);
    return task;
  }
}
