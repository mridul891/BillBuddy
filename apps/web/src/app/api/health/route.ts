// Liveness probe for Vercel/uptime checks. No auth, no DB.
export function GET() {
  return Response.json({ ok: true });
}
