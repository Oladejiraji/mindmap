# Mindmap — Roadmap

Where the product goes next, after the canvas-graph pivot. What it is today is in [SPEC.md](./SPEC.md); how the canvas works is in [canvas-graph.md](./canvas-graph.md).

## The bet

We need to catch up to other AI chat and agent apps on the basics: tools, models, connectors. We win on the canvas and the experience around it. Others put AI in a chat that sits on a canvas; ours works on the canvas itself, with every change visible and reviewable. Catch-up work is worth doing quickly and plainly; edge work is where the care goes.

## Order

Each phase leans on the one before. Rough, not dated.

| Phase | What | Why now |
| --- | --- | --- |
| 1 | **The tool loop** and its steps in the chat | Web search, MCP, connectors and agent runs all need it |
| 2 | **Choice of model and BYOK** | Small; unlocks costly features without us paying; catches up |
| 3 | **Ask the canvas**, and more kinds of change | The first feature clearly ours, built on suggestions that already work |
| 4 | **Drop anything to make a node:** images, PDFs, links | The canvas feels alive, and the agent gets better context |
| 5 | **Mindmap as an MCP server**, then MCP and connectors in chat | The engineering angle: the canvas as your coding agent's context |
| 6 | **Collaboration** in layers: sharing and presence, then editing together | Big; the single-person experience comes first |

Hardening and product polish run alongside, not as phases.

---

## Chat: catching up

The chat answers well but can't do anything else. Every agentic app now has these.

- **The tool loop.** The model calls a tool, sees the result, carries on, several steps per reply. Each step shows in the reply's one-line steps ("Searching the web…", "Reading github.com/…"), and opens to the full list when it's done, as reading does today.
- **Web search and fetch.** Anthropic's server tools. Held back on cost so far; with BYOK the user's key pays.
- **Choice of model and BYOK.** A model per chat, from Claude and others (directly, or through OpenRouter), and the user's own API keys. Using an existing Claude or ChatGPT subscription only works from a desktop app driving their CLI (Slashspace does this); for a web app, BYOK is the route.
- **@-mentions, and dragging a node into the composer.** Connecting by typing; faster than drawing a line. Planned since before the pivot.
- **Branch from a reply.** A new chat connected from this one, starting from that reply. The button is in the code, not wired.
- **"/" to jump to the composer**, in a chat in focus. The hook exists (`use-slash-to-focus`), unused since the side panel went.
- **What a chat reads, visible and adjustable.** The deferred context row: the connected nodes it reads, with a toggle each, and how much of its context they take.

## The agentic canvas: our edge

Where nobody else is. Builds on suggestions (canvas ops, reviewed per change, previewed as ghosts).

- **Ask the canvas.** Select nodes, ⌘K, type what you want ("compare these", "turn this into a plan"); the answer lands as a change set on the canvas, not a chat reply.
- **Agent runs you can watch.** A multi-step task shows its nodes appearing as it works. Two modes on the same data: review each step (suggestions today), or send it off and let it apply as it goes, with undo. Which mode, when, is the open UX question from the design.
- **More kinds of change.** Move, arrange, delete, group: the AI can tidy and restructure, not only add. Each is a new op kind, nothing else changes.
- **Sub-agents as chats.** Fan a task out into several connected chats, then gather what they found into one document.
- **AI for every node.** "Edit with AI" on a document (any node can already have a thread; it needs a view), then images and the rest.
- **"Produced by" links (idea, parked).** A chat → document link meaning "written from here", with the chat reading and editing its direct outputs. Slashspace has no equivalent. Worth it if showing where things came from matters.

## Canvas

- **More node types:** images and PDFs (step 5 of the design, deferred), then links (a fetched page), video transcripts, code. The Anthropic provider takes image and PDF URLs, so files needn't pass through our actions.
- **Drop or paste anything** and it becomes a node. Several at once make a stacked group.
- **Selecting and grouping, rethought.** Shift-click then ⌘G works but isn't right.
- **Large canvases.** Lighter stand-ins for cards off screen or zoomed far out; better ways to move around.
- **Large upstream.** When a chat reads more than fits, decide what goes (the farthest nodes are dropped today, and the model is told).

## Integrations

- **Mindmap as an MCP server.** Claude Code, Cursor and others read a project's canvas (decisions, specs, documents) and write results back as documents. The strongest fit for engineering teams: the canvas becomes the context layer for their coding agent.
- **MCP and connectors in chat.** Tools from MCP servers the user adds; first-party connectors for GitHub, Linear, Notion. Needs the tool loop.
- **Live connector nodes.** A Linear issue or a GitHub PR as a node that stays in sync, and feeds whatever reads it.

## Collaboration

Back on the board. Organizations, memberships and invitations exist in the backend; access already goes through one check (`canOpen` in `convex/lib/access.ts`).

- **Shared projects** within an organization, with roles.
- **Presence:** who's on the canvas, their cursor and selection. Cheap on Convex.
- **Editing a document together.** Collaborative Tiptap editing (Convex's prosemirror-sync, or Tiptap's own); the hard part.
- **Comments** on nodes.
- **Switching accounts** (Better Auth's multi-session).

## Product experience

- **Copy that describes the canvas.** Get started and the onboarding tour still talk about branches; the tour promises a model picker that doesn't exist yet.
- **Empty states and templates** to start a canvas from.
- **Search over conversations**, not only titles and documents.

## Hardening, alongside

- **A security review** of the whole app.
- **Rate limits** checked against real use (the numbers are guesses).
- **Bounded reads.** Lists cap at fixed sizes (500 messages, 2000 nodes); paginate where a long chat or big canvas could hit them.
- **Render cost.** Big conversations re-render more than they need to.
- **Frontend tests**, once the frontend settles. The backend is tested throughout.
