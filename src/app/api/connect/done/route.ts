import type { NextRequest } from "next/server";

/**
 * Where a sign-in in a popup ends (lib/connect): says how it went and,
 * once connected, closes itself. The page that opened it updates live.
 */
export function GET(request: NextRequest) {
  const error = request.nextUrl.searchParams.get("error");
  const failed = error !== null;
  const message =
    error === "access"
      ? "Mindmap needs access to your Google Docs. Close this window, connect again, and tick the box for Google Docs."
      : failed
        ? "Couldn't connect. Close this window and try again."
        : "Connected. You can close this window.";
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${failed ? "Couldn't connect" : "Connected"} · Mindmap</title>
<style>body{margin:0;display:grid;place-items:center;height:100vh;font:14px/1.5 system-ui,sans-serif;color:#3f3f46;background:#fafafa}</style></head>
<body><p>${message}</p>${failed ? "" : "<script>window.close()</script>"}</body>
</html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}
