import { describe, expect, test } from "vitest";
import { collectCommands } from "./registry";
import type { Command, CommandSource } from "./types";

const command = (id: string): Command => ({ id, title: id, run: () => {} });
const source = (scope: CommandSource["scope"], ...ids: string[]): CommandSource => ({
  scope,
  getCommands: () => ids.map(command),
});

describe("collectCommands", () => {
  test("lists the most specific scope first, whatever order they were added in", () => {
    const commands = collectCommands([source("global", "home"), source("canvas", "tidy"), source("node", "copy")]);
    expect(commands.map((c) => c.id)).toEqual(["copy", "tidy", "home"]);
  });

  test("lists a command added twice once, where it's most specific", () => {
    const commands = collectCommands([source("global", "new"), source("page", "new", "recent")]);
    expect(commands.map((c) => c.id)).toEqual(["new", "recent"]);
  });

  test("reads each source's commands when collected", () => {
    let ids = ["a"];
    const live: CommandSource = { scope: "canvas", getCommands: () => ids.map(command) };
    expect(collectCommands([live]).map((c) => c.id)).toEqual(["a"]);
    ids = ["b"];
    expect(collectCommands([live]).map((c) => c.id)).toEqual(["b"]);
  });
});
