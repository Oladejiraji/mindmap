# Convex Backend

Mindmap's backend: real-time data, auth, LLM orchestration. The design is in [doc/canvas-graph.md](../doc/canvas-graph.md).

## Schema

```
projects → nodes ⇄ edges
            ├─ documents        (a document node's text)
            ├─ chats → messages (any node's AI thread)
            └─ suggestions      (what a reply suggested, as canvas ops)
```

- **projects:** a canvas and everything on it. Access is decided here.
- **nodes:** what the canvas draws: title, position, size, `groupId`, and `data` (its type and small fixed facts). Content lives in each type's own table.
- **edges:** directed connections, `to` reads `from`. Only types that receive can be `to`.
- **documents:** a document node's markdown, with a version that goes up on every save.
- **chats / messages:** a node's AI thread. Messages are append-only.
- **suggestions:** a reply's suggested changes, as ops (create a node, connect, edit a document).
- **tabs / projectViews:** the projects you have open, and the node you last had in focus in each.

Deleting a node only marks it (`deletedAt`), so restore and undo keep its id. `purge.ts` removes marked rows for good after 30 days.

See [schema.ts](./schema.ts) for the full definition.

## Key files

| File | Role |
| --- | --- |
| `projects.ts` | Projects: list, get, create (with a first chat), rename, remove |
| `nodes.ts` | Nodes: create (optionally already connected), move, resize, rename, remove, restore |
| `edges.ts` | Connections: list, connect, disconnect, restore |
| `groups.ts` | Groups: create, add and remove members, ungroup and regroup, look, move as one |
| `documents.ts` | A document's text: get, save |
| `chat.ts` | A node's thread: `send`, `retry`, `stop`, and `respond`, the scheduled action that runs the model |
| `messages.ts` | Listing a thread, and the internal mutations the reply job writes through |
| `suggestions.ts` | A thread's suggestions: list, pending on the canvas, accept (in part), reject |
| `exports.ts` | Nodes and projects as markdown |
| `search.ts` | Node titles, document text and project names |
| `tabs.ts`, `projectViews.ts` | Open tabs, and where you were in each project |
| `purge.ts`, `crons.ts` | Removing deleted rows for good |
| `seed.ts` | Internal: demo and recording projects for an account |
| `nodeTypes/` | Each node type's module: its data, whether it receives, how it reads as context, its cleanup |
| `lib/access.ts` | Who can open what: `requireProject`, `requireNode`, `requireEdge`, `requireNodes` |
| `lib/graph.ts` | The canvas's rules: making nodes, which connections are allowed, delete and restore |
| `lib/context.ts` | What a reply reads: everything upstream, farthest first, then the thread |
| `lib/llm.ts` | Streaming a reply (and its suggestion), prompt caching, titles |
| `lib/suggestions.ts`, `lib/canvasOps.ts`, `lib/tools.ts` | From the model's tool call to placed canvas ops |
| `lib/document.ts` | Documents as numbered blocks, edits on them, previews |
| `lib/functions.ts` | Authenticated wrappers: `userQuery`, `userMutation`, `llmMutation` |
| `lib/rateLimiter.ts`, `lib/validation.ts`, `lib/models.ts` | Rate limits, input checks, model ids |

## Conventions

- **Access is manual, through the project.** No row-level security: every function gets its rows through `lib/access`, which checks the project. Someone without access gets `NOT_FOUND`.
- **Messages are append-only.** No edits, no deletes once finished.
- **LLM calls live in actions**, not mutations or queries. Actions read via `ctx.runQuery`, write via `ctx.runMutation`.
- **Context flows through connections.** A node reads every node connected into it, and everything connected into those.
- **Node types are modules.** Code that handles nodes goes through `nodeTypes/` and never switches on types itself.
