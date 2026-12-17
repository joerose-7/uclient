/* UClient, part 3 of 3: dialogs, sending, import, and what each button does. */
'use strict';
/* ---------- dialogs ---------- */
let opener = null;
function dialog(html, wide) {
  opener = opener || document.activeElement;
  $('#layer').innerHTML = `<div class="ov"><div class="dlg ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="dt">${html}</div></div>`;
  ($('#layer [autofocus]') || $('#layer input,#layer select,#layer textarea,#layer button'))?.focus();
}
function closeDlg() { $('#layer').innerHTML = ''; compose = null; try { opener?.focus(); } catch (e) {} opener = null; }
const foot = (label, extra) => `<div class="foot">${extra || ''}<button type="button" class="btn" data-act="close">Cancel</button><button class="btn pri" type="submit">${label}</button></div>`;
function ask(title, text, yes, fn, word) { dialog(`<h2 id="dt">${title}</h2><p>${text}</p><form id="askform">${word ? field(`Type ${word} to confirm`, `<input name="w" autocomplete="off" autofocus>`) : ''}${foot(yes)}</form>`); $('#askform').onsubmit = async ev => { ev.preventDefault(); if (word && low(new FormData(ev.target).get('w')) !== low(word)) return toast('Type ' + word + ' to confirm.'); closeDlg(); await fn(); render(); }; }
const dupHtml = (name, email) => { const m = matches(name, email); return m.length ? `<div class="banner"><strong>${m.some(x => x.exact) ? 'Already in UClient' : 'Similar companies'}</strong><ul class="mini">${m.map(({c, person:p}) => `<li><div>${link(c)} ${stageChip(c)}<div class="meta">${esc([p && person(p) + ' has this email', ownerText(c) || 'Unclaimed', c.quarter, c.archived && 'Archived'].filter(Boolean).join(' · '))}</div></div></li>`).join('')}</ul></div>` : ''; };
function addDialog(name) {
  dialog(`<h2 id="dt">Add a company</h2><form id="addform">${field('Company', `<input name="name" id="addname" required autofocus value="${esc(name || '')}" data-in="dup" autocomplete="off">`)}<div id="dups">${name ? dupHtml(name) : ''}</div><div class="row"><label>Industry<select name="industry">${opt('', 'Choose one', '')}${INDUSTRIES.map(i => opt(i, i, '')).join('')}</select></label><label>Website<input name="website" placeholder="company.com"></label></div><h3>Who to write to <span class="hint">optional</span></h3><div class="row"><label>First name<input name="first"></label><label>Last name<input name="last"></label></div><div class="row"><label>Title<input name="title"></label><label>Email<input name="email" type="email" id="addemail" data-in="dup"></label></div>${field('In common with them', '<input name="conn" placeholder="UCLA, hometown, past internship">', 'separate with commas')}<label class="check"><input type="checkbox" name="claim" checked> Claim it for me</label>${foot('Add company')}</form>`);
}
const split = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
function personDialog(co, id) {
  const p = id ? IX.person.get(id) : {connections:[]}, v = k => esc(p[k] || ''), ro = canEdit() ? '' : 'disabled';
  dialog(`<h2 id="dt">${id ? esc(person(p)) : 'Add a person'}</h2><form id="personform" data-co="${co}" data-id="${id || ''}"><fieldset ${ro}><div class="row"><label>First name<input name="first" value="${v('first')}" required autofocus></label><label>Last name<input name="last" value="${v('last')}"></label></div><div class="row"><label>Title<input name="title" value="${v('title')}"></label><label>Phone<input name="phone" value="${v('phone')}"></label></div>${field('Email', `<input name="email" type="email" value="${v('email')}">`)}${field('LinkedIn', `<input name="linkedin" value="${v('linkedin')}">`)}${field('In common with them', `<input name="conn" value="${esc(p.connections.join(', '))}">`, 'separate with commas')}${field('Notes', `<textarea name="notes">${v('notes')}</textarea>`)}<label class="check"><input type="checkbox" name="dnc" ${p.do_not_contact ? 'checked' : ''}> Do not contact this person</label></fieldset>${canEdit() ? foot('Save') : '<div class="foot"><button type="button" class="btn" data-act="close">Close</button></div>'}</form>`);
}

/* Writing an email */
let compose = null;
function composeDialog(id) {
  const c = IX.co.get(id), ppl = contactsOf(id).filter(p => p.email.includes('@') && !p.do_not_contact), cd = cadence(c);
  const purpose = c.kind === 'past' ? 'reconnect' : actsOf(id).some(isOut) || ['emailed','followed'].includes(c.stage) ? 'followup' : 'first';
  const ts = D.templates.filter(t => t.active), t = ts.find(x => x.purpose === purpose) || ts[0];
  const p = ppl[0]; compose = {id, tpl:t ? t.id : '', person:p ? p.id : '', conn:p ? p.connections.slice() : []};
  const recent = actsOf(id).filter(a => isOut(a) && gap(day(a.happened_at), today()) < 90), warn = [];
  if (c.owner && c.owner !== me.email && !claimExpired(c)) warn.push(`${esc(nameOf(c.owner))} owns this company. Check with them first.`);
  if (recent.length && recent[0].author !== me.email) warn.push(`${esc(recent[0].author_name)} emailed this company ${esc(rel(day(recent[0].happened_at)).toLowerCase())}.`);
  if (c.archived && c.legacy_owner) warn.push(`${esc(c.legacy_owner)} reached out in ${esc(c.quarter || 'an earlier quarter')}.`);
  if (!ppl.length) { dialog(`<h2 id="dt">Write to ${esc(c.name)}</h2><p>There is no one here with an email address you can write to.</p><div class="foot"><button class="btn" data-act="close">Cancel</button><button class="btn pri" data-act="person" data-co="${id}">Add a person</button></div>`); return; }
  dialog(`<h2 id="dt">Write to ${esc(c.name)}</h2>${warn.map(w => `<div class="banner err">${w}</div>`).join('')}<form id="composeform" data-id="${id}"><div class="row"><label>To<select name="person" data-ch="cperson">${ppl.map(x => opt(x.id, person(x) + ' · ' + x.email, p.id)).join('')}</select></label><label>Template<select name="tpl" data-ch="ctpl">${ts.map(x => opt(x.id, x.name, compose.tpl)).join('')}</select></label></div>${field('In common', `<input name="conn" id="cconn" data-in="cconn" value="${esc(compose.conn.join(', '))}">`, '<span id="cpts"></span>')}${field('Subject', '<input name="subject" id="csub" data-in="ccheck">')}${field('Message', '<textarea name="body" id="cbody" rows="13" data-in="ccheck"></textarea>')}<div id="cwarn" role="status"></div><div class="foot">${aiBtn('email', id, 'Draft')}<button type="button" class="btn" data-act="draft">Save as note</button><button type="button" class="btn" data-act="close">Cancel</button><button class="btn pri" type="submit" id="csend">${launched() || DEMO ? 'Open in Gmail and log it' : 'Sending is locked'}</button></div></form>`, true);
  fillTpl();
}
function fillTpl() {
  const f = $('#composeform'); if (!f) return;
  const t = D.templates.find(x => x.id === f.tpl.value), p = IX.person.get(f.person.value), c = IX.co.get(f.dataset.id);
  const conn = split(f.conn.value), m = {first_name:p.first || 'there', company:c.name, my_name:me.name, my_first_name:me.first, in_common:conn[0] || ''};
  const fill = s => String(s || '').replace(/\{\{(\w+)\}\}/g, (x, k) => m[k] ? m[k] : x);
  if (t) { f.subject.value = fill(t.subject); f.body.value = fill(t.body); }
  checkCompose();
}
function checkCompose() {
  const f = $('#composeform'); if (!f) return;
  const n = split(f.conn.value).length, blanks = [...new Set((f.subject.value + ' ' + f.body.value).match(/\{\{\w+\}\}|\[[A-Z][A-Z _-]{2,}\]/g) || [])];
  $('#cpts').textContent = points(n) ? 'worth ' + points(n) + ' points' : 'add at least one for points';
  $('#cwarn').innerHTML = blanks.length ? `<div class="banner err">Still to fill in: ${esc(blanks.join(', '))}</div>` : /\battach(ed|ment)?\b/i.test(f.body.value) ? '<div class="banner">This mentions an attachment. Add the file in Gmail before you send.</div>' : '';
  $('#csend').disabled = !!blanks.length || !(launched() || DEMO) || !f.body.value.trim() || !f.subject.value.trim();
}
async function sendCompose(f) {
  if (!(launched() || DEMO)) return toast('Sending is locked until a director launches UClient.');
  const c = IX.co.get(f.dataset.id), p = IX.person.get(f.person.value), conn = split(f.conn.value), subject = f.subject.value, body = f.body.value, tpl = f.tpl.value, stage = c.stage, owner = c.owner, la = c.last_activity, ca = c.claimed_at;
  const cc = setting('cc', '');
  if (!DEMO) window.open('https://mail.google.com/mail/?view=cm&fs=1&to=' + enc(p.email) + (cc ? '&cc=' + enc(cc) : '') + '&su=' + enc(subject) + '&body=' + enc(body), '_blank', 'noopener');
  closeDlg();
  if (conn.join() !== p.connections.join()) await update('contacts', p.id, {connections:conn});
  const before = new Set(actsOf(c.id).map(a => a.id));
  const row = await logActivity(c, {type:'email', direction:'out', contact_id:p.id, subject, body, template_id:tpl || null, points:points(conn.length)});
  render(); if (!row) return;
  const cd = cadence(c);
  toast((DEMO ? 'Demo: Gmail would open now. ' : 'Logged. Press send in Gmail. ') + (cd ? 'Follow-up set for ' + fmtD(cd.due) + '.' : ''), async () => {
    for (const a of actsOf(c.id).filter(a => !before.has(a.id))) await remove('activities', a.id);
    await update('companies', c.id, {stage, owner, last_activity:la, claimed_at:ca}); render(); toast('Removed from the timeline.');
  });
}

/* AI: real when switched on, simulated in the demo */
const SIM = {
  brief: c => `${c.name} is a ${c.industry ? c.industry.toLowerCase() + ' ' : ''}company growing its presence in Southern California.\n\nWhy now: it recently expanded its student-facing team.\n\nPossible projects:\n• Market sizing for a campus program\n• Pricing study for a student plan\n• Competitor scan with customer interviews\n\nGood questions: What would make this quarter a success? Who else would weigh in on a student project?`,
  email: (c, p) => ({subject:`A student project idea for ${c.name}`, body:`Hi ${p.first},\n\nI saw that ${c.name} is growing its campus work, and as a UCLA student I have watched friends choose between options like yours all year.\n\nI'm with UConsulting, UCLA's student consulting club. Our teams take on one focused project a quarter at no cost, such as customer interviews or a pricing study.\n\nWould a 15-minute call next week be useful to see if there's a fit?\n\nBest,\n${me.name}`}),
  summary: () => 'Goal: understand why student sign-ups drop after week one.\nConstraints: one marketing lead, decision by the end of the month.\nOpen question: whether survey data can be shared.\nNext step: send a one-page proposal by Friday.',
};
async function runAI(kind, id, btn) {
  const c = IX.co.get(id), f = kind === 'email' ? $('#composeform') : kind === 'summary' ? $('#logform') : null;
  const p = kind === 'email' ? IX.person.get(f.person.value) : null, notes = kind === 'summary' ? f.body.value : '';
  if (kind === 'summary' && !notes.trim()) return toast('Type your rough notes first.');
  const l = btn.textContent; btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Working';
  try {
    let r;
    if (DEMO) { await new Promise(x => setTimeout(x, 900)); r = SIM[kind](c, p); }
    else {
      const { data, error } = await sb.functions.invoke('uclient-ai', {body:{kind, company_id:id, contact_id:p ? p.id : null, in_common:f && f.conn ? split(f.conn.value) : [], notes, my_name:me.name}});
      if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch (e) {} throw new Error(m); }
      r = data.result;
    }
    if (kind === 'brief') { await update('companies', id, {about:(DEMO ? 'Simulated AI brief\n' : 'AI brief, check before relying on it\n') + r}); render(); }
    if (kind === 'email') { f.subject.value = r.subject; f.body.value = r.body; checkCompose(); }
    if (kind === 'summary') f.body.value = (DEMO ? 'Simulated AI summary\n' : 'AI summary\n') + r + '\n\nMy notes:\n' + notes;
    toast(DEMO ? 'Simulated answer. No AI was called.' : 'Check the facts before you use it.');
  } catch (e) { toast(e.message || 'The AI request failed.'); }
  btn.disabled = false; btn.textContent = l;
}

function packetText(c) {
  const h = c.handoff || {}, L = [c.name + ': project handoff', '', 'PM: ' + (nameOf(c.pm_email) || 'not set'), 'Kickoff: ' + (h.kickoff ? fmtD(h.kickoff) : 'not set'), 'Client Relations contact: ' + (ownerText(c) || 'not set'), ''];
  for (const [k, l] of HAND) L.push(l.toUpperCase(), h[k] || 'Not filled in', '');
  L.push('PEOPLE', ...contactsOf(c.id).slice(0, 10).map(p => '• ' + [person(p), p.title, p.email, p.phone].filter(Boolean).join(', ')), '');
  const calls = actsOf(c.id).filter(a => ['call','meeting'].includes(a.type)); if (calls.length) L.push('CALLS AND MEETINGS', ...calls.map(a => '• ' + fmtD(day(a.happened_at)) + ': ' + a.body), '');
  const fl = IX.fl.get(c.id) || []; if (fl.length) L.push('FILES', ...fl.map(x => '• ' + x.category + ': ' + x.name + (x.url ? ' ' + x.url : ' (in UClient)')));
  return L.join('\n');
}
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

/* Spreadsheet import */
function parseRows(text) {
  const tab = text.split('\n')[0].includes('\t'), d = tab ? '\t' : ',', rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"' && !c) q = true; else if (ch === d) { r.push(c); c = ''; } else if (ch === '\n') { r.push(c.replace(/\r$/, '')); rows.push(r); r = []; c = ''; } else c += ch; }
  if (c || r.length) { r.push(c.replace(/\r$/, '')); rows.push(r); } return rows.filter(x => x.some(y => y.trim()));
}
const STAGEMAP = {'sourced':'sourced','cold emailed':'emailed','emailed':'emailed','followed up':'followed','responded':'responded','ghosted':'ghosted','not interested':'declined','save for another quarter':'later'};
let pending = null;
function checkImport() {
  const rows = parseRows($('#paste').value), hi = rows.findIndex(r => r.some(x => low(x) === 'company')); if (hi < 0) return toast('Include the header row, with a column named Company.');
  const H = rows[hi].map(low), col = (...n) => H.findIndex(h => n.some(x => h === x || h.startsWith(x))), ix = {company:col('company'), first:col('first name'), last:col('last name'), email:col('email'), linkedin:col('linkedin'), title:col('title', 'role'), industry:col('industry'), website:col('website'), notes:col('additional notes', 'notes'), conn:col('connections'), progress:col('progress', 'status'), sourcer:col('sourcer'), quarter:col('sourcing quarter', 'quarter'), about:col('brief description')};
  const seen = new Set(D.contacts.map(p => low(p.email)).filter(Boolean)), items = []; let skip = 0;
  for (const r of rows.slice(hi + 1)) { const g = k => ix[k] < 0 ? '' : String(r[ix[k]] || '').trim(); if (!g('company')) continue; const e = low(g('email')); if (e && seen.has(e)) { skip++; continue; } if (e) seen.add(e); items.push(Object.fromEntries(Object.keys(ix).map(k => [k, g(k)]))); }
  pending = items; const fresh = new Set(items.map(x => coKey(x.company)).filter(k => !IX.key.has(k))).size;
  $('#importout').innerHTML = `<div class="banner">${plural(items.length, 'person', 'people')} to add, ${plural(fresh, 'new company', 'new companies')}, ${skip} already here and skipped.</div>${items.length ? '<button class="btn pri" data-act="importrun">Import them</button>' : ''}`;
}
async function runImport() {
  const items = pending || [], cos = new Map(), people = []; pending = null;
  for (const x of items) { const k = coKey(x.company); if (!IX.key.has(k) && !cos.has(k)) cos.set(k, {id:uuid(), name:x.company, kind:'lead', stage:STAGEMAP[low(x.progress)] || 'sourced', industry:x.industry, website:x.website, about:x.about, quarter:x.quarter || quarterOf(new Date()), legacy_owner:x.sourcer, archived:false, fit:{}, handoff:{}, owner:null, next_step:'', review:'', source:'Spreadsheet import', checkin_days:90, created_by:me.email}); const id = IX.key.has(k) ? IX.key.get(k)[0].c.id : cos.get(k).id; people.push({company_id:id, first:x.first, last:x.last, email:x.email, linkedin:x.linkedin, title:x.title, phone:'', notes:x.notes, connections:split(x.conn), do_not_contact:false, legacy:{progress:x.progress, sourcer:x.sourcer, quarter:x.quarter}}); }
  if (cos.size && !await insertMany('companies', [...cos.values()])) return; if (!await insertMany('contacts', people)) return;
  render(); toast('Imported ' + plural(people.length, 'person', 'people') + '.');
}
async function mergeInto(from, to) {
  for (const t of ['contacts','activities','tasks','files']) {
    if (!DEMO) { const { error } = await sb.from('crm_' + t).update({company_id:to}).eq('company_id', from); if (error) return fail(error); }
    D[t].forEach(r => { if (r.company_id === from) r.company_id = to; });
  }
  const a = IX.co.get(from), b = IX.co.get(to), patch = {};
  for (const k of ['industry','website','about','legacy_owner']) if (!b[k] && a[k]) patch[k] = a[k];
  if (a.last_activity && (!b.last_activity || a.last_activity > b.last_activity)) patch.last_activity = a.last_activity;
  if (!a.archived && b.archived) patch.archived = false;
  if (Object.keys(patch).length) await update('companies', to, patch);
  return remove('companies', from);
}

/* ---------- actions ---------- */
const co = el => IX.co.get(el.dataset.id);
const ACT = {
  signin: () => sb.auth.signInWithOAuth({provider:'google', options:{redirectTo:SITE}}), signout: () => DEMO ? location.assign(SITE) : sb.auth.signOut({scope:'local'}), reload: () => location.reload(), close: closeDlg,
  scope: el => { S.scope = el.dataset.v; render(); }, fstatus: el => { S.f.status = el.dataset.v; S.page = 0; render(); }, page: el => { S.page += +el.dataset.v; render(); window.scrollTo(0, 0); }, tab: el => { const was = Object.fromEntries(new FormData($('#logform'))); S.tab = el.dataset.v; render(); const f = $('#logform'); for (const k of ['body','subject','next','nextdate','date','contact']) if (was[k] && f[k]) f[k].value = was[k]; }, feed: el => { S.feed = el.dataset.v; render(); }, range: el => { S.range = el.dataset.v; render(); }, set: el => { S.set = el.dataset.v; render(); }, setgo: el => { S.set = el.dataset.v; location.hash = 'settings'; }, allppl: el => { S.allPpl = el.dataset.id; render(); },
  goto: el => { S.q = ''; S.f = {...S.f, status:el.dataset.f, industry:'', owner:''}; S.page = 0; location.hash = 'companies'; if (S.view === 'companies') render(); },
  add: el => addDialog(el.dataset.name), editco: el => { const c = co(el); dialog(`<h2 id="dt">Edit ${esc(c.name)}</h2><form id="editform" data-id="${c.id}">${field('Company', `<input name="name" value="${esc(c.name)}" required autofocus>`)}<div class="row"><label>Industry<select name="industry">${opt('', 'Not tagged', c.industry)}${[...new Set([...INDUSTRIES, c.industry].filter(Boolean))].map(i => opt(i, i, c.industry)).join('')}</select></label><label>Website<input name="website" value="${esc(c.website)}"></label></div>${field('About', `<textarea name="about" rows="6">${esc(c.about)}</textarea>`)}${c.kind === 'past' ? field('Check in every', `<input type="number" min="7" name="checkin_days" value="${c.checkin_days || 90}">`, 'days') : ''}<label class="check"><input type="checkbox" name="archived" ${c.archived ? 'checked' : ''}> Archive: keep it searchable, but off the board</label>${foot('Save', isDir() ? `<button type="button" class="btn ghost" data-act="merge" data-id="${c.id}">Merge</button><button type="button" class="btn ghost" data-act="delco" data-id="${c.id}">Delete</button>` : '')}</form>`); },
  delco: el => { const c = co(el); ask('Delete ' + esc(c.name) + '?', 'This removes its people, timeline, tasks and files for everyone, and cannot be undone. Archiving keeps them.', 'Delete', async () => { if (await remove('companies', c.id)) { location.hash = 'companies'; toast('Deleted.'); } }, 'delete'); },
  merge: el => { const c = co(el), m = matches(c.name).map(x => x.c).filter(x => x.id !== c.id); dialog(`<h2 id="dt">Merge ${esc(c.name)} into another company</h2><p>Its people, timeline, tasks and files move over. ${esc(c.name)} is then removed.</p><form id="mergeform" data-id="${c.id}">${field('Keep this one', `<input name="to" list="colist" required autofocus value="${esc(m[0] ? m[0].name : '')}"><datalist id="colist">${D.companies.filter(x => x.id !== c.id).map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>`)}${foot('Merge')}</form>`); },
  claim: async el => { const c = co(el); await update('companies', c.id, {owner:me.email, claimed_at:new Date().toISOString(), archived:false}); render(); toast(c.name + ' is yours.'); },
  release: async el => { const c = co(el); await update('companies', c.id, {owner:null, claimed_at:null}); render(); toast(c.name + ' is back in the pool.'); },
  compose: el => composeDialog(el.dataset.id), person: el => personDialog(el.dataset.co, el.dataset.id),
  ghost: async el => { await setStage(co(el), 'ghosted'); render(); }, reopen: async el => { const c = co(el); await setStage(c, 'sourced'); await update('companies', c.id, {revisit_on:null}); render(); },
  nextdone: async el => { const c = co(el), o = {next_step:c.next_step, next_date:c.next_date}; await insert('activities', {company_id:c.id, type:'note', subject:'Done: ' + (c.next_step || 'next step'), author:me.email, author_name:me.name, happened_at:new Date().toISOString()}); await update('companies', c.id, {next_step:'', next_date:null}); render(); toast('Done.', async () => { await update('companies', c.id, o); render(); }); },
  taskdone: async el => { const id = el.dataset.id; await update('tasks', id, {done_at:new Date().toISOString()}); render(); toast('Task done.', async () => { await update('tasks', id, {done_at:null}); render(); }); },
  next: el => { const c = co(el); dialog(`<h2 id="dt">Next step for ${esc(c.name)}</h2><form id="nextform" data-id="${c.id}">${field('What happens next', `<input name="step" required autofocus value="${esc(c.next_step)}">`)}${field('By', `<input type="date" name="date" required value="${c.next_date || addDays(today(), 3)}">`)}${foot('Save', c.next_date ? `<button type="button" class="btn ghost" data-act="clearnext" data-id="${c.id}">Remove</button>` : '')}</form>`); },
  clearnext: async el => { const id = el.dataset.id; closeDlg(); await update('companies', id, {next_step:'', next_date:null}); render(); },
  task: el => dialog(`<h2 id="dt">Add a task</h2><form id="taskform" data-id="${el.dataset.co}">${field('Task', '<input name="title" required autofocus>')}<div class="row"><label>Due<input type="date" name="due" value="${addDays(today(), 3)}"></label><label>For<select name="who">${teamOpts(me.email, 'Nobody yet')}</select></label></div>${foot('Add')}</form>`),
  file: el => dialog(`<h2 id="dt">Add a file</h2><form id="fileform" data-id="${el.dataset.co}">${field('Link to a file in Drive', '<input name="url" placeholder="https://docs.google.com/…" autofocus>')}${field('Or upload one', '<input type="file" name="up">', 'up to 10 MB')}<div class="row"><label>Name<input name="name"></label><label>Type<select name="category">${FILECATS.map(x => opt(x, x, 'Other')).join('')}</select></label></div>${foot('Add')}</form>`),
  openfile: async el => { const f = D.files.find(x => x.id === el.dataset.id); if (DEMO) return toast('Demo files cannot be opened.'); const w = window.open('', '_blank'); const { data, error } = await sb.storage.from('crm-files').createSignedUrl(f.path, 120, {download:f.name}); if (error) { w?.close(); return toast("Couldn't open it: " + error.message); } if (w) { w.opener = null; w.location = data.signedUrl; } else location.assign(data.signedUrl); },
  delfile: el => { const f = D.files.find(x => x.id === el.dataset.id); ask('Remove ' + esc(f.name) + '?', f.path ? 'The uploaded file is deleted for everyone.' : 'The link is removed. The original file stays in Drive.', 'Remove', async () => { if (f.path && !DEMO) await sb.storage.from('crm-files').remove([f.path]); await remove('files', f.id); }); },
  delact: el => ask('Delete this entry?', 'It is removed from the timeline for everyone.', 'Delete', () => remove('activities', el.dataset.id)),
  fit: el => { const c = co(el), v = c.fit || {}; dialog(`<h2 id="dt">Project fit for ${esc(c.name)}</h2><p class="hint">1 is weak, 5 is strong.</p><form id="fitform" data-id="${c.id}">${FIT.map(([k, l, h]) => `<fieldset class="rate"><legend>${l} <span class="hint">${h}</span></legend>${[1,2,3,4,5].map(n => `<label><input type="radio" name="${k}" value="${n}" required ${+v[k] === n ? 'checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>`).join('')}${foot('Save score')}</form>`); },
  handoff: el => { const c = co(el), h = c.handoff || {}; dialog(`<h2 id="dt">PM handoff for ${esc(c.name)}</h2><form id="handform" data-id="${c.id}"><div class="row"><label>PM<select name="pm">${opt('', 'Not set', c.pm_email || '')}${D.team.map(t => opt(t.email, t.name || t.email, c.pm_email)).join('')}</select></label><label>Kickoff<input type="date" name="kickoff" value="${esc(h.kickoff || '')}"></label></div><p class="hint">To give a PM access, add them in Settings, Team first.</p>${HAND.map(([k, l]) => field(l, `<textarea name="${k}">${esc(h[k] || '')}</textarea>`)).join('')}${foot('Save')}</form>`, true); },
  packet: el => { const c = co(el); dialog(`<h2 id="dt">Handoff packet</h2><pre class="paper">${esc(packetText(c))}</pre><div class="foot"><button class="btn" data-act="close">Close</button><button class="btn" data-act="savepacket" data-id="${c.id}">Download</button><button class="btn pri" data-act="copypacket" data-id="${c.id}">Copy</button></div>`, true); },
  copypacket: async el => { try { await navigator.clipboard.writeText(packetText(co(el))); toast('Copied.'); } catch (e) { toast('Copying is blocked here. Use Download.'); } }, savepacket: el => download(co(el).name.replace(/[^\w ]/g, '') + ' handoff.txt', packetText(co(el)), 'text/plain'),
  finish: el => { const c = co(el); ask('Is the ' + esc(c.name) + ' project finished?', 'It moves to past clients, and a check-in reminder comes up every ' + (c.checkin_days || 90) + ' days.', 'Move to past clients', async () => { await update('companies', c.id, {kind:'past', last_activity:new Date().toISOString()}); await insert('activities', {company_id:c.id, type:'stage', subject:'Project finished', author:me.email, author_name:me.name, happened_at:new Date().toISOString()}); }); },
  draft: async () => { const f = $('#composeform'), c = IX.co.get(f.dataset.id), s = f.subject.value, b = f.body.value; closeDlg(); await insert('activities', {company_id:c.id, type:'note', subject:'Email draft, not sent', body:s + '\n\n' + b, author:me.email, author_name:me.name, happened_at:new Date().toISOString()}); render(); toast('Draft saved to the timeline. Nothing was sent.'); },
  ai: el => runAI(el.dataset.kind, el.dataset.id, el),
  launch: () => ask('Launch UClient?', 'Team members will be able to open emails to real clients from here. Nothing is sent automatically, and nobody is notified.', 'Launch', async () => { if (await saveSetting('launched', true)) toast('UClient is live.'); }, 'launch'),
  unlaunch: async () => { if (await saveSetting('launched', false)) { render(); toast('Sending is locked.'); } },
  aitoggle: () => aiOn() ? saveSetting('ai_enabled', false).then(() => render()) : ask('Turn AI on?', 'Each request is charged to the Claude key that UConnect uses. Quality is set to ' + (aiQuality() === 'standard' ? 'Standard, about 10¢ a brief.' : 'Economy, about 3¢ a brief.'), 'Turn on', async () => { await saveSetting('ai_enabled', true); }),
  tpl: el => { const t = D.templates.find(x => x.id === el.dataset.id) || {name:'', purpose:'first', subject:'', body:'', active:true}; dialog(`<h2 id="dt">${t.id ? 'Edit template' : 'New template'}</h2><form id="tplform" data-id="${t.id || ''}"><div class="row"><label>Name<input name="name" value="${esc(t.name)}" required autofocus></label><label>Used for<select name="purpose">${[['first','First email'],['followup','Follow-up'],['reconnect','Past client'],['other','Other']].map(([k, l]) => opt(k, l, t.purpose)).join('')}</select></label></div>${field('Subject', `<input name="subject" value="${esc(t.subject)}" required>`)}${field('Message', `<textarea name="body" rows="14" required>${esc(t.body)}</textarea>`)}<label class="check"><input type="checkbox" name="active" ${t.active ? 'checked' : ''}> Show it when writing emails</label>${foot('Save')}</form>`, true); },
  dropteam: el => { const t = D.team.find(x => x.email === el.dataset.id); ask('Remove ' + esc(t.name || t.email) + '?', 'They lose access right away. Their leads stay under their name until you reassign them.', 'Remove', async () => { if (!DEMO) { const { error } = await sb.from('crm_team').delete().eq('email', t.email); if (error) return fail(error); } D.team = D.team.filter(x => x !== t); }); },
  reviewed: async el => { await update('companies', el.dataset.id, {review:''}); render(); },
  importgo: checkImport, importrun: runImport,
  backup: () => download('uclient-backup-' + today() + '.json', JSON.stringify(D, null, 1), 'application/json'),
  csv: () => download('uclient-contacts-' + today() + '.csv', [['Company','Stage','Owner','Industry','First name','Last name','Title','Email','LinkedIn','In common','Notes','Quarter'], ...D.contacts.map(p => { const c = IX.co.get(p.company_id) || {}; return [c.name, c.stage && ST[c.stage].l, ownerText(c), c.industry, p.first, p.last, p.title, p.email, p.linkedin, p.connections.join('; '), p.notes, p.legacy?.quarter || c.quarter]; })].map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv'),
  newq: () => { const l = D.companies.filter(c => !c.archived && ['ghosted','declined'].includes(c.stage)); if (!l.length) return toast('There are no closed leads to archive.'); ask('Archive ' + plural(l.length, 'closed lead') + '?', 'They stay searchable, and you can bring any of them back.', 'Archive', async () => { for (const c of l) await update('companies', c.id, {archived:true}); toast('Archived. Ready for ' + quarterOf(new Date()) + '.'); }); },
};
const CH = {
  stage: async el => { await setStage(co(el), el.value); render(); }, owner: async el => { await update('companies', el.dataset.id, {owner:el.value || null, claimed_at:el.value ? new Date().toISOString() : null}); render(); },
  bowner: el => { S.bowner = el.value; render(); }, findustry: el => { S.f.industry = el.value; S.page = 0; render(); }, fsort: el => { S.f.sort = el.value; render(); }, dg: el => { S.dg = el.value; render(); },
  ctpl: fillTpl, cperson: el => { const p = IX.person.get(el.value); $('#cconn').value = p.connections.join(', '); fillTpl(); },
  role: async el => { const t = D.team.find(x => x.email === el.dataset.id); if (!DEMO) { const { data, error } = await sb.from('crm_team').update({role:el.value}).eq('email', t.email).select(); if (error || !data.length) return fail(error || {message:'No permission.'}); } t.role = el.value; render(); },
};
let typeT;
const IN = {
  q: el => { S.q = el.value; S.page = 0; clearTimeout(typeT); typeT = setTimeout(render, 160); }, bq: el => { S.bq = el.value; clearTimeout(typeT); typeT = setTimeout(render, 160); },
  dup: () => { $('#dups').innerHTML = dupHtml($('#addname').value, $('#addemail').value); }, cconn: checkCompose, ccheck: checkCompose,
};
const SUBMIT = {
  addform: async (f, v) => {
    const exact = matches(v.name, v.email).find(x => x.exact); if (exact && !f.dataset.ok) { f.dataset.ok = 1; f.querySelector('[type=submit]').textContent = 'Add anyway'; return toast(exact.c.name + ' is already in UClient. Open it instead, or choose Add anyway.'); }
    closeDlg(); const c = await insert('companies', {name:v.name.trim(), kind:'lead', stage:'sourced', industry:v.industry, website:v.website.trim(), about:'', quarter:quarterOf(new Date()), owner:v.claim ? me.email : null, claimed_at:v.claim ? new Date().toISOString() : null, legacy_owner:'', archived:false, fit:{}, handoff:{}, next_step:'', review:'', source:'', checkin_days:90, created_by:me.email}); if (!c) return;
    if (v.first || v.email) await insert('contacts', {company_id:c.id, first:v.first.trim(), last:v.last.trim(), title:v.title.trim(), email:v.email.trim(), phone:'', linkedin:'', notes:'', connections:split(v.conn), do_not_contact:false, legacy:{}}); location.hash = 'company/' + c.id;
  },
  editform: async (f, v) => { closeDlg(); await update('companies', f.dataset.id, {name:v.name.trim(), industry:v.industry, website:v.website.trim(), about:v.about, archived:!!v.archived, ...(v.checkin_days ? {checkin_days:+v.checkin_days} : {})}); render(); },
  personform: async (f, v) => { const r = {first:v.first.trim(), last:v.last.trim(), title:v.title.trim(), phone:v.phone.trim(), email:v.email.trim(), linkedin:v.linkedin.trim(), notes:v.notes, connections:split(v.conn), do_not_contact:!!v.dnc}; const twin = r.email && D.contacts.find(p => low(p.email) === low(r.email) && p.id !== f.dataset.id); if (twin && !f.dataset.ok) { f.dataset.ok = 1; return toast(person(twin) + ' at ' + IX.co.get(twin.company_id).name + ' already has this email. Save again to keep both.'); } closeDlg(); f.dataset.id ? await update('contacts', f.dataset.id, r) : await insert('contacts', {company_id:f.dataset.co, legacy:{}, ...r}); render(); },
  composeform: f => sendCompose(f),
  logform: async (f, v) => {
    const c = IX.co.get(f.dataset.id), t = S.tab, p = IX.person.get(v.contact);
    const row = await logActivity(c, {type:t === 'reply' ? 'email' : t, direction:t === 'email' ? 'out' : t === 'reply' ? 'in' : '', contact_id:v.contact || null, subject:v.subject || '', body:v.body || '', outcome:v.outcome || '', points:t === 'email' && p ? points(p.connections.length) : 0, happened_at:stampOn(v.date || today())});
    if (!row) return;
    if (v.next || v.nextdate) await update('companies', c.id, {next_step:v.next || 'Follow through', next_date:v.nextdate || addDays(today(), 3)});
    if (v.outcome === 'Not a fit') await setStage(c, 'declined', true); if (v.outcome === 'Not now') await setStage(c, 'later', true);
    render(); const cd = cadence(c); toast('Saved. ' + (c.kind === 'lead' ? c.name + ' is at ' + ST[c.stage].l + '.' : '') + (cd ? ' Follow-up set for ' + fmtD(cd.due) + '.' : ''));
  },
  nextform: async (f, v) => { closeDlg(); await update('companies', f.dataset.id, {next_step:v.step.trim(), next_date:v.date}); render(); },
  taskform: async (f, v) => { closeDlg(); await insert('tasks', {company_id:f.dataset.id, title:v.title.trim(), due:v.due || null, assignee:v.who || null, created_by:me.email}); render(); },
  fileform: async (f, v) => {
    const id = f.dataset.id, c = IX.co.get(id), up = f.up.files[0], url = https(v.url); if (!up && !url) return toast('Paste a link or choose a file.'); if (up && up.size > 10485760) return toast('That file is over 10 MB. Put it in Drive and link it.');
    let path = ''; if (up) { path = id + '/' + uuid() + '-' + up.name.replace(/[^\w.-]/g, '_').slice(-80); if (DEMO) path = 'demo'; else { f.querySelector('[type=submit]').disabled = true; const { error } = await sb.storage.from('crm-files').upload(path, up); if (error) { f.querySelector('[type=submit]').disabled = false; return fail(error); } } }
    closeDlg(); const name = v.name.trim() || (up ? up.name : 'Link'); await insert('files', {company_id:id, name, category:v.category, url:up ? '' : url, path, added_by:me.email}); await insert('activities', {company_id:id, type:'file', subject:v.category + ': ' + name, author:me.email, author_name:me.name, happened_at:new Date().toISOString()});
    const to = {Proposal:'proposal', SOW:'sow', 'Signed SOW':'won'}[v.category]; if (to && c.kind === 'lead' && (ST[c.stage].closed || ST[c.stage].i < ST[to].i)) await setStage(c, to); render();
  },
  fitform: async (f, v) => { closeDlg(); await update('companies', f.dataset.id, {fit:Object.fromEntries(FIT.map(([k]) => [k, +v[k]]))}); render(); },
  handform: async (f, v) => { closeDlg(); await update('companies', f.dataset.id, {pm_email:v.pm || null, handoff:{kickoff:v.kickoff, ...Object.fromEntries(HAND.map(([k]) => [k, v[k]]))}}); render(); },
  mergeform: async (f, v) => { const a = IX.co.get(f.dataset.id), b = D.companies.find(x => x.id !== a.id && low(x.name) === low(v.to)); if (!b) return toast('Choose a company from the list.'); closeDlg(); if (await mergeInto(a.id, b.id)) { toast(a.name + ' merged into ' + b.name + '.'); if (S.id === a.id) location.hash = 'company/' + b.id; else render(); } },
  teamform: async (f, v) => { const t = {email:low(v.email), name:v.name.trim(), role:v.role}; if (D.team.some(x => x.email === t.email)) return toast('They are already on the team.'); if (!DEMO) { const { error } = await sb.from('crm_team').insert(t); if (error) return fail(error); } D.team.push(t); render(); toast(t.name + ' can sign in now. They were not notified.'); },
  rhythmform: async (f, v) => { const a = await saveSetting('rhythm', {first:+v.first, second:+v.second, claim:+v.claim}), b = await saveSetting('goals', {weekly_emails:+v.weekly_emails, weekly_personal:+v.weekly_personal, quarter_emails:+v.quarter_emails}), c = await saveSetting('cc', v.cc.trim()); render(); if (a && b && c) toast('Saved.'); },
  aiform: async (f, v) => { const a = await saveSetting('ai_quality', v.quality), b = await saveSetting('ai_cap', +v.cap); render(); if (a && b) toast('Saved. AI quality is ' + (v.quality === 'standard' ? 'Standard' : 'Economy') + '.'); },
  tplform: async (f, v) => { closeDlg(); const r = {name:v.name.trim(), purpose:v.purpose, subject:v.subject, body:v.body, active:!!v.active}; f.dataset.id ? await update('templates', f.dataset.id, r) : await insert('templates', r); render(); },
  reassign: async (f, v) => { if (!v.from) return; const l = D.companies.filter(c => c.owner === v.from), t = D.tasks.filter(x => x.assignee === v.from && !x.done_at); ask('Reassign ' + plural(l.length, 'company', 'companies') + '?', `From ${esc(nameOf(v.from))} to ${esc(v.to ? nameOf(v.to) : 'the pool')}, with ${plural(t.length, 'open task')}.`, 'Reassign', async () => { for (const c of l) await update('companies', c.id, {owner:v.to || null, claimed_at:v.to ? new Date().toISOString() : null}); for (const x of t) await update('tasks', x.id, {assignee:v.to || null}); toast('Reassigned.'); }); },
};
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]'); if (b) { ev.preventDefault(); return ACT[b.dataset.act]?.(b); }
  if (ev.target.closest('.dlg a[href^="#"]')) closeDlg();
  const tr = ev.target.closest('tr[data-go]'); if (tr && !ev.target.closest('a,button,select')) location.hash = 'company/' + tr.dataset.go;
});
document.addEventListener('change', ev => { const f = CH[ev.target.dataset?.ch]; if (f) f(ev.target); });
document.addEventListener('input', ev => { const f = IN[ev.target.dataset?.in]; if (f) f(ev.target); });
document.addEventListener('submit', ev => { const f = SUBMIT[ev.target.id]; if (!f) return; ev.preventDefault(); f(ev.target, Object.fromEntries(new FormData(ev.target))); });
document.addEventListener('keydown', ev => {
  const dlg = $('#layer .dlg');
  if (dlg) { if (ev.key === 'Escape') return closeDlg(); if (ev.key === 'Tab') { const l = [...dlg.querySelectorAll('a[href],button:not(:disabled),input,select,textarea')]; if (!l.length) return; if (ev.shiftKey && document.activeElement === l[0]) { ev.preventDefault(); l[l.length - 1].focus(); } else if (!ev.shiftKey && document.activeElement === l[l.length - 1]) { ev.preventDefault(); l[0].focus(); } } return; }
  if (ev.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !document.body.classList.contains('out')) { ev.preventDefault(); location.hash = 'companies'; setTimeout(() => $('#q')?.focus(), 30); }
});
let drag = null;
document.addEventListener('dragstart', ev => { const c = ev.target.closest?.('[data-card]'); if (c) { drag = c.dataset.card; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', drag); } });
document.addEventListener('dragover', ev => { const c = drag && ev.target.closest?.('[data-drop]'); document.querySelectorAll('.col.over').forEach(x => x !== c && x.classList.remove('over')); if (c) { ev.preventDefault(); c.classList.add('over'); } });
document.addEventListener('drop', async ev => { const c = drag && ev.target.closest?.('[data-drop]'); if (c) { ev.preventDefault(); const id = drag; drag = null; await setStage(IX.co.get(id), c.dataset.drop); render(); } });
document.addEventListener('dragend', () => { drag = null; document.querySelectorAll('.col.over').forEach(x => x.classList.remove('over')); });
window.addEventListener('hashchange', () => { if (D && !location.hash.includes('access_token')) route(); });
/* Pick up teammates' changes when you come back to the tab. */
let seen = Date.now();
document.addEventListener('visibilitychange', async () => { if (document.hidden || DEMO || !D || Date.now() - seen < 6e4 || $('#layer').innerHTML || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return; seen = Date.now(); try { await loadAll(); render(); } catch (e) {} });
boot();
