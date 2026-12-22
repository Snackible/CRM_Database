// The 10-day reminder screen: the scheduled half of the "intelligence" layer. It computes the same two lists the
// Reminders page shows live -- regulars gone quiet and open leads overdue a follow-up -- and stores a snapshot
// in reminder_screens. No mail or WhatsApp is sent yet: this proves the detection and leaves a durable record
// that a later screening-mail step can turn into a digest. See the implementation plan, Phase 2.
//
// It is NOT on a Vercel Cron (the Hobby plan's single daily cron is spoken for). Instead screenIfDue runs it in
// the background when someone opens the CRM and 10+ days have passed, claimed atomically through app_state --
// the same approach lib/sheetSync.js uses for the hourly sheet sync. An external scheduler can also hit the
// CRON_SECRET-gated route (app/api/reminders/screen) directly if precise timing is ever wanted.
import { query } from "./db.js";
import { quietRegulars, staleLeads } from "./insights.js";
import { renderDigest } from "./digest.js";
import { sendMail } from "./mailer.js";

const CHANNEL = "b2b";
const SAMPLE = 100; // how many of each list to keep in the stored snapshot; counts are always the full totals
const EVERY_DAYS = 10;

export async function runScreen({ leadDays = 14 } = {}) {
  const [regulars, leads] = await Promise.all([quietRegulars(SAMPLE, CHANNEL), staleLeads(leadDays, SAMPLE)]);
  const payload = {
    regulars: regulars.rows.map((c) => ({ id: c.id, name: c.name, owner: c.owner ?? null, daysSince: c.daysSince, usualGap: c.usualGap, revenue: c.revenue })),
    leads: leads.rows.map((l) => ({ id: l.id, name: l.name, owner: l.owner ?? null, lead_stage: l.lead_stage ?? null, last_touch: l.last_touch ?? null })),
  };
  const r = await query(
    `INSERT INTO reminder_screens (lead_days, regulars, leads, payload) VALUES ($1, $2, $3, $4::jsonb)
     RETURNING id, to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SSZ') AS created_at`,
    [leadDays, regulars.total, leads.total, JSON.stringify(payload)],
  );
  const screen = { id: r.rows[0].id, createdAt: r.rows[0].created_at, leadDays, regulars: regulars.total, leads: leads.total };
  // Email the digest to the team (a dry run that records { skipped } until the mailer is configured).
  const digest = renderDigest({ ...screen, regularRows: payload.regulars, leadRows: payload.leads });
  const mail = await sendMail(digest);
  await query(`UPDATE reminder_screens SET mail_result = $2::jsonb WHERE id = $1`, [screen.id, JSON.stringify(mail)]);
  return { ...screen, mail };
}

/** The most recent screen, for the Reminders page banner. Null before the job has ever run. */
export async function latestScreen() {
  const r = await query(
    `SELECT id, to_char(created_at, 'YYYY-MM-DD') AS date, lead_days, regulars, leads, mail_result FROM reminder_screens ORDER BY id DESC LIMIT 1`,
  );
  return r.rows[0] ?? null;
}

/**
 * Claims the right to run the screen when the last one is older than `days`. One atomic statement, so when
 * several people open the CRM at once only one of them starts a screen. Returns true when the claim is won.
 */
async function claimScreen(days) {
  const r = await query(
    `INSERT INTO app_state (key, at) VALUES ('reminder_screen', now())
     ON CONFLICT (key) DO UPDATE SET at = now() WHERE app_state.at < now() - make_interval(days => $1::int)
     RETURNING at`,
    [days],
  );
  return r.rows.length > 0;
}

/** Runs the screen if at least EVERY_DAYS have passed since the last. Called in the background on page load. */
export async function screenIfDue({ leadDays = 14, everyDays = EVERY_DAYS } = {}) {
  if (!(await claimScreen(everyDays))) return null;
  return runScreen({ leadDays });
}
