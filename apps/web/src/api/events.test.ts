import { describe, expect, it } from "vitest";
import { SequenceTracker } from "./events";

describe("SequenceTracker", () => {
  it("drops duplicates and stale sequences, tracks resume point", () => {
    const t = new SequenceTracker();
    expect(t.accept({ type: "a", event_id: "1", entity_id: "c", sequence: 1 })).toBe(true);
    expect(t.accept({ type: "a", event_id: "1", entity_id: "c", sequence: 1 })).toBe(false);
    expect(t.accept({ type: "a", event_id: "2", entity_id: "c", sequence: 3 })).toBe(true);
    expect(t.accept({ type: "a", event_id: "3", entity_id: "c", sequence: 2 })).toBe(false);
    expect(t.accept({ type: "dialogue.message" })).toBe(true); // ephemeral events have no sequence
    expect(t.after("c")).toBe(3);
  });
});
