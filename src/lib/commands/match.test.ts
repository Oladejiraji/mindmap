import { describe, expect, test } from "vitest";
import { matchCommands } from "./match";
import type { Command } from "./types";

const command = (title: string, keywords?: string[]): Command => ({ id: title, title, keywords, run: () => {} });
const titles = (commands: Command[]) => commands.map((c) => c.title);

const COMMANDS = [
  command("Add branch"),
  command("Download project", ["export", "markdown"]),
  command("Tidy up", ["layout"]),
  command("Go to Home"),
  command("Copy as markdown", ["export"]),
];

describe("matchCommands", () => {
  test("with nothing typed, keeps every command in order", () => {
    expect(titles(matchCommands(COMMANDS, "  "))).toEqual(titles(COMMANDS));
  });

  test("a title starting with the query beats a word in a title", () => {
    expect(titles(matchCommands([command("Go to Home"), command("Home")], "ho"))).toEqual(["Home", "Go to Home"]);
  });

  test("finds commands by their keywords, after title matches", () => {
    expect(titles(matchCommands(COMMANDS, "mark"))).toEqual(["Copy as markdown", "Download project"]);
    expect(titles(matchCommands(COMMANDS, "export"))).toEqual(["Download project", "Copy as markdown"]);
  });

  test("every typed word has to match", () => {
    expect(titles(matchCommands(COMMANDS, "download proj"))).toEqual(["Download project"]);
    expect(titles(matchCommands(COMMANDS, "download branch"))).toEqual([]);
  });

  test("ignores case", () => {
    expect(titles(matchCommands(COMMANDS, "TIDY"))).toEqual(["Tidy up"]);
  });
});
