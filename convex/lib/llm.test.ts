import { describe, expect, test } from "vitest";
import { cachedMessages } from "./llm";

const CACHE = { anthropic: { cacheControl: { type: "ephemeral" } } };

describe("cachedMessages", () => {
  test("caches the system prompt and the thread up to the latest message", () => {
    const messages = cachedMessages({
      system: "Instructions and upstream",
      messages: [
        { role: "user", content: "First" },
        { role: "assistant", content: "Reply" },
        { role: "user", content: "Second" },
      ],
      current: "",
    });
    expect(messages).toEqual([
      { role: "system", content: "Instructions and upstream", providerOptions: CACHE },
      { role: "user", content: "First" },
      { role: "assistant", content: "Reply" },
      { role: "user", content: [{ type: "text", text: "Second", providerOptions: CACHE }] },
    ]);
  });

  test("what changes between replies goes after the cache point, uncached", () => {
    const messages = cachedMessages({
      system: "S",
      messages: [{ role: "user", content: "Q" }],
      current: "<current>now</current>",
    });
    expect(messages.at(-1)).toEqual({
      role: "user",
      content: [
        { type: "text", text: "Q", providerOptions: CACHE },
        { type: "text", text: "<current>now</current>" },
      ],
    });
  });
});
