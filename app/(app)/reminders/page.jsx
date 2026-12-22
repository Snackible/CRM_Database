import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { quietRegulars, staleLeads } from "@/lib/insights";
import { latestScreen } from "@/lib/reminders";
import { agoLabel, dateLabel, money, notePreview } from "@/lib/format";
import LeadStageCell from "@/components/LeadStageCell";

export const metadata = { title: "Reminders · Snackible CRM" };

const CHANNEL = "b2b";
const DAYS = [7, 14, 30, 45, 60];

export default async function RemindersPage({ searchParams }) {
  const sp = await searchParams;
  const days = DAYS.includes(Number(sp.days)) ? Number(sp.days) : 14;
  const [regulars, leads, screen] = await Promise.all([quietRegulars(50, CHANNEL), staleLeads(days, 100), latestScreen()]);

  const href = (over) => {
    const next = { days, ...over };
    const qs = new URLSearchParams(next.days !== 14 ? { days: String(next.days) } : {}).toString();
    return qs ? `/reminders?${qs}` : "/reminders";
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Reminders</h1>
          <p>Who to reach out to now: regulars that have gone quiet, and open leads waiting on a follow-up. Worked out live, B2B only.</p>
          {screen && (
            <p className="sub">Last reminder screen on {dateLabel(screen.date, false)} — {screen.regulars.toLocaleString("en-IN")} regulars, {screen.leads.toLocaleString("en-IN")} leads flagged{screen.mail_result?.sent ? ", emailed to the team" : ""}. Runs automatically every 10 days.</p>
          )}
        </div>
      </div>

      <section className="panel" aria-labelledby="repitch-h">
        <div className="panel-head">
          <h2 id="repitch-h">Regulars to re-pitch</h2>
          <span className="sub">{regulars.total.toLocaleString("en-IN")} with 3+ orders now past twice their usual gap</span>
        </div>
        {regulars.rows.length === 0 ? (
          <div className="empty"><h3>No regular is overdue</h3>Every repeat client has ordered within their usual rhythm.</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr><th>Client</th><th>Last order</th><th className="col-hide">Usually every</th><th className="num">Revenue (12m)</th><th /></tr>
              </thead>
              <tbody>
                {regulars.rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link className="name" href={`/clients/${c.id}`}>{c.name}</Link>
                      {c.owner ? <span className="sub">{c.owner}</span> : null}
                    </td>
                    <td className="nowrap late">{agoLabel(c.daysSince)}</td>
                    <td className="nowrap col-hide">{c.usualGap ? `${c.usualGap} days` : "—"}</td>
                    <td className="num nowrap">{money(c.revenue)}</td>
                    <td className="num"><Link href={`/clients/${c.id}`} className="btn sm" aria-label={`Open ${c.name}`}>Open <ArrowRight size={15} aria-hidden="true" /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="chase-h">
        <div className="panel-head">
          <h2 id="chase-h">Leads to chase</h2>
          <span className="sub">{leads.total.toLocaleString("en-IN")} open leads untouched for over {days} days, longest first</span>
        </div>
        <div className="toolbar" role="group" aria-label="Untouched threshold">
          <span className="sub-lab">Untouched for over</span>
          <span className="seg">
            {DAYS.map((d) => (
              <Link key={d} href={href({ days: d })} aria-current={days === d ? "true" : undefined} scroll={false}>{d} days</Link>
            ))}
          </span>
        </div>
        {leads.rows.length === 0 ? (
          <div className="empty"><h3>No lead is overdue</h3>Every open lead has been touched within {days} days.</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr><th>Lead</th><th className="col-hide">POC</th><th>Stage</th><th className="col-hide">Latest note</th><th>Last touched</th></tr>
              </thead>
              <tbody>
                {leads.rows.map((l) => (
                  <tr key={l.id}>
                    <td><Link className="name" href={`/clients/${l.id}`}>{l.name}</Link></td>
                    <td className="col-hide">{l.owner || <span className="muted">—</span>}</td>
                    <td><LeadStageCell id={l.id} stage={l.lead_stage} /></td>
                    <td className="col-hide" style={{ maxWidth: 420 }}>{l.last_note ? notePreview(l.last_note) : <span className="muted">No notes</span>}</td>
                    <td className="nowrap late">{l.last_touch ? dateLabel(l.last_touch, false) : "never"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
