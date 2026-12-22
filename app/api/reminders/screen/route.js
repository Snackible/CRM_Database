import { json, requireBearer, route } from "@/lib/http";
import { runScreen } from "@/lib/reminders";

export const maxDuration = 120;

// The 10-day reminder screen, for an external scheduler (GitHub Actions, cron-job.org, Apps Script) that sends
// `Authorization: Bearer $CRON_SECRET`. Not required: the screen also runs on page load via screenIfDue. This
// route runs it unconditionally so a deliberate trigger always produces a screen. An optional ?days=N overrides
// the lead "untouched for" threshold (default 14).
export const GET = route(
  async ({ request, url }) => {
    requireBearer(request, "CRON_SECRET");
    const leadDays = Math.min(180, Math.max(1, Number(url.searchParams.get("days")) || 14));
    return json({ screen: await runScreen({ leadDays }) });
  },
  { open: true },
);
