import { describe, expect, test } from "vitest";
import { cachedMessages } from "./llm";

const CACHE = { anthropic: { cacheControl: { type: "ephemeral" } } };

describe("cachedMessages", () => {
  test("caches the system prompt and the thread up to the latest message", () => {
    const messages = cachedMessages({
      system: "Instructions and upstream",
      files: [],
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
      files: [],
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

  test("upstream images and PDFs go before the thread, labelled, with a cache point after the last", () => {
    const messages = cachedMessages({
      system: "S",
      files: [
        { handle: "n1", title: "Mockup", type: "image", url: "https://files.example/a.png", mediaType: "image/png" },
        { handle: "n2", title: "Brief", type: "pdf", url: "https://files.example/b.pdf", mediaType: "application/pdf" },
      ],
      messages: [{ role: "user", content: "Q" }],
      current: "",
    });
    expect(messages[1]).toEqual({
      role: "user",
      content: [
        { type: "text", text: 'n1: image "Mockup"' },
        { type: "image", image: new URL("https://files.example/a.png"), mediaType: "image/png" },
        { type: "text", text: 'n2: pdf "Brief"' },
        {
          type: "file",
          data: new URL("https://files.example/b.pdf"),
          mediaType: "application/pdf",
          filename: "Brief",
          providerOptions: CACHE,
        },
      ],
    });
    expect(messages).toHaveLength(3);
  });
});
