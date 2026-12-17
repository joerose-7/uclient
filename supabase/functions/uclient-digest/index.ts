// UClient Monday digest: one email per person, one Slack post for the team.
// NOT deployed or scheduled by default. It refuses to run unless a director has
// launched UClient, digest_enabled is true, and the caller knows DIGEST_SECRET.
// It only ever writes to people on the UClient team list, never to a client.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { digest, items, slack, todayLA } from "./build.js";

const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  const secret = Deno.env.get("DIGEST_SECRET") ?? "";
  if (!secret || req.headers.get("x-digest-secret") !== secret) return reply({ error: "Not allowed" }, 401);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const all = async (t: string, order: string) => { const out: any[] = []; for (let i = 0; ; i += 1000) { const { data, error } = await db.from(t).select("*").order(order).range(i, i + 999); if (error) throw error; out.push(...data); if (data.length < 1000) return out; } };
  const settings = Object.fromEntries((await all("crm_settings", "key")).map((r) => [r.key, r.value]));
  if (settings.launched !== true || settings.digest_enabled !== true) return reply({ sent: 0, reason: "Reminders are switched off" });
  const data = { settings, companies: await all("crm_companies", "id"), activities: await all("crm_activities", "id"), tasks: await all("crm_tasks", "id") };
  const team = (await all("crm_team", "email")).filter((t) => ["director", "member"].includes(t.role));
  const today = todayLA(), due = items(data, today), site = Deno.env.get("UCLIENT_URL") ?? "";
  const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("DIGEST_FROM"), hook = Deno.env.get("SLACK_WEBHOOK_URL");
  const result = { emails: 0, slack: false, failed: [] as string[] };
  if (key && from) for (const p of team) {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [p.email], subject: "Your UClient week", text: digest(p, due, today, site) }) });
    r.ok ? result.emails++ : result.failed.push(p.email);
  }
  if (hook) result.slack = (await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: slack(data, due, today) }) })).ok;
  return reply(result);
});
