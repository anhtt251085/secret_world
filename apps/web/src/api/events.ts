/**
 * Realtime stream with resume-by-sequence. Durable events carry a per-entity `sequence`; on
 * reconnect we ask for everything after the last one we saw, and drop duplicates.
 */
export interface ServerEvent {
  event_id?: string;
  type: string;
  entity_id?: string;
  sequence?: number | null;
  occurred_at?: string;
  payload?: Record<string, unknown>;
}

export class SequenceTracker {
  private last = new Map<string, number>();
  private seenIds = new Set<string>();

  /** Returns true if the event is new and should be applied. */
  accept(ev: ServerEvent): boolean {
    if (ev.event_id) {
      if (this.seenIds.has(ev.event_id)) return false;
      this.seenIds.add(ev.event_id);
      if (this.seenIds.size > 2000) this.seenIds = new Set([...this.seenIds].slice(-1000));
    }
    if (ev.entity_id && typeof ev.sequence === "number") {
      const prev = this.last.get(ev.entity_id) ?? 0;
      if (ev.sequence <= prev) return false;
      this.last.set(ev.entity_id, ev.sequence);
    }
    return true;
  }

  after(entityId: string): number {
    return this.last.get(entityId) ?? 0;
  }
}

export function connectEvents(
  url: (after: number) => string,
  entityId: string,
  onEvent: (ev: ServerEvent) => void,
  opts: { heartbeatMs?: number } = {},
): () => void {
  const tracker = new SequenceTracker();
  let ws: WebSocket | null = null;
  let stopped = false;
  let retry = 0;
  let hb: ReturnType<typeof setInterval> | undefined;

  const open = () => {
    ws = new WebSocket(url(tracker.after(entityId)));
    ws.onopen = () => {
      retry = 0;
      hb = setInterval(() => ws?.send(JSON.stringify({ type: "heartbeat" })), opts.heartbeatMs ?? 15000);
    };
    ws.onmessage = (m) => {
      const ev = JSON.parse(m.data) as ServerEvent;
      if (tracker.accept(ev)) onEvent(ev);
    };
    ws.onclose = () => {
      clearInterval(hb);
      if (!stopped) setTimeout(open, Math.min(30000, 500 * 2 ** retry++));
    };
  };
  open();
  return () => {
    stopped = true;
    clearInterval(hb);
    ws?.close();
  };
}
