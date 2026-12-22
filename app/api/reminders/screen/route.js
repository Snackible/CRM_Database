import { json, requireBearer, route } from "@/lib/http";
import { runScreen } from "@/lib/reminders";

export const maxDuration = 120;

// The 10-day reminder screen. Vercel Cron sends `Authorization: Bearer $CRON_SECRET` (see vercel.json). Computes
// the regulars-to-repitch and leads-to-chase lists and stores a snapshot in reminder_screens. An optional
// ?days=N overrides the lead "untouched for" threshold (default 14).
export const GET = route(
  async ({ request, url }) => {
    requireBearer(request, "CRON_SECRET");
    const leadDays = Math.min(180, Math.max(1, Number(url.searchParams.get("days")) || 14));
    return json({ screen: await runScreen({ leadDays }) });
  },
  { open: true },
);
