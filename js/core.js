/* UClient, part 1 of 3: helpers, data, sign-in and automations.
   Plain scripts that share one scope, loaded in order by index.html. No build step. */
'use strict';
const CFG = window.UCLIENT_CONFIG || {};
const DEMO = new URLSearchParams(location.search).has('demo');
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const https = u => { const s = String(u || '').trim(); if (/^https?:\/\//i.test(s)) return s; return /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(s) ? 'https://' + s : ''; };
const enc = encodeURIComponent;
const SITE = location.origin + location.pathname;
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
const low = s => String(s || '').trim().toLowerCase();
const coKey = s => low(s).replace(/&/g, 'and').replace(/\(.*?\)/g, '').replace(/\b(inc|llc|corp|corporation|co|company|ltd|group|the)\b/g, '').replace(/[^a-z0-9]/g, '') || low(s);

/* ---------- dates ---------- */
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => ymd(new Date());
const pd = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const day = ts => ts ? ymd(new Date(ts)) : '';
const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d); };
const gap = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
const fmtD = s => pd(s).toLocaleDateString(undefined, {month:'short', day:'numeric', ...(pd(s).getFullYear() !== new Date().getFullYear() ? {year:'numeric'} : {})});
const rel = s => { const n = gap(today(), s); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 0 ? 'In ' + n + ' days' : plural(-n, 'day') + ' ago'; };
const weekStart = () => { const d = new Date(); return addDays(today(), -((d.getDay() + 6) % 7)); };
const quarterOf = d => ['Winter','Spring','Summer','Fall'][Math.floor(d.getMonth() / 3)] + ' ' + d.getFullYear();
const quarterStart = () => { const d = new Date(); return ymd(new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1)); };
const stampOn = date => date === today() ? new Date().toISOString() : new Date(date + 'T12:00').toISOString();

/* ---------- vocabulary ---------- */
const STAGES = [
  {k:'sourced', l:'Sourced', w:'Found a company and a person to write to. Nothing sent yet.', done:'A first email goes out'},
  {k:'emailed', l:'Cold emailed', w:'First email is out.', done:'They reply, or the follow-up date arrives'},
  {k:'followed', l:'Followed up', w:'At least one follow-up is out.', done:'They reply, or it closes as ghosted'},
  {k:'responded', l:'Responded', w:'They wrote back. Reply the same day and offer times.', done:'An intro call is booked and held'},
  {k:'call1', l:'Intro call', w:'15 minutes. They talk more than you. Learn goals, limits and timing.', done:'You can restate what they want'},
  {k:'call2', l:'Project discussion', w:'30 minutes on one possible project.', done:'They agree to see a proposal'},
  {k:'proposal', l:'Objective proposal', w:'One page: their goals, challenges and a high-level approach.', done:'They approve the direction'},
  {k:'sow', l:'SOW out', w:'Scope, deliverables, timeline and who does what.', done:'A signed SOW comes back'},
  {k:'won', l:'Won', w:'Signed. Fill in the handoff and introduce the PM.', done:'The PM runs kickoff'},
  {k:'ghosted', l:'Ghosted', w:'Three emails, no answer.', closed:1},
  {k:'declined', l:'Not interested', w:'They said no. Thank them and leave the door open.', closed:1},
  {k:'later', l:'Another quarter', w:'Good lead, wrong time. Set a date to come back.', closed:1},
];
const ST = Object.fromEntries(STAGES.map((s, i) => [s.k, {...s, i}]));
const OPEN = STAGES.filter(s => !s.closed && s.k !== 'won').map(s => s.k);
const WARM = ['responded','call1','call2','proposal','sow'];
const INDUSTRIES = ['Tech','Retail','Entertainment','Food and Beverage','Financial Services','Industrial','Healthcare','Social Impact','Government','Other'];
const FIT = [['learning','Learning value','Would members learn something they want to learn?'],['scope','Clear scope','Can it be described in two sentences?'],['feasible','Feasible','Can a student team finish it in one quarter?'],['impact','Client impact','Will the client use the result?'],['name','Recognition','Does the name help members and future outreach?']];
const FILECATS = ['Proposal','SOW','Signed SOW','Deck','Meeting notes','Other'];
const ROLES = {director:'Director', member:'CR member', exec:'Exec (view only)', pm:'PM (own client only)'};
const points = n => n >= 3 ? 4 : n === 2 ? 3 : n === 1 ? 2 : 0;
const TYPEL = {email:'Email', call:'Call', meeting:'Meeting', note:'Note', stage:'Stage', file:'File', system:'Record'};

/* ---------- state ---------- */
let sb = null, D = null, IX = null, links = [], alumni = [];
let me = {email:'', name:'', first:'', role:''};
const PAGE = 50;
const S = {view:'today', id:null, scope:'mine', q:'', f:{status:'active', industry:'', owner:'', sort:'recent'}, page:0, bq:'', bowner:'', tab:'email', set:'launch', range:'quarter', feed:'all'};
const canEdit = () => me.role === 'director' || me.role === 'member';
const isDir = () => me.role === 'director';
const setting = (k, d) => D && D.settings[k] !== undefined ? D.settings[k] : d;
const launched = () => setting('launched', false) === true;
const rhythm = () => ({first:5, second:10, claim:14, ...setting('rhythm', {})});
const goals = () => ({weekly_emails:50, weekly_personal:10, quarter_emails:1200, ...setting('goals', {})});

let toastT;
function toast(t, undo) {
  clearTimeout(toastT); document.querySelector('.toast')?.remove();
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = t;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { el.remove(); undo(); }; el.appendChild(b); }
  document.body.appendChild(el); toastT = setTimeout(() => el.remove(), undo ? 9000 : 4500);
}
const status = t => { const el = $('#status'); if (el) el.textContent = t; };

/* ---------- data: one interface, two stores (live database or demo memory) ---------- */
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2);
async function pull(table, order) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('crm_' + table).select('*').order(order || 'id').range(from, from + 999);
    if (error) throw error;
    out.push(...data); if (data.length < 1000) return out;
  }
}
async function loadAll() {
  if (DEMO) { D = window.UCLIENT_DEMO(); index(); return; }
  const [companies, contacts, activities, tasks, files, templates, team, st] = await Promise.all(
    [pull('companies'), pull('contacts'), pull('activities'), pull('tasks'), pull('files'), pull('templates'), pull('team', 'email'), pull('settings', 'key')]);
  D = {companies, contacts, activities, tasks, files, templates, team, settings:Object.fromEntries(st.map(r => [r.key, r.value]))};
  index();
  const [l, a] = await Promise.all([sb.from('shared_links').select('name,company,role,owner_name'), sb.from('alumni').select('name,company,role,grad_year')]);
  links = l.data || []; alumni = a.data || [];
}
function index() {
  const by = (rows, k) => { const m = new Map(); for (const r of rows) { const v = r[k]; if (!m.has(v)) m.set(v, []); m.get(v).push(r); } return m; };
  /* Project contacts and people with a title first, then whoever was contacted most recently. */
  const qn = q => { const m = /^(\w+) (\d{4})$/.exec(q || ''); return m ? +m[2] * 4 + ['Winter','Spring','Summer','Fall'].indexOf(m[1]) : 0; };
  D.contacts.sort((a, b) => (b.title ? 1 : 0) - (a.title ? 1 : 0) || qn(b.legacy?.quarter) - qn(a.legacy?.quarter));
  D.activities.sort((a, b) => a.happened_at < b.happened_at ? 1 : -1);
  IX = {co:new Map(D.companies.map(c => [c.id, c])), ct:by(D.contacts, 'company_id'), ac:by(D.activities, 'company_id'), tk:by(D.tasks, 'company_id'), fl:by(D.files, 'company_id'), key:by(D.companies.map(c => ({c, k:coKey(c.name)})), 'k'), person:new Map(D.contacts.map(c => [c.id, c]))};
}
const contactsOf = id => IX.ct.get(id) || [];
const actsOf = id => IX.ac.get(id) || [];
async function insert(table, row) {
  const r = {id:uuid(), ...row};
  if (!DEMO) { status('Saving…'); const { data, error } = await sb.from('crm_' + table).insert(r).select().single(); if (error) return fail(error); D[table].push(data); index(); status('All changes saved'); return data; }
  const made = {created_at:new Date().toISOString(), ...r}; D[table].push(made); index(); return made;
}
async function insertMany(table, rows) {
  rows = rows.map(r => ({id:uuid(), ...r}));
  if (!DEMO) for (let i = 0; i < rows.length; i += 400) { const { error } = await sb.from('crm_' + table).insert(rows.slice(i, i + 400)); if (error) return fail(error); }
  D[table].push(...rows); index(); return rows;
}
async function update(table, id, patch) {
  const row = D[table].find(r => r.id === id); if (!row) return;
  if (['companies','contacts','templates'].includes(table)) patch = {...patch, updated_at:new Date().toISOString()};
  if (!DEMO) { status('Saving…'); const { data, error } = await sb.from('crm_' + table).update(patch).eq('id', id).select(); if (error) return fail(error); if (!data.length) return fail({message:'You do not have permission to change this.'}); status('All changes saved'); }
  Object.assign(row, patch); index(); return row;
}
async function remove(table, id) {
  if (!DEMO) { const { data, error } = await sb.from('crm_' + table).delete().eq('id', id).select(); if (error) return fail(error); if (!data.length) return fail({message:'You do not have permission to delete this.'}); }
  D[table] = D[table].filter(r => r.id !== id);
  if (table === 'companies') for (const t of ['contacts','activities','tasks','files']) D[t] = D[t].filter(r => r.company_id !== id);
  index(); return true;
}
async function saveSetting(key, value) {
  if (!DEMO) { const { error } = await sb.from('crm_settings').upsert({key, value, updated_at:new Date().toISOString()}); if (error) { fail(error); return false; } }
  D.settings[key] = value; return true;
}
function fail(e) { status('Not saved'); toast("That didn't save: " + (e.message || 'unknown error')); return null; }

/* ---------- sign-in ---------- */
function gate(title, text, extra) { document.body.classList.add('out'); $('#main').innerHTML = `<div class="gate"><div class="brand big"><i></i>UClient</div><h1>${title}</h1><p class="sub">${text}</p>${extra || ''}</div>`; }
const demoLink = `<a class="btn" href="?demo=1">Try the demo</a>`;
async function boot() {
  if (DEMO) { me = {email:'riley@demo.test', name:'Riley Park', first:'Riley', role:'director'}; await loadAll(); return enter(); }
  if (!CFG.supabaseUrl || !window.supabase) return gate('Not connected yet', 'Add the database details to config.js to finish setup.', demoLink);
  sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);
  let started = false;
  const go = s => { if (s && !started) { started = true; setTimeout(() => start(s), 0); } };
  sb.auth.onAuthStateChange((ev, s) => { go(s); if (ev === 'SIGNED_OUT') location.replace(SITE); });
  const { data:{ session } } = await sb.auth.getSession();
  if (session) go(session);
  else gate('Every client conversation, in one place.', 'Companies, contacts, calls and next steps for UConsulting client outreach.', `<div class="acts"><button class="btn pri" data-act="signin">Sign in with Google</button>${demoLink}</div><p class="hint">The demo uses made-up companies and needs no account.</p>`);
}
async function start(session) {
  me.email = low(session.user.email);
  const { data:t, error } = await sb.from('crm_team').select('name,role').eq('email', me.email).maybeSingle();
  if (error) return gate("We couldn't load UClient", esc(error.message), '<button class="btn" data-act="reload">Try again</button>');
  if (!t) return gate('This account has no access', `You signed in as <strong>${esc(me.email)}</strong>, which is not on the UClient team list.`, `<div class="acts">${demoLink}<button class="btn ghost" data-act="signout">Sign out</button></div>`);
  const md = session.user.user_metadata || {};
  me.name = t.name || md.full_name || me.email.split('@')[0]; me.first = me.name.split(' ')[0]; me.role = t.role;
  try { await loadAll(); } catch (e) { return gate("We couldn't load your records", esc(e.message), '<button class="btn" data-act="reload">Try again</button>'); }
  enter();
}
function enter() {
  document.body.classList.remove('out'); document.body.classList.toggle('dir', isDir()); document.body.classList.toggle('pm', me.role === 'pm');
  document.body.classList.toggle('demo', DEMO);
  $('#who').textContent = me.name + ' · ' + ROLES[me.role].replace(/ \(.*/, '');
  status(DEMO ? 'Demo: nothing is saved' : 'All changes saved');
  if (!canEdit()) S.scope = 'all';
  route();
}
const VIEWS = ['today','pipeline','companies','clients','dashboard','scoreboard','handbook','settings'];
function route() {
  const [v, id] = location.hash.slice(1).split('/');
  S.id = v === 'company' ? id : null;
  if (v !== 'company') S.view = VIEWS.includes(v) ? v : (me.role === 'pm' ? 'companies' : 'today');
  if (S.view === 'settings' && !isDir()) S.view = 'today';
  render(); window.scrollTo(0, 0);
}

/* ---------- automations ---------- */
const nameOf = email => { if (!email) return ''; const t = D.team.find(x => x.email === email); return t ? (t.name || t.email) : email; };
const ownerText = c => c.owner ? nameOf(c.owner) : c.legacy_owner ? c.legacy_owner + ' (earlier)' : '';
const lastTouch = c => day(c.last_activity);
const isOpen = c => !c.archived && c.kind === 'lead' && OPEN.includes(c.stage);
const claimExpired = c => isOpen(c) && c.owner && !WARM.includes(c.stage) && (() => { const d = [lastTouch(c), day(c.claimed_at)].filter(Boolean).sort().pop(); return d && gap(d, today()) > rhythm().claim; })();
const claimable = c => isOpen(c) && (!c.owner || claimExpired(c));
/* Follow-up rhythm: counts our emails since they last answered. */
function cadence(c) {
  if (!isOpen(c) || !['emailed','followed'].includes(c.stage)) return null;
  const outs = [];
  for (const a of actsOf(c.id)) { if (a.type === 'call' || a.type === 'meeting' || (a.type === 'email' && a.direction === 'in')) break; if (a.type === 'email' && a.direction === 'out') outs.push(a); }
  if (!outs.length) return null;
  const last = day(outs[0].happened_at), r = rhythm();
  if (outs.length === 1) return {due:addDays(last, r.first), n:1, label:'Send the first follow-up', act:'compose'};
  if (outs.length === 2) return {due:addDays(last, r.second), n:2, label:'Send the last follow-up', act:'compose'};
  return {due:addDays(last, r.second), n:3, label:'No reply after three emails. Close it out', act:'ghost'};
}
function agenda(scope) {
  const out = [], T = today(), soon = addDays(T, 7);
  const mine = e => scope === 'all' || e === (scope === 'mine' ? me.email : scope);
  for (const c of D.companies) {
    if (c.archived) continue;
    const own = mine(c.owner);
    const cd = cadence(c);
    if (cd && own && cd.due <= soon) out.push({c, due:cd.due, label:cd.label, act:cd.act, kind:'Follow-up'});
    if (c.next_date && own && c.next_date <= soon && !['ghosted','declined'].includes(c.stage)) out.push({c, due:c.next_date, label:c.next_step || 'Next step', act:'nextdone', kind:'Next step'});
    if (c.stage === 'later' && c.revisit_on && own && c.revisit_on <= soon) out.push({c, due:c.revisit_on, label:'Time to reopen this lead', act:'reopen', kind:'Revisit'});
    if (c.kind === 'past' && own && c.last_activity) { const due = addDays(lastTouch(c), c.checkin_days || 90); if (due <= soon) out.push({c, due, label:'Check in with a past client', act:'compose', kind:'Reconnect'}); }
  }
  for (const t of D.tasks) if (!t.done_at && mine(t.assignee) && (!t.due || t.due <= soon)) { const c = IX.co.get(t.company_id); if (c?.archived) continue; out.push({c, t, due:t.due || soon, label:t.title, act:'taskdone', kind:'Task'}); }
  return out.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
}
const quietWarm = () => D.companies.filter(c => !c.archived && c.kind === 'lead' && WARM.includes(c.stage) && !(c.next_date && c.next_date >= today()) && (!c.last_activity || gap(lastTouch(c), today()) > 10)).sort((a, b) => ST[b.stage].i - ST[a.stage].i);
const noFollow = c => isOpen(c) && c.stage === 'emailed' && !actsOf(c.id).some(a => a.type === 'email');
function stageAfter(c, a) {
  const i = ST[c.stage].i;
  if (a.type === 'email' && a.direction === 'out') return c.stage === 'sourced' || ST[c.stage].closed ? 'emailed' : c.stage === 'emailed' ? 'followed' : c.stage;
  if (a.type === 'email' && a.direction === 'in') return i < ST.responded.i || ST[c.stage].closed ? 'responded' : c.stage;
  if (a.type === 'call' || a.type === 'meeting') return i < ST.call1.i || ST[c.stage].closed ? 'call1' : c.stage === 'call1' && actsOf(c.id).filter(x => x.type === 'call' || x.type === 'meeting').length > 1 ? 'call2' : c.stage;
  return c.stage;
}
async function logActivity(c, a) {
  const row = await insert('activities', {company_id:c.id, author:me.email, author_name:me.name, happened_at:new Date().toISOString(), ...a});
  if (!row) return null;
  const patch = {};
  if (!['stage','system','file'].includes(row.type) && (!c.last_activity || row.happened_at > c.last_activity)) patch.last_activity = row.happened_at;
  if (c.kind === 'lead') { const s = stageAfter(c, row); if (s !== c.stage) await setStage(c, s, true); }
  if (!c.owner && row.type !== 'note' && c.kind === 'lead') { patch.owner = me.email; patch.claimed_at = new Date().toISOString(); }
  if (Object.keys(patch).length) await update('companies', c.id, patch);
  return row;
}
async function setStage(c, stage, quiet) {
  if (c.stage === stage) return;
  const from = ST[c.stage].l, patch = {stage, stage_at:new Date().toISOString()};
  if (stage === 'won') { patch.kind = 'client'; patch.archived = false; }
  else if (c.kind === 'client' && c.stage === 'won') patch.kind = 'lead';
  if (stage === 'later' && !c.revisit_on) patch.revisit_on = addDays(today(), 80);
  if (OPEN.includes(stage)) patch.archived = false;
  if (!await update('companies', c.id, patch)) return;
  await insert('activities', {company_id:c.id, type:'stage', subject:from + ' → ' + ST[stage].l, author:me.email, author_name:me.name, happened_at:new Date().toISOString()});
  if (stage === 'won') {
    for (const [title, n] of [['Fill in the PM handoff', 2], ['Introduce the PM to the client by email', 4], ['Confirm the kickoff date', 7]]) await insert('tasks', {company_id:c.id, title, due:addDays(today(), n), assignee:c.owner || me.email, created_by:me.email});
    toast(c.name + ' is won. Three handoff tasks were added.');
  } else if (!quiet) toast(c.name + ' moved to ' + ST[stage].l + (stage === 'later' ? '. It comes back ' + fmtD(c.revisit_on) : ''));
}
function matches(name, email) {
  const k = coKey(name), e = low(email), hits = new Map();
  if (k.length > 1) for (const c of D.companies) { const q = coKey(c.name); if (q === k) hits.set(c.id, {c, exact:true}); else if (k.length > 3 && q.length > 3 && (q.startsWith(k) || k.startsWith(q))) hits.set(c.id, {c}); }
  if (e.includes('@')) for (const p of D.contacts) if (low(p.email) === e) hits.set(p.company_id, {c:IX.co.get(p.company_id), exact:true, person:p});
  return [...hits.values()].sort((a, b) => (b.exact ? 1 : 0) - (a.exact ? 1 : 0)).slice(0, 5);
}
const fitScore = c => { const v = FIT.map(([k]) => +((c.fit || {})[k] || 0)); return v.every(Boolean) ? Math.round(v.reduce((a, b) => a + b) / (FIT.length * 5) * 100) : null; };
const fitWord = n => n >= 80 ? 'Strong fit' : n >= 60 ? 'Worth pursuing' : n >= 45 ? 'Needs reshaping' : 'Weak fit';
const whoKnows = c => { const k = coKey(c.name); return k ? [...links.filter(l => coKey(l.company) === k).map(l => ({n:l.name, r:l.role, via:l.owner_name + ' knows them'})), ...alumni.filter(a => coKey(a.company) === k).map(a => ({n:a.name, r:a.role, via:'UC alum' + (a.grad_year ? ' ' + a.grad_year : '')}))] : []; };

