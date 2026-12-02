/*
 * The last page you were on outside settings (a canvas, home…), so
 * settings' "Back to app" returns there. Kept for the browser tab's
 * session; best effort (storage can be blocked).
 */

const KEY = "mindmap:last-app-path";

export function rememberAppPath(path: string) {
  try {
    sessionStorage.setItem(KEY, path);
  } catch {}
}

export function lastAppPath(): string | null {
  try {
    const path = sessionStorage.getItem(KEY);
    return path?.startsWith("/") && !path.startsWith("//") ? path : null;
  } catch {
    return null;
  }
}
