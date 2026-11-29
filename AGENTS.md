<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

# Mindmap

A spatial thinking tool where you build structured knowledge through AI-assisted exploration. See [SPEC.md](./doc/SPEC.md) for the full product spec, data model, and architecture.

## Non-negotiables

- **Package manager: pnpm.** Never use `npm` or `yarn`. All install/run commands go through `pnpm`.
- **Messages are append-only.** No edits, no deletes once finalized. The chat is a record of exploration.
- **Everything on the canvas is a typed node.** Chat, document and group today. A node type is a module on each side (`convex/nodeTypes/`, `src/components/nodes/`); nothing else switches on types. See [canvas-graph.md](./doc/canvas-graph.md).
- **Context flows through connections.** A connection's `to` reads its `from`, and a node reads everything upstream of it. Only types that receive can be connected into.
- **Auth checks are manual, through the project.** Convex has no row-level security. Every function gets its rows through `convex/lib/access` (`requireProject`, `requireNode`, …), which checks the project.
- **LLM calls happen in Convex actions**, not mutations or queries. Actions read context via `ctx.runQuery` and write results via `ctx.runMutation`.

## Stack notes

- **Backend: Convex.** Schema and functions live in `convex/`. Mutations for writes (transactional), queries for reads (reactive), actions for external/LLM calls (non-reactive).
- **Tiptap and markdown.** A document's text is markdown, edited with Tiptap (`src/components/editor/`), and stored in the `documents` table, apart from its node.
- **Tailwind v4.** No `tailwind.config.ts`. Plugins and theme are declared in `src/app/globals.css` via `@import`, `@plugin`, and `@theme`. `tailwindcss-motion` is already wired there.
- **React Flow CSS.** When you first use `@xyflow/react`, import its stylesheet once at the top of the component that renders the canvas: `import "@xyflow/react/dist/style.css";`.

## Frontend guidelines

- **Use Convex hooks directly.** Call `useMutation` / `useQuery` / `useAction` from `convex/react` directly in components. Do not wrap them in custom service hooks or abstractions. The exceptions are `useConvexMutation` (adds pending/error/success state that `useMutation` lacks) and `useAuthedConvexQuery` (handles auth state).
- **Avoid `useEffect` as much as possible.** Before reaching for one, read [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect) — it lists the exact patterns where `useEffect` is the wrong tool. Most "I need an effect" situations are actually one of: transforming data for rendering (use `useMemo` or compute inline), responding to user input (use an event handler), or caching expensive computation (use `useMemo`). Legitimate uses are narrow: synchronizing with an external (non-React) system, subscribing to a browser API, or running cleanup on unmount. If your effect fires a fetch, updates state based on props, or resets state when something changes — it's probably the wrong tool.
- **Use `@base-ui/react` patterns, not Radix.** This project uses shadcn's `base-nova` style with `@base-ui/react` as the primitive layer. Use the `render` prop for polymorphism (e.g., `render={<Link href="..." />}`), not `asChild` which is a Radix concept.
- **Style with Tailwind, not vanilla CSS.** Don't create component `.css` files. Use Tailwind utilities (including arbitrary values and variants like `[&_svg]:`, `data-*:`, `motion-reduce:`) in `className`. Only when Tailwind genuinely can't express something (`@keyframes`, `@property`, complex selectors, pseudo-element content) put it in `src/app/globals.css`: register it as a theme token (`--animate-*`, `--color-*`) or a `@utility`, then use it as a class. Reuse the shared motion tokens there (`animate-blur-in`, `animate-fade-up`, `animate-draw`, …) before adding new keyframes. Choreographed, multi-element animations go in `src/app/styles/animations.css`, the one exception file.
- **No layout shifts.** Content that loads in (names, lists, counts) must not push the page around when it arrives. Reserve its space with a placeholder of the same size, usually a `Skeleton` (`src/components/ui/skeleton.tsx`) shaped like the real thing. Use `bg-component-hover` on skeletons; the default grey barely shows against the page.
- **Use `RenderIf` for conditional rendering.** Use the `<RenderIf condition={...}>` component (`src/components/shared/render-if.tsx`) instead of ternary chains for conditional rendering.

## Role check (start of every session)

At the very start of every new conversation, before doing any work, ask the user:

> **What role are you working in — developer or designer?**

Remember the answer for the rest of the session. If the user says **designer**, apply the rules in "Designer constraints" below. If they say **developer**, skip that section entirely.

## Designer constraints

These rules apply only when the user identified as **designer** in the role check above.

### Scope of changes

- **Cosmetic and minor functional changes are fair game.** CSS/Tailwind classes, spacing, colors, typography, layout tweaks, animations, icons, copy, and small functional adjustments are all fine.
- **Pause before core changes.** If a change touches data flow, Convex functions, API calls, auth logic, or component architecture, flag it to the user before proceeding. Explain what it involves and recommend they check with their dev. It's okay to proceed if the user gives the go-ahead.

### Commit discipline

- **Split changes into small, reviewable commits.** One commit per logical change (e.g., "update button styles", "adjust sidebar spacing", "change heading font weights"). Do not batch unrelated changes into a single commit.
- **Do not make sweeping changes across many files at once.** Work incrementally so each commit is easy to review and revert if needed.
- **Write clear commit messages** that describe what changed visually and why.

## Design principles

- **Minimal design.** Strip out everything that isn't essential. No decorative elements, no heavy borders, no excess padding.
- **Good typography and hierarchy.** Use font weight, size, and color to establish clear visual hierarchy. Headlines should be noticeably distinct from body text without being loud.
- **Prefer smaller font sizes.** Default to `text-sm` (14px) for body content and UI controls. Use `text-xs` (12px) for secondary/meta information. Reserve `text-base` (16px) and above for page titles and headers only.
- **Let spacing do the work.** Use whitespace and grouping to communicate structure, not lines or boxes. When two things look related, proximity handles it — an extra border or background is noise.

## Git commits

- **No AI co-author attribution.** Do not add `Co-Authored-By` lines for Claude or any AI tool in commit messages.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
