# Attachment pipeline: open issues

From the end-to-end review of attachments on 2026-12-02, covering the composer, Convex and the AI. The fixes that were quick have shipped: attachments no longer carry over between chats, a failing doc isn't retried before every reply, the attachment limit is counted one way, the callback checks the services registry, a token is fetched once per batch, and `commit`'s comment matches what it does. What's left is below, most important first.

## The pipeline today

1. **Composer** (`src/components/chat/use-composer-attachments.ts`, `chat-input.tsx`): a dropped file, or a doc link in the message text, gets a tile. Where there's a chat, the tile's node is made and connected into the chat **straight away, before sending**. On the New project page that waits until send.
2. **Convex**: `linkedDocs.add`, `files.addFiles` and `nodes.importDocuments` make the nodes, and `lib/attach` places them and connects them into the chat. `chat.send` records the node ids as the message's `attachments`.
3. **Reply** (`lib/context.ts`): connected nodes are upstream, so every reply in that chat reads them. The `<attached>` note tells the AI which nodes came with which message. Linked docs older than a minute are fetched again before a reply.

## Bugs

### Abandoned drafts leave nodes on the canvas
Attaching makes the node and connects it into the chat before the message is sent. If you leave or reload with tiles still in the box, those nodes stay on the canvas, connected, and every later reply in that chat reads them. Unmounting the composer doesn't clean them up.

The likely fix is the attach-on-send model below.

### The same doc pasted again makes another node
Each message that links a doc already on the canvas adds another node for it. Copies pile up, and the AI reads each one.

The fix: in `linkedDocs.add`, reuse a linked doc in the same project with the same provider and `externalId`. Connect it into the chat if it isn't already, rather than inserting a new one.

## Issues

### An edited link keeps its old address, and URLs get escaped
- The composer's Link extension (`autolink`) turns a URL into a link mark whose `href` is stored apart from its text. Edit the text and the `href` stays the same, so the sent message shows the edited text but opens, and gives the AI, the old URL.
- Plain text is also escaped by `@tiptap/markdown` (`_` becomes `\_`), so the AI sees doc URLs with backslashes in them.
- Proposed: turn off `autolink` and `linkOnPaste` in the composer, so links stay plain text until they're sent. The message bubble still renders bare URLs as links. Then decide how plain text should be escaped.

### Disconnected attachments vanish without a word
If you disconnect an attached node, `attachedNote` drops it and nobody is told. Ideas for later: dim the tile on the message, offer Reconnect, and add a context row above the composer.

### Toasts that could be shown in place
These are the ones left in the pipeline (see the feedback on using toasts sparingly):
- A file that fails to attach: the tile vanishes and a toast appears. The tile could stay and say why.
- Too many files: the limit could show by the tiles.
- "Couldn't remove that file".

## Code organisation

### The composer hook keeps two copies of the truth
`useComposerAttachments` holds the tile list in React state, plus six refs (`preparedRef`, `nodeIdsRef`, `pendingRef`, `linkTilesRef`, `failedRef`, `textRef`) that have to agree with it. The refs exist because React state can't be read synchronously, and sending right after a link is typed has to wait for that link's node. That's where the timing complexity comes from, and where bugs like the double-counted limit came from.

The fix: move the logic into a small store class outside React that updates synchronously, and render its snapshot with `useSyncExternalStore`. The behaviour stays the same, there's one copy of the truth, and it can be unit tested. The composer has no tests today.

### "Attached" means two things
Before sending, "attached" means "connected into the chat now". After sending, it means "recorded on the message". Blurring the two is behind both the abandoned-draft and the carry-over bugs.

A cleaner model: tiles stay local until send, and sending makes (or reuses) the nodes and connects them. The early checks (title, private or not) would come from a lightweight read that saves nothing. This would also fix the abandoned-draft bug and fit the reuse fix for duplicate docs.

## Google Docs editing

From the review of Google Docs editing on 2026-12-02. These are the parts left open.

### Old connections don't count as needing to reconnect
`grantsAccess` only runs when you connect. A connection made before reading and editing were merged holds only `documents.readonly`, yet it still counts as connected. Its docs read as editable, and Accept is offered, but Google refuses the write. The user is then told "Ask its owner for edit access", when the actual fix is to reconnect. This only matters if such connections exist, and for now only the user's own does (they'll reconnect).

The fix: check stored `scopes` with `grantsAccess` wherever a connection is used (`connections.list`, `accessTokenFor`), and show these connections as needing to reconnect.

### The card's thumbnail lags after an edit
A linked doc's card shows Google's Drive thumbnail. Google regenerates it on its own schedule, so for a while after an edit the card still shows the old first page. That includes a new node for the same doc. Mindmap's copy (what the AI reads) is current; only the picture lags. We can't make Google redraw it sooner.

Options:
- A quiet "Preview may take a few minutes to update" in the card's footer after an edit. This is the cheapest.
- Drawing our own preview from a fresh PDF export. That needs a Drive scope for private docs.

## Suggested order
1. Reuse existing linked docs.
2. The store refactor, with tests, moving to attach-on-send along the way. That also fixes abandoned drafts.
3. The edited-link question.
4. Toasts, one at a time.
