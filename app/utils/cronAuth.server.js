import crypto from "crypto";

// True when the request carries the CRON_SECRET, as "Authorization: Bearer <secret>"
// or an "x-cron-secret" header. Constant-time compare; false when no secret is set.
export function isAuthorizedCronRequest(request, secret = process.env.CRON_SECRET) {
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : request.headers.get("x-cron-secret") || "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
