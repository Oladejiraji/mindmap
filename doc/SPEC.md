# Mindmap — Product Spec

A free-form canvas for thinking with AI. Everything is a node on the canvas: chats, documents, and later anything. You connect nodes to decide what the AI reads, and the AI works on the canvas itself, suggesting new nodes, connections and edits that you accept or skip.

This is the single source of truth for product direction. The design behind it (data model, rules, order of work, open questions) is in [canvas-graph.md](./canvas-graph.md). Read both before changing the schema or the canvas.

---

## Positioning

Chat interfaces keep thinking in one long scroll. Mindmap lays it out: each line of thinking is its own node, what it builds on is connected into it, and the canvas shows the whole problem at once.

What sets it apart is that the AI's work lands on the canvas, not only in replies. A chat can suggest a document that records a decision, a new chat for a question worth following, or edits to the documents it reads. Each suggestion is reviewable, change by change, before anything changes. Later, nodes become agentic: working alongside you when that helps, or sent off on their own.

**For now:** one person on their own canvases. Workspaces and teams exist in the data (organizations, memberships) and come after the single-person experience is solid.

---

## Core concepts

### Canvas

A project is one canvas. Nodes sit where you put them, drawn as cards, joined by connections. Nothing is laid out for you unless you ask (Tidy).

### Nodes

Everything on the canvas is a node, and every node has a type. A card is the node itself, not a summary: a chat card is a working chat, a document card is its editor.

| Type | What it is |
| --- | --- |
| **Chat** | A conversation with the AI. The default. |
| **Document** | Markdown, edited in place (Tiptap). Holds what's worth keeping. |
| **Group** | Holds other nodes, moves them as one, and is one source when connected. Shown as a box around its members or as a small card of its own. |

Images and PDFs are planned as types, with the stacked group look that goes with them.

### Connections and context

A connection runs one way: its target reads its source. A node reads everything upstream of it, meaning everything connected into it and everything connected into those, farthest first. A connected group passes its members.

Only types that receive can be connected into. Today that's chat; a type gains it once it does something with what it receives. No loops, so "everything upstream" always has an answer.

Selecting a node lights up what it reads.

### Focus

Any node can take over the screen, for when you don't want distractions. It's the same node, full screen; leaving puts you back on the canvas where you were.

### AI threads

Any node can have an AI thread; a chat node's card is its thread. A reply reads the node's upstream and its own conversation. Messages are append-only: the thread is a record of how the thinking went.

### Suggestions

A reply can suggest changes to the canvas in one go: edits to documents it reads, new nodes, and connections. The suggestion shows under the reply, each change on its own line and skippable, and on the canvas as a preview (new nodes as ghosts where they'll land, edits highlighted word by word in their documents). Accept applies what's kept, in one step you can undo; Reject dismisses it. A newer suggestion replaces one still waiting, and the AI knows what became of each.

---

## Working on the canvas

- **Adding:** C for a chat and D for a document at the pointer, ⌘-click for a chat, the palette for either. Dragging a connection out to empty canvas makes a new chat already reading that node.
- **Connecting:** drag from a node's right handle onto a chat.
- **Selecting and grouping:** Shift-click to select several; ⌘G groups them, ⇧⌘G ungroups.
- **Focus:** the card's focus button, Enter, its menu, the node list or the palette. Esc or Back leaves.
- **Undo:** ⌘Z and ⇧⌘Z for every change on the canvas, including accepting a suggestion. Typing keeps its own undo.
- **Deleting:** Delete or Backspace, with a Restore toast. Deleted nodes can be restored for 30 days.
- **Tidy (L):** lays the canvas out left to right along its connections.
- **Commands and search (⌘K):** what you can do where you are, then your nodes (by title or document text) and projects. G-then shortcuts go to places.
- **Export:** a node or a whole project as markdown, from the card's menu, the palette or Home.

---

## Architecture

- **Convex** for data, functions and real-time sync. Queries read, mutations write (each a transaction), actions call the model. The canvas is two live queries (nodes and connections), so every change shows up on its own.
- **Access is checked through the project.** Convex has no row-level security; every function gets its rows through `convex/lib/access`.
- **Node types are modules,** one on each side: `convex/nodeTypes/` (data, receiving, context, cleanup) and `src/components/nodes/` (look, view). Nothing else switches on types.
- **A reply:** sending saves the message and an empty reply, and schedules the reply job. The job reads the context, streams the reply (and its suggestion, filling in as it's written) and closes it. Stop, a failure or a timeout close it too, exactly once.
- **Prompt caching:** the instructions and upstream nodes come first, then the thread, then what changes between replies (a suggestion still waiting), so each reply reuses the one before.
- **Delete only marks rows,** so restore and undo bring back the same ids; a daily job removes them for good after 30 days.

Backend files and conventions: [convex/README.md](../convex/README.md).

---

## Scope

**In:** chats, documents, groups (box and card), connections and upstream context, focus, suggestions with review and preview, undo, tidy, commands and search, export, tabs.

**Next:** see "After the migration" and "Open questions" in [canvas-graph.md](./canvas-graph.md): image and PDF nodes, selecting and grouping that feels right, the chat card's design, what to do when upstream is larger than the model can read.

**Later:** agentic nodes, workspaces and teams, web sources, gestures.
