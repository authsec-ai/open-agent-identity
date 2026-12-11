import { describe, expect, it } from "vitest";

import type { AIMessage } from "@/app/api/playgroundApi";

import { answerUnansweredCalls } from "./useNotesAgent";

const call = (id: string) => ({ id, type: "function" as const, function: { name: "list_notes", arguments: "{}" } });

describe("answerUnansweredCalls", () => {
  it("answers the calls a stop left without a result", () => {
    const msgs: AIMessage[] = [
      { role: "user", content: "hi" },
      { role: "assistant", content: "", tool_calls: [call("a"), call("b")] },
      { role: "tool", tool_call_id: "a", content: "[]" },
    ];
    const out = answerUnansweredCalls(msgs);
    expect(out).toHaveLength(4);
    expect(out[3]).toMatchObject({ role: "tool", tool_call_id: "b" });
  });

  it("answers every call when none ran", () => {
    const out = answerUnansweredCalls([{ role: "assistant", content: "", tool_calls: [call("a"), call("b")] }]);
    expect(out.slice(1).map((m) => m.tool_call_id)).toEqual(["a", "b"]);
  });

  it("leaves a complete conversation alone", () => {
    const msgs: AIMessage[] = [
      { role: "assistant", content: "", tool_calls: [call("a")] },
      { role: "tool", tool_call_id: "a", content: "[]" },
      { role: "assistant", content: "done" },
    ];
    expect(answerUnansweredCalls(msgs)).toBe(msgs);
  });
});
