/**
 * Where to send the user after sign-in. Only same-site paths are allowed: "//evil.com" and
 * "/\evil.com" are treated by browsers as other hosts, so they'd turn ?next= into an open redirect.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return "/app";
  }
  return next;
}
