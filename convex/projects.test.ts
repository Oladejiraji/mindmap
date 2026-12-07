import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { setup } from "./test.helpers";

/*
 * A project's name. One started from the New project page is named from
 * the first message as a stand-in, then takes its first chat's title once
 * that's written, unless you've renamed it by then.
 */

describe("a project's name", () => {
  async function started(name?: string) {
    const { t, alice } = setup();
    const { projectId, chatId } = await alice.mutation(api.projects.create, { ...(name && { name }), autoNamed: true });
    const nameNow = async () => (await t.run((ctx) => ctx.db.get(projectId)))?.name;
    const titled = (title: string) => t.mutation(internal.nodes.setGeneratedTitle, { nodeId: chatId, title });
    return { alice, projectId, nameNow, titled };
  }

  test("a stand-in from the first message gives way to the chat's title", async () => {
    const { nameNow, titled } = await started("Here's my resume");
    expect(await nameNow()).toBe("Here's my resume");
    await titled("Tailor Resume for LumiMeds");
    expect(await nameNow()).toBe("Tailor Resume for LumiMeds");
  });

  test("a message with nothing but a link starts untitled, then takes the chat's title", async () => {
    const { nameNow, titled } = await started();
    expect(await nameNow()).toBe("Untitled");
    await titled("Resume Review");
    expect(await nameNow()).toBe("Resume Review");
  });

  test("renamed before the chat's titled, it keeps your name", async () => {
    const { alice, projectId, nameNow, titled } = await started("Here's my resume");
    await alice.mutation(api.projects.rename, { projectId, name: "Job hunt" });
    await titled("Tailor Resume for LumiMeds");
    expect(await nameNow()).toBe("Job hunt");
  });

  test("a project named on purpose keeps its name", async () => {
    const { t, alice } = setup();
    const { projectId, chatId } = await alice.mutation(api.projects.create, { name: "Quiet" });
    await t.mutation(internal.nodes.setGeneratedTitle, { nodeId: chatId, title: "Something Else" });
    expect((await t.run((ctx) => ctx.db.get(projectId)))?.name).toBe("Quiet");
  });
});
