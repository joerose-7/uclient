// Works out what each person has due. Mirrors the rules in js/core.js (agenda and cadence).
const DAY = 864e5;
const d = (ts) => new Date(new Date(ts).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })).toLocaleDateString("en-CA");
const plus = (s, n) => new Date(Date.parse(s + "T12:00Z") + n * DAY).toISOString().slice(0, 10);
const OPEN = ["sourced", "emailed", "followed", "responded", "call1", "call2", "proposal", "sow"];
const WARM = ["responded", "call1", "call2", "proposal", "sow"];
export const todayLA = () => d(Date.now());

export function items(data, today) {
  const r = { first: 5, second: 10, ...data.settings.rhythm }, out = [], soon = plus(today, 6);
  const add = (who, due, text) => { if (due <= soon) out.push({ who, due, text }); };
  for (const c of data.companies) {
    if (c.archived) continue;
    if (c.kind === "lead" && ["emailed", "followed"].includes(c.stage)) {
      let n = 0, last = "";
      for (const a of data.activities.filter((x) => x.company_id === c.id).sort((a, b) => (a.happened_at < b.happened_at ? 1 : -1))) {
        if (["call", "meeting"].includes(a.type) || (a.type === "email" && a.direction === "in")) break;
        if (a.type === "email" && a.direction === "out") { n++; last ||= d(a.happened_at); }
      }
      if (n === 1) add(c.owner, plus(last, r.first), c.name + ": send the first follow-up");
      if (n === 2) add(c.owner, plus(last, r.second), c.name + ": send the last follow-up");
      if (n > 2) add(c.owner, plus(last, r.second), c.name + ": no reply after three emails, close it out");
    }
    if (c.next_date && !["ghosted", "declined"].includes(c.stage)) add(c.owner, c.next_date, c.name + ": " + (c.next_step || "next step"));
    if (c.stage === "later" && c.revisit_on) add(c.owner, c.revisit_on, c.name + ": time to reopen this lead");
    if (c.kind === "past" && c.last_activity) add(c.owner, plus(d(c.last_activity), c.checkin_days || 90), c.name + ": check in with a past client");
  }
  const name = new Map(data.companies.map((c) => [c.id, c]));
  for (const t of data.tasks) if (!t.done_at && t.due && !name.get(t.company_id)?.archived) add(t.assignee, t.due, (name.get(t.company_id)?.name ? name.get(t.company_id).name + ": " : "") + t.title);
  return out.sort((a, b) => (a.due < b.due ? -1 : 1));
}
export function digest(person, all, today, site) {
  const mine = all.filter((x) => x.who === person.email), late = mine.filter((x) => x.due < today), wk = mine.filter((x) => x.due >= today);
  const list = (t, l) => (l.length ? t + "\n" + l.slice(0, 12).map((x) => "• " + x.text + " (" + x.due + ")").join("\n") + "\n\n" : "");
  return `Good morning ${(person.name || person.email).split(" ")[0]},\n\n${list("Overdue", late)}${list("This week", wk)}${mine.length ? "" : "You have nothing due this week.\n\n"}Open UClient: ${site}`;
}
export function slack(data, all, today) {
  const sent = data.activities.filter((a) => a.type === "email" && a.direction === "out" && d(a.happened_at) >= plus(today, -7)).length;
  const warm = data.companies.filter((c) => !c.archived && c.kind === "lead" && OPEN.includes(c.stage) && WARM.includes(c.stage));
  const stuck = warm.filter((c) => !(c.next_date && c.next_date >= today));
  return `UClient weekly update\n${sent} emails sent in the last 7 days, ${warm.length} warm leads, ${all.filter((x) => x.due < today).length} overdue\n${stuck.slice(0, 5).map((c) => "• " + c.name + " needs a next step").join("\n")}`.trim();
}
