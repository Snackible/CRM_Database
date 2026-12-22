// Turns one reminder screen into the screening-mail digest (subject + HTML + plain text): the internal
// "email me the reminders" note from the B2B meeting. Provider-agnostic -- lib/mailer.js decides how it is sent.
import { agoLabel, dateLabel, money } from "./format.js";

const SHOW = 15; // rows of each list in the mail; the rest are summarised as "and N more"
const BASE = () => (process.env.CRM_BASE_URL || "").replace(/\/$/, "");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function renderDigest({ createdAt, leadDays, regulars = 0, leads = 0, regularRows = [], leadRows = [] }) {
  const date = dateLabel(createdAt, true);
  const subject = `Snackible CRM reminders — ${regulars} regular${regulars === 1 ? "" : "s"} to re-pitch, ${leads} lead${leads === 1 ? "" : "s"} to chase`;
  const link = BASE() ? `${BASE()}/reminders` : "/reminders";

  const regShown = regularRows.slice(0, SHOW);
  const leadShown = leadRows.slice(0, SHOW);
  const more = (shown, total) => (total > shown ? `\n…and ${total - shown} more.` : "");

  const text = [
    `Snackible CRM — reminder screen, ${date}`,
    ``,
    `REGULARS TO RE-PITCH (${regulars}) — repeat clients now well past their usual order gap:`,
    ...regShown.map((c) => `  • ${c.name}${c.owner ? ` (${c.owner})` : ""} — last order ${agoLabel(c.daysSince)}, usually every ${c.usualGap ?? "?"} days, ${money(c.revenue)} in 12m`),
    more(regShown.length, regulars),
    ``,
    `LEADS TO CHASE (${leads}) — open leads untouched for over ${leadDays} days:`,
    ...leadShown.map((l) => `  • ${l.name}${l.owner ? ` (${l.owner})` : ""} — ${l.lead_stage || "no stage"}, last touched ${l.last_touch ? dateLabel(l.last_touch, false) : "never"}`),
    more(leadShown.length, leads),
    ``,
    `Open the full list: ${link}`,
  ].filter((l) => l !== null && l !== undefined).join("\n");

  const rowsHtml = (items, cells) => items.map((it) => `<tr>${cells(it).map((c) => `<td style="padding:6px 10px;border-bottom:1px solid #eee;font-size:14px">${c}</td>`).join("")}</tr>`).join("");
  const section = (title, sub, head, body) =>
    `<h2 style="font-size:16px;margin:24px 0 4px">${esc(title)}</h2>
     <p style="margin:0 0 8px;color:#666;font-size:13px">${esc(sub)}</p>
     <table style="border-collapse:collapse;width:100%"><thead><tr>${head.map((h) => `<th style="text-align:left;padding:6px 10px;border-bottom:2px solid #ddd;font-size:12px;color:#888;text-transform:uppercase">${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;

  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:680px;margin:0 auto;color:#1a1a1a">
    <h1 style="font-size:20px;margin:0 0 2px">Snackible CRM — reminders</h1>
    <p style="margin:0;color:#666;font-size:13px">Screen run on ${esc(date)}. B2B only. These are worked out live from your orders and leads.</p>
    ${section("Regulars to re-pitch", `${regulars} repeat client${regulars === 1 ? "" : "s"} now past twice their usual order gap`, ["Client", "POC", "Last order", "Usually", "Revenue 12m"],
      rowsHtml(regShown, (c) => [`<b>${esc(c.name)}</b>`, esc(c.owner || "—"), agoLabel(c.daysSince), c.usualGap ? `${c.usualGap} days` : "—", money(c.revenue)]) + (regulars > regShown.length ? `<tr><td colspan="5" style="padding:6px 10px;color:#888;font-size:13px">…and ${regulars - regShown.length} more</td></tr>` : ""))}
    ${section("Leads to chase", `${leads} open lead${leads === 1 ? "" : "s"} untouched for over ${leadDays} days`, ["Lead", "POC", "Stage", "Last touched"],
      rowsHtml(leadShown, (l) => [`<b>${esc(l.name)}</b>`, esc(l.owner || "—"), esc(l.lead_stage || "no stage"), l.last_touch ? dateLabel(l.last_touch, false) : "never"]) + (leads > leadShown.length ? `<tr><td colspan="4" style="padding:6px 10px;color:#888;font-size:13px">…and ${leads - leadShown.length} more</td></tr>` : ""))}
    <p style="margin:24px 0 0"><a href="${esc(link)}" style="background:#2f3b52;color:#fff;padding:9px 16px;border-radius:6px;text-decoration:none;font-size:14px">Open the Reminders page</a></p>
  </div>`;

  return { subject, html, text };
}
