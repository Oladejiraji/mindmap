// Provisional cap. Real chatbots (ChatGPT, Claude.ai) let the user paste much more
// and bucket anything larger into a file attachment — we should do the same eventually.
// Until then, 32k chars keeps Convex doc size + LLM context bounded.
export const MAX_MESSAGE_CONTENT = 32_000;
export const MAX_TITLE = 120;
/** A new node's title until the AI names it from the first message. */
export const UNTITLED = "Untitled";
// A document is markdown in a single field; stay well under Convex's 1 MB document limit.
export const MAX_DOCUMENT = 200_000;
/** How far from the origin a node can be, and how big. Keeps coordinates sane. */
const MAX_COORDINATE = 1_000_000;
const MIN_SIZE = 40;
const MAX_SIZE = 10_000;

export function normalizeMessageContent(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new Error("Message content cannot be empty");
  }
  if (trimmed.length > MAX_MESSAGE_CONTENT) {
    throw new Error(
      `Message content exceeds ${MAX_MESSAGE_CONTENT} characters`,
    );
  }
  return trimmed;
}

export function normalizeTitle(raw: string, field = "Title"): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new Error(`${field} cannot be empty`);
  }
  if (trimmed.length > MAX_TITLE) {
    throw new Error(`${field} exceeds ${MAX_TITLE} characters`);
  }
  return trimmed;
}

export function checkPosition(position: { x: number; y: number }): void {
  for (const value of [position.x, position.y]) {
    if (!Number.isFinite(value) || Math.abs(value) > MAX_COORDINATE) {
      throw new Error("Position is out of range");
    }
  }
}

export function checkSize(size: { width: number; height: number }): void {
  for (const value of [size.width, size.height]) {
    if (!Number.isFinite(value) || value < MIN_SIZE || value > MAX_SIZE) {
      throw new Error("Size is out of range");
    }
  }
}
