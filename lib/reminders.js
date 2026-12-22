// The 10-day reminder screen: the scheduled half of the "intelligence" layer. A Vercel Cron job (see
// app/api/reminders/screen/route.js) calls runScreen on a schedule; it computes the same two lists the
// Reminders page shows live -- regulars gone quiet and open leads overdue a follow-up -- and stores a snapshot
// in reminder_screens. No mail or WhatsApp is sent yet: this proves the detection and leaves a durable record
// that a later screening-mail step can turn into a digest. See the implementation plan, Phase 2.
import { query } from "./db.js";
import { quietRegulars, staleLeads } from "./insights.js";

const CHANNEL = "b2b";
const SAMPLE = 100; // how many of each list to keep in the stored snapshot; counts are always the full totals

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
  return { id: r.rows[0].id, createdAt: r.rows[0].created_at, leadDays, regulars: regulars.total, leads: leads.total };
}

/** The most recent screen, for the Reminders page banner. Null before the job has ever run. */
export async function latestScreen() {
  const r = await query(
    `SELECT id, to_char(created_at, 'YYYY-MM-DD') AS date, lead_days, regulars, leads FROM reminder_screens ORDER BY id DESC LIMIT 1`,
  );
  return r.rows[0] ?? null;
}
