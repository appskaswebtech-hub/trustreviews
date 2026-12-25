// app/utils/reviewSignals.js
// Spam signals for one review: simple, explainable checks the merchant can
// see ("why is this flagged?"). They only suggest a closer look; nothing is
// hidden or deleted automatically.
const URL_RE = /(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|net|org|ru|xyz|top|info|biz|io|co)\b/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(\+?\d[\d\s().-]{8,}\d)/;
const REPEAT_CHAR_RE = /(.)\1{5,}/;

export function spamSignals(review, { duplicateCount = 0, sameEmailRecent = 0 } = {}) {
  const text = `${review?.title || ""} ${review?.comment || ""}`.trim();
  const letters = text.replace(/[^A-Za-z]/g, "");
  const reasons = [];

  if (URL_RE.test(text)) reasons.push("Contains a link");
  if (EMAIL_RE.test(text) || PHONE_RE.test(text)) reasons.push("Contains contact details");
  if (REPEAT_CHAR_RE.test(text)) reasons.push("Repeated characters");
  if (letters.length >= 20 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.7) reasons.push("Mostly capital letters");
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length >= 6 && new Set(words).size / words.length < 0.35) reasons.push("Same words repeated");
  if (text.replace(/\s/g, "").length < 4) reasons.push("Almost no text");
  if (duplicateCount > 0) reasons.push(`Same text as ${duplicateCount} other review${duplicateCount === 1 ? "" : "s"}`);
  if (sameEmailRecent >= 3) reasons.push(`${sameEmailRecent} reviews from this email in 24 hours`);

  const strong = reasons.some((r) => r.startsWith("Contains a link") || r.startsWith("Same text") || r.includes("from this email"));
  return { reasons, possibleSpam: strong || reasons.length >= 2 };
}
