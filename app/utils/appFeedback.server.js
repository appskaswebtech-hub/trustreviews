// app/utils/appFeedback.server.js
// Rules for the admin "How are you finding Trust Reviews?" popup:
//  • first shown 30 minutes after the merchant first opened the app with this
//    popup switched on (every store waits, also stores that already used the app);
//  • closed with the X → hidden for the rest of that day, shown again the next day;
//  • submitted → saved in AppFeedback, never shown again;
//  • otherwise shown at most 3 times a day, once per app open.
// "Day" is the UTC calendar day.
// The whole popup is behind the AppSetting "feedback.popup" switch.
import prisma from "../db.server";
import { APP_SETTINGS, isSettingOn } from "./appSettings.server";

export const FEEDBACK_DELAY_MS = 30 * 60 * 1000;
export const FEEDBACK_MAX_PER_DAY = 3;
export const FEEDBACK_MESSAGE_MAX = 2000;

const dayOf = (date) => date.toISOString().slice(0, 10);
const today = () => dayOf(new Date());
// X hides the popup only on the day it was pressed.
const dismissedToday = (row) => Boolean(row.dismissedAt) && dayOf(row.dismissedAt) === today();

// For the app layout loader. Returns null (don't show) or { showInMs }:
// how long the open page should wait before opening the popup.
export async function getFeedbackPrompt(shop) {
  try {
    if (!(await isSettingOn(APP_SETTINGS.feedbackPopup))) return null;

    // upsert with an empty update: the first app open records firstSeenAt.
    const row = await prisma.appFeedbackPrompt.upsert({
      where: { shop },
      update: {},
      create: { shop },
    });
    if (row.submittedAt || dismissedToday(row)) return null;
    if (row.shownDay === today() && row.shownCount >= FEEDBACK_MAX_PER_DAY) return null;

    // 30 minutes from the first app open (firstSeenAt), for every store.
    return { showInMs: Math.max(0, row.firstSeenAt.getTime() + FEEDBACK_DELAY_MS - Date.now()) };
  } catch (e) {
    // Table not created yet (prisma db push pending) or DB hiccup: no popup.
    console.error("[app feedback] prompt check failed:", e.message);
    return null;
  }
}

// Called when the popup is about to open. Counts the showing and says whether
// it may open (re-checks the daily limit, X and submit on the server).
export async function markFeedbackShown(shop) {
  if (!(await isSettingOn(APP_SETTINGS.feedbackPopup))) return false;
  const day = today();
  return prisma.$transaction(async (tx) => {
    const row = await tx.appFeedbackPrompt.findUnique({ where: { shop } });
    if (!row || row.submittedAt || dismissedToday(row)) return false;
    if (Date.now() < row.firstSeenAt.getTime() + FEEDBACK_DELAY_MS) return false;
    const count = row.shownDay === day ? row.shownCount : 0;
    if (count >= FEEDBACK_MAX_PER_DAY) return false;
    await tx.appFeedbackPrompt.update({ where: { shop }, data: { shownDay: day, shownCount: count + 1 } });
    return true;
  });
}

export async function dismissFeedback(shop) {
  await prisma.appFeedbackPrompt.upsert({
    where: { shop },
    update: { dismissedAt: new Date() },
    create: { shop, dismissedAt: new Date() },
  });
}

// Returns an error message, or null when saved.
export async function submitFeedback(shop, rawRating, rawMessage) {
  const rating = Number(rawRating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return "Please choose a star rating.";
  const message = Array.from(String(rawMessage ?? "").trim()).slice(0, FEEDBACK_MESSAGE_MAX).join("");

  const already = await prisma.appFeedbackPrompt.findUnique({ where: { shop }, select: { submittedAt: true } });
  if (already?.submittedAt) return null; // double click: keep the first one

  await prisma.$transaction([
    prisma.appFeedback.create({ data: { shop, rating, message } }),
    prisma.appFeedbackPrompt.upsert({
      where: { shop },
      update: { submittedAt: new Date() },
      create: { shop, submittedAt: new Date() },
    }),
  ]);
  return null;
}
