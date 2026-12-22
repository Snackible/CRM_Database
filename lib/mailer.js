// Sends a transactional email through Resend's HTTP API with plain fetch -- no SMTP library and no new
// dependency, the same way lib/sheets.js talks to Google. Resend is the default because it needs only one key
// and an HTTP call; to switch providers (Postmark, SES, SMTP), this is the only function that changes.
//
// Dormant until configured: with any of RESEND_API_KEY / REMINDER_MAIL_FROM / REMINDER_MAIL_TO unset, sendMail
// does nothing and reports { skipped }, so the reminder screen runs as a dry run until a key is dropped in.
export const mailerConfigured = () =>
  Boolean(process.env.RESEND_API_KEY && process.env.REMINDER_MAIL_FROM && process.env.REMINDER_MAIL_TO);

export async function sendMail({ subject, html, text }) {
  if (!mailerConfigured()) {
    return { skipped: true, reason: "email not set up (needs RESEND_API_KEY, REMINDER_MAIL_FROM, REMINDER_MAIL_TO)" };
  }
  const to = String(process.env.REMINDER_MAIL_TO).split(",").map((s) => s.trim()).filter(Boolean);
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.REMINDER_MAIL_FROM, to, subject, html, text }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return { sent: false, error: data?.message || data?.error?.message || `Resend error ${r.status}` };
    return { sent: true, id: data?.id ?? null, recipients: to.length };
  } catch (e) {
    return { sent: false, error: e.message };
  }
}
