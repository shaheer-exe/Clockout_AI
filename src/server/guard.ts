// Cheap protection against other websites driving the API from the owner's browser.
// There is still no login (see README); this only stops cross-site requests.

/** Returns a response to send back if the request must be refused, otherwise null. */
export function refuseCrossSite(req: Request, opts: { json: boolean }): Response | null {
  // Browsers always send Origin on a cross-site POST. Server-to-server callers (Twilio, curl) send none.
  const origin = req.headers.get("origin");
  if (origin) {
    let sameHost = false;
    try {
      sameHost = new URL(origin).host === req.headers.get("host");
    } catch {
      sameHost = false;
    }
    if (!sameHost) return Response.json({ error: "Cross-site request blocked" }, { status: 403 });
  }
  // A JSON content type cannot be sent cross-site without a CORS preflight, which this server never grants.
  if (opts.json && !(req.headers.get("content-type") ?? "").includes("application/json")) {
    return Response.json({ error: "Send application/json" }, { status: 415 });
  }
  return null;
}
