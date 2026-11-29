# Canvas graph

The next shape of Mindmap: a free-form canvas of typed nodes joined by
connections, where connections decide what the AI reads and the AI can
change the whole canvas as suggestions. Decisions here are made for where
the product is going, not for what exists today. Pre-production, so the
schema is designed fresh.

## Decided

1. **A graph, not a tree.** Nodes and directed connections. No parent, no lineage.
2. **Nodes have types.** Chat (the default), document, image, PDF. Video later, then anything.
3. **Chat and document are separate types.** A chat edits documents connected into it.
4. **Context is everything upstream.** A node reads every node connected into it, and everything connected into those.
5. **The AI acts on the whole canvas, as suggestions.** Content and structure: new nodes, connections, document edits.
6. **First new types: image and PDF.** Claude reads both directly, so there's no extraction pipeline. Video needs transcripts, so it comes after.
7. **The canvas is the only screen.** The side panel, its tabs and the full-screen chat go.
8. **A card is the node itself, not a summary.** A chat card is a working chat; a document card is the editor.
9. **Focus takes over the screen.** The same node, full screen, for when you don't want distractions. Leaving returns you to the canvas where you were.
10. **Only some types receive connections.** Each type says whether it does; chat is the only one to start. A type gains it once it does something with what it receives.
11. **Any node can have an AI thread.** A chat node's content is its thread. Later, a document, image or video gets one too, to edit itself with AI.
12. **Access is checked through the project.** Every row leads to its project, and the project says who can open it.
13. **A group is a node type.** It holds members, moves them as one, and is one source when connected. It can be loose, a box, or a stack.
14. **"A node holding many things" is a stacked group**, not a node that holds a list. Each item keeps its identity.
15. **Delete only marks rows as deleted.** A Restore toast and ⌘Z bring them back, with their ids intact.

Noted for later: the canvas and nodes become agentic. The open question is
the UX, so it feels collaborative when that helps, and you can send it off
when it doesn't.

## Primitives

Everything else is built from these.

### Project

What a canvas belongs to. Today's `threads`, renamed: "thread" is
chat-era vocabulary, and the UI already says project.

```ts
projects: { userId, orgId?, name, updatedAt, replying? }
```

### Node

What the canvas needs to draw and connect it, and nothing more.

```ts
nodes: {
  projectId, userId,          // userId: who made it, not who can see it
  title,
  position: { x, y },         // always absolute, also for group members
  size?: { width, height },   // resizable cards; missing = the type's default
  groupId?: Id<"nodes">,      // the group it belongs to
  data: NodeData,             // discriminated by `type`, see below
  deletedAt?: number,
}
// indexes: by_projectId_and_deletedAt, by_groupId
```

`data` holds a type's small, fixed facts. Anything big or often changing
lives in that type's own table, keyed by `nodeId`.

**Why:** the canvas subscribes to every node in the project. If a
document's text lived on the node, every keystroke would resend the whole
canvas to every viewer. Splitting it means the canvas query only reruns
for moves, renames and new nodes, and each card subscribes to its own
content.

```ts
type NodeData =
  | { type: "chat" }
  | { type: "document" }
  | { type: "group"; look: "loose" | "box" | "stack" }
  | { type: "image"; storageId; mimeType; width; height }
  | { type: "pdf"; storageId; pageCount }
```

| Type | Its own tables |
| --- | --- |
| chat | `chats` (streaming state), `messages` (append-only, as today) |
| document | `documents: { nodeId, content, version }` |
| image, PDF | none: the file is in Convex storage, and its facts fit in `data` |

**AI threads belong to any node.** `chats` and `messages` are keyed by
`nodeId`, with no rule that the node is a chat. The chat type is the one
whose card is its thread. When a document gets "edit with AI", it uses the
same tables and adds a view, with no schema change.

### Group

A node of type `group`. Members point to it with `groupId`.

- **Grouping is membership, not a box.** Members can sit anywhere. How the group shows is its `look`:
  - **loose:** a small card of its own, with members wherever they are. Selecting it highlights them.
  - **box:** a box hugging its members, growing and shrinking with them.
  - **stack:** its members folded into one card that you can step through: a gallery for images, a playlist for videos, tabs for documents. On the canvas it reads as one node.
- **Moving the group moves every member** by the same amount. Positions stay absolute, so changing `look` never changes where anything is stored.
- **Connecting the group** passes all its members as context. Grouping alone changes nothing.
- **No nesting to start.** A node is in at most one group, and a group can't join another group.
- **Deleting a group** offers "Ungroup" (members stay) and "Delete group and nodes".
- **Dropping several files at once** creates a stacked group of them. That covers "a node holding many images", while each image stays its own node that can be pulled out, connected or focused.

### Connection

```ts
edges: { projectId, userId, from: Id<"nodes">, to: Id<"nodes">, deletedAt? }
// `to` reads `from`.
// indexes: by_projectId_and_deletedAt, by_to (walk upstream), by_from (delete with its node)
```

- **Directed.** On the canvas, it's drawn from a node's right handle to another's left.
- **Only types that receive have a left handle.** Every node can be a source (right handle). A connection's `to` must be a type that receives, checked in the mutation. Chat is the only one to start, so document → document or video → video isn't possible yet.
- **No cycles, no self-connections, no duplicates.** These are checked in the mutation that connects two nodes. Without cycles, "everything upstream" always has an answer.
- **Chains pass through receivers.** Source → chat → chat: the last chat reads the first chat and its source. A chain can only continue through a node that receives.

Receiving is a setting per type, not a rule baked into the data. When a
type learns to use what it receives (a document written from its sources,
an image edited from a reference), it turns receiving on, and connections
into it start meaning something. Nothing else changes.

### Access

Checked once, on the project. Every row carries `projectId` (documents,
chats and messages too, so a message never walks message → chat → node to
find it). One helper fetches a row and checks its project in a single call.
Before teams, the project's `userId` decides; with teams, its members do,
and that change happens in one place.

Costs, all small:
- **One extra read per check:** the project. Most functions read it anyway.
- **A denormalized `projectId` on every row.**
- **Search:** Convex search filters on exact matches. "Everything I can open" filters by `userId` now, and by `orgId` (or runs once per project) once teams exist.

### Delete and undo

- **Delete sets `deletedAt` and doesn't remove rows.** A node's connections are marked with it (`deletedWithNode`), and a deleted group's members too (`deletedWithGroup`). The explicit mark is what restore goes by: something removed on its own, even in the same millisecond, stays removed.
- **Restore and undo clear the mark**, so every id that points at the node (connections, messages, suggestions) still works.
- **A scheduled job removes marked rows for good after a while**, along with their stored files. A trash view comes almost free.
- **Queries skip marked rows** through `deletedAt` in their indexes.
- **Undo is an in-memory stack per canvas**, of recent steps (~100), lost on reload, like Slashspace. It covers add, delete, move, connect, group and tidy. Accepting a suggestion is one step.
- **Typing has its own undo.** Inside a document or the composer, ⌘Z undoes typing.
- **After a delete, a toast offers Restore.**

### Suggestion (change set)

Today's proposals, generalized from "edits to this node's document plus
children" to any change to the canvas.

```ts
suggestions: {
  projectId,
  chatNodeId, messageId,   // the reply that made it
  reason,
  ops: CanvasOp[],
  status: "pending" | "accepted" | "rejected" | "superseded",
  skipped?: number[],      // indexes into ops
}

type CanvasOp =
  | { op: "create"; ref; title; data; content?; position? }   // `ref` names it for later ops
  | { op: "connect"; from: NodeRef; to: NodeRef }              // NodeRef = existing id or a create's ref
  | { op: "editDocument"; nodeId; baseVersion; edits: DocumentEdit[] }
```

- **Accepting runs in one mutation**, so the canvas never ends up half-changed.
- **Each op can be skipped.** Skipping a create also skips the connections that use its `ref`.
- **A document edit is out of date if the document moved past `baseVersion`**, as today.
- **Moving, arranging and deleting can be added as more ops later**, with nothing else changing.

The same ops are how an agent will change the canvas later. "Collaborative
vs send it off" then becomes a policy on the same data: review each
suggestion, or apply it as it comes.

## Node types

Every type is one module on each side. Adding a type means writing these
two modules, and nothing elsewhere changes.

**Backend** (`convex/nodeTypes/<type>.ts`):
- `data` validator (its arm of `NodeData`)
- `receives`: whether connections can come into it
- `toContext(ctx, node)`: how it's read by a node downstream (below)
- `onDelete(ctx, node)`: removes its rows and stored files
- `searchText?`: what search indexes for it

**Front end** (`src/components/nodes/<type>/`):
- `View`: one component, used on the canvas and in focus (`mode: "canvas" | "focus"`)
- `icon`, `label`, `defaultSize`
- how it's created: palette command, drop or paste, drag from a handle
- its palette commands

A registry on each side maps `type` to its module. The canvas, focus,
context assembly and delete all go through the registry and never switch
on types themselves.

## Context

When a node's AI replies (today only a chat's), it reads:

1. **Instructions.**
2. **Upstream nodes:** walk `by_to` from the node breadth-first, keep each node once, and order them farthest first (sources before what builds on them).
3. **Its own thread**, oldest first.
4. **What can change between replies:** the node itself if it has content, the current version of each document it can edit, and any waiting suggestion.

The walk and the suggestion ops are written for any node, not chats
specifically. A document's AI later reads the same way: itself, plus its
upstream once documents receive.

Each upstream node becomes model input through its type's `toContext`:

| Type | Becomes |
| --- | --- |
| document | its markdown, with numbered blocks (so it can be edited) |
| chat | its conversation, as a transcript |
| image | an image part |
| PDF | a file part |

**Prompt caching** follows today's rule: order by how often each part
changes. Upstream nodes change least, so the cache breakpoint sits after
them, then after the chat. Documents it can edit are in the volatile tail
(4), so an accepted edit doesn't throw away the cached upstream.

**What a node's AI can edit:** itself, and the documents it reads
(upstream). It can create new nodes anywhere, and connect anything it
creates or reads. New abilities add ops (`editImage` beside
`editDocument`) rather than new mechanisms.

## Canvas and focus

- **Free-form.** Drag nodes anywhere, resize cards, draw connections between handles.
- **Adding nodes:**
  - ⌘-click on empty canvas creates a chat.
  - Dragging a connection from a handle to empty space creates a chat already connected to that node.
  - Dropping or pasting an image or PDF uploads it and creates its node.
  - The palette has "New chat" and "New document".
- **@-mentioning a node** in a chat connects it.
- **Selecting a chat lights up what it reads**, its upstream path.
- **Focus** is `?focus=<nodeId>` in the URL, so a focused node can be linked and the browser's back button works. It renders the type's `View` in `focus` mode.
- **Tidy** becomes a graph layout: left-to-right columns following connections, with one undo, as today.
- **Ghosts:** a waiting suggestion shows its new nodes and connections as ghosts. Its document edits show as diffs in the document's card.

**Performance note (explore later):** a canvas of live chats and editors is
heavy. Nodes off-screen, or shown when zoomed far out, can render as a
light stand-in until they're back in view. At normal zoom you'd never see
the difference.

## From today's code

**Kept, because they work and fit:**
- **Documents:** Tiptap and markdown, the numbered-block edit format, diffs and word-level highlights.
- **Streaming:** the partial tool-call parse, so a suggestion fills in while it's written.
- **Prompt caching:** the ordering and usage logging.
- **Chat:** append-only messages, and stop and retry.
- **App shell:** the command palette and its registry, the G-then shortcuts, tabs.
- **Auth:** an explicit check in every function (now through the project).

**Replaced:**

| Today | Becomes |
| --- | --- |
| `nodes.parentId`, lineage context, children listed in the prompt | edges, upstream walk |
| `nodes.content`, `contentVersion` | `documents` table |
| proposals with `edits` + `branches` | suggestions with ops |
| side panel, tabs inside it, full-screen chat, view toggle | the card on the canvas, and focus |
| `?panel=`, `?chat=`, `?view=`, `projectViews.search` | `?focus=` (the saved view can add the viewport later) |
| parent and leaf nodes | one node card per type |
| tree layout for tidy | graph layout |
| export by nested headings | to be decided (a document per node, or upstream order) |
| search over node titles and content | node titles, plus each type's `searchText` |
| `threads`, `/t/` | `projects`, `/p/` |
| ownership checked by each row's `userId` | access checked through the project |
| delete removes rows, with a confirm dialog | delete marks rows, with Restore and undo |
| seed and demo data | rewritten for the new shape |
| `doc/SPEC.md` | rewritten once this settles |

## Order of work

1. **Primitives.**
   - Schema: projects, nodes (including groups), edges, documents, chats, messages.
   - Node type registries.
   - The access helper.
   - Mutations to create, move, resize, connect, group, delete, restore and rename.
   - Tests: cycle checks, which types receive, access, delete and restore, group moves.
2. **Canvas.**
   - Free-form nodes and connections.
   - Chat and document cards, working on the canvas.
   - Focus.
   - Groups (loose and box first).
   - Undo and the Restore toast.
3. **Context.** The upstream walk, `toContext` for chat and document, and replies streaming through it, with caching.
4. **Suggestions.** The ops tool, ghosts, and accept or skip per op.
5. **Image and PDF: deferred.** They didn't exist before the migration, so they come later as a feature: upload to storage, nodes, and files in context (the Anthropic provider takes image and PDF URLs, so the reply job needn't load them). The stacked group look waits with them, since dropping several files is what makes one.
6. **Around it.** Palette commands, search, export, tidy, seed and demo, and the SPEC rewrite.

Each step leaves the app working on its own terms. Steps 1 to 3 replace
today's tree outright rather than running both.

## After the migration

Noted during the migration, to revisit once every step is in:

- **Image and PDF nodes, and the stacked group look** (step 5, deferred).

- **Selecting and grouping feels off.** Shift-click to select several, then ⌘G, works but isn't the UX we want. Rethink how you pick nodes and make a group.
- **The chat card should keep the old node's design.** The card is a different shape from the old tree node, but carry over what we can: its colours, layout and feel.

## Open questions

- **Large upstream.** When everything upstream exceeds the context budget, what goes first: oldest chat turns, farthest nodes, or ask the user?
- **A chat upstream of a chat.** Does it bring its whole conversation, or only a summary of it?
- **A chat with nothing connected.** Does it see nothing, or the canvas's titles?
- **AI permissions.** When do moves, arranging and deleting join the ops, and does deleting always need review?
- **Doc → doc.** With only chats receiving, groups are how you bundle sources. Is "builds on" between documents (today's tree) worth enabling too, or are groups enough?
- **A stacked group's card.** What one card looks like when it folds in items of different types.
- **Export.** What shape replaces nested headings?
