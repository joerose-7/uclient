// UClient AI helper: company briefs, email drafts and call summaries.
// It refuses to run until a director turns AI on in Settings, checks the team
// list and a monthly limit, and only returns text. It cannot send anything.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const cut = (v: unknown, n: number) => String(v ?? "").slice(0, n);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: on } = await admin.from("crm_settings").select("key,value").in("key", ["ai_enabled", "ai_cap", "ai_quality"]);
    const set = Object.fromEntries((on ?? []).map((r) => [r.key, r.value]));
    if (set.ai_enabled !== true) return json({ error: "AI is switched off. A director can turn it on in Settings." }, 403);

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: ud } = await admin.auth.getUser(token);
    const email = (ud?.user?.email ?? "").toLowerCase();
    if (!email) return json({ error: "Please sign in again." }, 401);
    const { data: t } = await admin.from("crm_team").select("role").eq("email", email).maybeSingle();
    if (!t || !["director", "member"].includes(t.role)) return json({ error: "Your account can't use AI here." }, 403);

    const key = (Deno.env.get("ANTHROPIC_API_KEY") ?? Deno.env.get("API_KEY") ?? "").trim().replace(/^["']|["']$/g, "");
    if (!key) return json({ error: "The club's AI key isn't set up." }, 503);
    const month = new Date().toISOString().slice(0, 7), cap = Number(set.ai_cap ?? 30);
    const { data: u } = await admin.from("crm_ai_usage").select("count").eq("email", email).eq("month", month).maybeSingle();
    const used = u?.count ?? 0;
    if (used >= cap) return json({ error: `You've used all ${cap} AI requests this month. They reset on the 1st.` }, 429);

    const b = await req.json().catch(() => ({}));
    if (!["brief", "email", "summary"].includes(b.kind)) return json({ error: "Unknown request." }, 400);
    const { data: c } = await admin.from("crm_companies").select("name,industry,website,about").eq("id", b.company_id).maybeSingle();
    if (!c) return json({ error: "Company not found." }, 404);
    const co = `Company: ${cut(c.name, 120)}. Industry: ${cut(c.industry, 80) || "unknown"}. Website: ${cut(c.website, 200) || "unknown"}. What we have on file: ${cut(c.about, 1500) || "nothing"}.`;
    const club = "UConsulting is UCLA's undergraduate consulting club. Student teams do one pro bono project a quarter: market research, pricing, growth strategy or data analysis.";
    let prompt = "";
    if (b.kind === "brief") prompt = `${club}\n${co}\nSearch the web (at most 3 searches) and write a short brief for a student about to reach out. Plain text with these parts: what the company does (2 sentences), why now (recent news, with dates), three project ideas a student team could finish in a quarter, and four open questions for an intro call. State only facts you found. If results don't clearly match this company, say so.`;
    if (b.kind === "email") {
      const { data: p } = await admin.from("crm_contacts").select("first,last,title,notes,do_not_contact").eq("id", b.contact_id).eq("company_id", b.company_id).maybeSingle();
      if (!p) return json({ error: "Choose who you're writing to." }, 400);
      if (p.do_not_contact) return json({ error: "This person is marked do not contact." }, 400);
      prompt = `${club}\n${co}\nWrite a first email from ${cut(b.my_name, 80)} (a UCLA student in the club) to ${cut(p.first + " " + p.last, 120)}, ${cut(p.title, 120) || "title unknown"}. Notes: ${cut(p.notes, 500) || "none"}. In common: ${cut((b.in_common ?? []).join(", "), 300) || "nothing known"}. Under 120 words. Open with one specific true line, offer one concrete project idea, ask for a 15-minute call. Confident, warm, no flattery, no clichés. Never invent facts. Return ONLY JSON {"subject":"","body":""}.`;
    }
    if (b.kind === "summary") prompt = `${co}\nTidy these call notes into plain text with the lines Goal, Constraints, Who decides, Open questions, Next step. Use only what the notes say and write "not discussed" where they are silent. Notes:\n${cut(b.notes, 8000)}`;

    // Economy (the default) uses the cheaper model for internal text. Emails always
    // use the stronger one, because clients read them.
    const strong = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5";
    const economy = Deno.env.get("ECONOMY_MODEL") ?? "claude-haiku-5-5";
    const model = set.ai_quality === "standard" || b.kind === "email" ? strong : economy;
    const ask = (headers: Record<string, string>) => fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", headers: { ...headers, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 1800, messages: [{ role: "user", content: prompt }], ...(b.kind === "brief" ? { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }] } : {}) }),
    });
    let r = await ask({ "x-api-key": key });
    if (r.status === 401) r = await ask({ authorization: "Bearer " + key });
    const d = await r.json();
    if (!r.ok) return json({ error: "The AI service returned an error: " + cut(d?.error?.message ?? r.status, 200) }, 502);
    await admin.from("crm_ai_usage").upsert({ email, month, count: used + 1 });
    const text = (d.content ?? []).filter((x: any) => x.type === "text").map((x: any) => x.text).join("").trim();
    if (b.kind !== "email") return json({ result: text });
    try { return json({ result: JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) }); } catch { return json({ error: "The draft came back in an unexpected format. Try again." }, 502); }
  } catch (e) { return json({ error: "Something went wrong: " + cut((e as Error)?.message ?? e, 200) }, 500); }
});
