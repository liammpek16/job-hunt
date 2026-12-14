'use strict';
/**
 * webapp.js — the Job Hunt dashboard page (served by skills/dashboard/dashboard.js).
 *
 *   Jobs tab       New / Backlog (keyboard triage), Pipeline, Closed. Each row shows why it's
 *                  there (match chips), links to the direct apply page and a LinkedIn people
 *                  search (a plain link you click; nothing fetches LinkedIn), and the Applied
 *                  button with undo.
 *   Companies tab  paste-a-link intake + coverage %, add a company, the watchlist with tiers.
 *   Health bar     last scan, the 7am task, coverage — so a quiet day never looks broken.
 *
 * Self-contained (no external assets), dark theme. Client JS is a plain string, no build step.
 */

const APP_CSS = `
  :root{color-scheme:dark;--bg:#0b0f17;--panel:#131a26;--ink:#e5e9f0;--muted:#8b98ad;--line:#243040;--accent:#38bdf8;--good:#10b981;--warn:#f59e0b;--bad:#f87171}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 ui-sans-serif,system-ui,Segoe UI,Roboto,sans-serif}
  .wrap{max-width:1280px;margin:0 auto;padding:24px 20px}
  header{display:flex;flex-wrap:wrap;align-items:center;gap:12px;justify-content:space-between;margin-bottom:16px}
  h1{font-size:22px;margin:0}
  .health{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .pill{font-size:12px;padding:4px 10px;border-radius:999px;background:var(--panel);border:1px solid var(--line);color:var(--muted)}
  .pill.ok{color:var(--good);border-color:#10b98155}.pill.warn{color:var(--warn);border-color:#f59e0b55}
  .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px;margin-bottom:18px}
  .tile{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
  .tval{font-size:24px;font-weight:700;line-height:1}.tlabel{color:var(--muted);font-size:11px;margin-top:6px;text-transform:uppercase;letter-spacing:.04em}
  .tabs{display:flex;gap:6px;margin:0 0 12px;flex-wrap:wrap}
  .tab{background:transparent;border:1px solid var(--line);color:var(--muted);font-weight:600}
  .tab.on{background:var(--accent);color:#04121c;border-color:var(--accent)}
  .panel{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:18px}
  .panel h2{font-size:13px;margin:0 0 12px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
  label{display:block;font-size:11px;color:var(--muted);margin:0 0 4px;text-transform:uppercase;letter-spacing:.04em}
  input,select{background:#0e1420;border:1px solid var(--line);color:var(--ink);border-radius:8px;padding:8px 10px;font:inherit;width:100%}
  select.inline{width:auto;padding:4px 8px;font-size:12px}
  .grid{display:grid;grid-template-columns:3fr 2fr 90px auto;gap:10px;align-items:end}
  .grid2{display:grid;grid-template-columns:3fr 90px auto;gap:10px;align-items:end}
  button{background:var(--accent);color:#04121c;border:0;border-radius:8px;padding:7px 12px;font:inherit;font-weight:700;cursor:pointer;white-space:nowrap}
  button:hover{filter:brightness(1.08)}button:disabled{opacity:.5;cursor:default}
  button.ghost{background:#1c2536;color:var(--ink);font-weight:600}
  button.small{padding:4px 9px;font-size:12px}
  .note{font-size:12px;color:var(--muted);margin-top:8px}
  .kbd{font:11px ui-monospace,Consolas,monospace;border:1px solid var(--line);border-radius:4px;padding:0 5px;color:var(--ink)}
  .tablewrap{overflow-x:auto}
  table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px 8px;border-bottom:1px solid var(--line);font-size:13px;vertical-align:top}
  th{color:var(--muted);font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap}
  tr.sel td{background:#1a2333}tr.sel td:first-child{box-shadow:inset 3px 0 0 var(--accent)}
  .muted{color:var(--muted)}.nowrap{white-space:nowrap}
  .chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
  .chip{font-size:11px;padding:0 7px;border-radius:999px;background:#1c2536;color:var(--muted)}
  .chip.ok{background:#10b98122;color:var(--good)}.chip.warn{background:#f59e0b22;color:var(--warn)}
  .tier{display:inline-block;font-size:11px;font-weight:700;border-radius:6px;padding:0 6px;margin-left:6px;background:#1c2536}
  .tier.A{color:#fbbf24}.tier.B{color:var(--accent)}.tier.C{color:var(--muted)}
  .status{font-size:12px;font-weight:600}
  .actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
  .detail{background:#0e1420;border:1px solid var(--line);border-radius:8px;padding:12px;margin:4px 0}
  .detail pre{white-space:pre-wrap;font:12px/1.6 ui-sans-serif,system-ui,sans-serif;max-height:300px;overflow:auto;margin:6px 0}
  .empty{color:var(--muted);text-align:center;padding:32px}
  .msg{font-size:12px;margin-top:8px}.msg.err{color:var(--bad)}.msg.ok{color:var(--good)}
  .hidden{display:none}
  .resumebox{border-bottom:1px solid var(--line);padding-bottom:12px;margin-bottom:10px}
  .rgrid{display:grid;grid-template-columns:minmax(280px,1fr) minmax(320px,1.2fr);gap:14px;align-items:start}
  .diff{border:1px solid var(--line);border-radius:8px;padding:8px;margin-bottom:8px;font-size:12px}
  .diff .role{color:var(--muted);font-size:11px;margin-bottom:4px}
  .diff .del{color:#fca5a5;text-decoration:line-through;text-decoration-color:#f8717188;margin-bottom:4px}
  .diff .add{color:#86efac}
  .docxbox{background:#e5e7eb;border-radius:8px;max-height:780px;overflow:auto;color:#111}
  .docxbox .docx-wrapper{background:#e5e7eb;padding:12px}
  details{margin-top:6px}summary{cursor:pointer;font-size:12px}
  @media(max-width:980px){.rgrid{grid-template-columns:1fr}}
  @media(max-width:760px){.grid,.grid2{grid-template-columns:1fr}}
`;

const APP_JS = `
'use strict';
const $ = (s, r=document) => r.querySelector(s);
const esc = (s) => String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function jget(u){ const r = await fetch(u); const j = await r.json().catch(()=>({})); if(!r.ok) throw new Error(j.error||('HTTP '+r.status)); return j; }
async function jpost(u,b){ const r = await fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b||{})}); const j = await r.json().catch(()=>({})); if(!r.ok) throw new Error(j.error||('HTTP '+r.status)); return j; }

const STATE = { tab:'jobs', view:'new', jobs:[], sel:0, open:new Set(), resumes:[], companies:null, cfilter:'all' };
const VIEWS = [['new','New'],['backlog','Backlog'],['pipeline','Pipeline'],['closed','Closed']];
const LATER = ['screening','interview','offer','rejected','withdrawn','ghosted'];

function ago(iso){ if(!iso) return ''; const d = (Date.now()-Date.parse(iso))/864e5; if(isNaN(d)) return ''; if(d<1) return 'today'; if(d<2) return '1 d'; if(d<60) return Math.floor(d)+' d'; return Math.floor(d/30)+' mo'; }
function day(iso){ return iso ? String(iso).slice(0,10) : ''; }
function toast(text, cls){ const el = $('#flash'); el.textContent = text; el.className = 'msg '+(cls||''); }

/* ---------------- health + tiles ---------------- */
async function loadHealth(){
  try{
    const h = await jget('/api/health');
    const pills = [];
    const s = h.lastFullScan;
    if(s){
      const bad = s.errors.length;
      pills.push('<span class="pill '+(h.scanAgeHours>30?'warn':(bad?'warn':'ok'))+'">Last scan '+esc(new Date(s.at).toLocaleString())+' · '+s.scanned+'/'+s.boards+' boards · '+s.added.new+' new'+(bad?' · '+bad+' errors':'')+'</span>');
    } else pills.push('<span class="pill warn">Never scanned</span>');
    const t = h.task || {};
    pills.push(t.registered ? '<span class="pill ok">Daily scan: next '+esc(t.nextRun||'?')+'</span>' : '<span class="pill warn">Daily scan task not registered</span>');
    pills.push('<span class="pill">Watching '+h.coverage.covered+' companies</span>');
    const li = h.lastLinkedIn;
    if(li && !li.disabled) pills.push('<span class="pill '+(li.rateLimited||li.errors.length?'warn':'ok')+'" title="'+esc(li.found+' postings found, '+li.duplicates+' already on a watched board')+'">LinkedIn '+esc(new Date(li.at).toLocaleDateString())+' · '+li.added.new+' new'+(li.rateLimited?' · rate limited':'')+'</span>');
    if(h.intake.total) pills.push('<span class="pill">Coverage '+h.intake.pct+'% of '+h.intake.total+' pasted links</span>');
    pills.push('<button class="ghost small" id="scanBtn">Scan now</button>');
    pills.push('<button class="ghost small" id="liBtn" title="Search LinkedIn for your titles in NYC + US-remote (takes a few minutes)">Search LinkedIn</button>');
    $('#health').innerHTML = pills.join('');
    $('#scanBtn').onclick = scanNow;
    $('#liBtn').onclick = linkedinNow;
    const c = h.counts.byStatus, v = h.counts.views;
    const tiles = [['New',v.new],['Backlog',v.backlog],['Interested',c.interested],['Applied',c.applied],['Screening',c.screening],['Interviews',c.interview],['Offers',c.offer],['Coverage',h.intake.pct==null?'—':h.intake.pct+'%']];
    $('#tiles').innerHTML = tiles.map(([l,n])=>'<div class="tile"><div class="tval">'+esc(n)+'</div><div class="tlabel">'+l+'</div></div>').join('');
    VIEWS.forEach(([k])=>{ const el = document.querySelector('[data-view="'+k+'"] .n'); if(el) el.textContent = v[k]; });
  }catch(e){ $('#health').innerHTML = '<span class="pill warn">Health unavailable: '+esc(e.message)+'</span>'; }
}

async function linkedinNow(){
  try{ await jpost('/api/linkedin',{}); }catch(e){ toast('LinkedIn search failed: '+e.message,'err'); return; }
  pollLinkedIn();
}
async function pollLinkedIn(){
  try{
    const d = await jget('/api/linkedin'); const t = d.task; const b = $('#liBtn');
    if(t && t.state==='running'){ if(b){ b.disabled = true; b.textContent = 'Searching LinkedIn…'; } toast('Searching LinkedIn (a few minutes; requests are spaced out so LinkedIn does not block you)…'); setTimeout(pollLinkedIn, 5000); return; }
    if(t && t.state==='error'){ toast('LinkedIn search failed: '+t.error,'err'); return; }
    if(t && t.state==='done'){ const r = t.result; toast('LinkedIn: '+r.found+' postings, '+r.added.new+' new, '+r.added.backlog+' backlog, '+r.duplicates+' already on a watched board'+(r.rateLimited?' · rate limited, try again later':''), r.rateLimited?'err':'ok'); await refresh(); }
  }catch(e){}
}

async function scanNow(){
  const b = $('#scanBtn'); if(b){ b.disabled = true; b.textContent = 'Scanning…'; }
  toast('Scanning every watched board (about a minute)…');
  try{ const s = await jpost('/api/scan'); toast('Scan done: '+s.added.new+' new, '+s.added.backlog+' backlog, '+s.closed+' closed, '+s.errors.length+' errors.','ok'); }
  catch(e){ toast('Scan failed: '+e.message,'err'); }
  await refresh();
}

/* ---------------- jobs ---------------- */
function chipsHtml(j){
  const c = j.chips || {}; const out = [];
  if(c.title) out.push('<span class="chip ok">'+esc(c.title)+' ✓</span>');
  if(c.location) out.push('<span class="chip ok">'+esc(c.location)+' ✓</span>');
  const age = ago(j.posted || j.firstSeen); if(age) out.push('<span class="chip'+((Date.now()-Date.parse(j.posted||j.firstSeen))<3*864e5?' ok':'')+'">'+esc(age)+' old</span>');
  if(c.years!=null) out.push('<span class="chip'+(c.years>=4?' warn':'')+'">'+c.years+'+ yrs</span>');
  if(j.salaryMin) out.push('<span class="chip">$'+Math.round(j.salaryMin/1000)+'k'+(j.salaryMax?'–'+Math.round(j.salaryMax/1000)+'k':'+')+'</span>');
  if(j.closed) out.push('<span class="chip warn">posting closed</span>');
  if(j.latestResume) out.push(j.latestResume.status==='accepted' ? '<span class="chip ok">resume ✓</span>' : '<span class="chip">resume draft</span>');
  return '<div class="chips">'+out.join('')+'</div>';
}

function statusCell(j){
  if(['applied'].concat(LATER).includes(j.status)){
    const opts = ['applied'].concat(LATER).map(s=>'<option'+(s===j.status?' selected':'')+'>'+s+'</option>').join('');
    return '<select class="inline" data-move="'+esc(j.id)+'">'+opts+'</select>';
  }
  return '<span class="status">'+esc(j.status)+'</span>';
}

function actionsHtml(j){
  const id = esc(j.id); const a = [];
  if(j.url) a.push('<a href="'+esc(j.url)+'" target="_blank" rel="noopener">Apply ↗</a>');
  a.push('<a href="'+esc(j.linkedin)+'" target="_blank" rel="noopener" title="Opens a LinkedIn people search in your browser">Find on LinkedIn ↗</a>');
  if(j.status==='new' || j.status==='backlog'){
    a.push('<button class="small" data-set="interested" data-id="'+id+'">Interested</button>');
    a.push('<button class="ghost small" data-set="dismissed" data-id="'+id+'">Dismiss</button>');
  } else if(j.status==='interested'){
    a.push('<button class="small" data-applyform="'+id+'">Applied…</button>');
    a.push('<button class="ghost small" data-set="dismissed" data-id="'+id+'">Dismiss</button>');
  }
  if(!(j.status==='new' || j.status==='backlog') || j.closed) a.push('<button class="ghost small" data-undo="'+id+'">Undo</button>');
  a.push('<button class="ghost small" data-detail="'+id+'">'+(STATE.open.has(j.id)?'Hide':'Resume &amp; details')+'</button>');
  return '<div class="actions">'+a.join('')+'</div><div class="msg" data-msg="'+id+'"></div>'
    + '<div class="hidden" data-form="'+id+'"><div class="actions" style="margin-top:6px"><select class="inline" data-resume="'+id+'"><option value="">Resume used (optional)</option>'
    + (j.resume && !STATE.resumes.includes(j.resume) ? [j.resume].concat(STATE.resumes) : STATE.resumes).map(r=>'<option'+(j.resume===r?' selected':'')+'>'+esc(r)+'</option>').join('')
    + '</select><button class="small" data-applied="'+id+'">Mark applied</button></div></div>';
}

function rowHtml(j, i){
  const sel = (STATE.view==='new'||STATE.view==='backlog') && i===STATE.sel;
  let html = '<tr data-row="'+i+'"'+(sel?' class="sel"':'')+'>'
    + '<td class="nowrap">'+esc(j.company)+(j.tier?'<span class="tier '+esc(j.tier)+'">'+esc(j.tier)+'</span>':'')+'</td>'
    + '<td>'+(j.url?'<a href="'+esc(j.url)+'" target="_blank" rel="noopener">'+esc(j.title)+'</a>':esc(j.title))+chipsHtml(j)+'</td>'
    + '<td class="muted">'+esc(j.location)+'</td>'
    + '<td class="nowrap muted">'+esc(day(j.posted||j.firstSeen))+'</td>'
    + '<td class="muted">'+esc(j.ats||'')+'</td>'
    + '<td>'+statusCell(j)+'</td>'
    + '<td class="nowrap">'+esc(day(j.appliedAt))+(j.followUpAt&&j.status==='applied'?'<div class="muted" style="font-size:11px">follow up '+esc(day(j.followUpAt))+'</div>':'')+'</td>'
    + '<td class="muted">'+esc(j.resume||'')+'</td>'
    + '<td class="nowrap muted">'+esc(ago(j.lastUpdate))+'</td>'
    + '<td>'+actionsHtml(j)+'</td></tr>';
  if(STATE.open.has(j.id)) html += '<tr><td colspan="10"><div class="detail" data-detailbox="'+esc(j.id)+'">Loading…</div></td></tr>';
  return html;
}

function renderJobs(){
  const head = '<tr><th>Company</th><th>Role</th><th>Location</th><th>Posted</th><th>ATS</th><th>Status</th><th>Applied</th><th>Resume</th><th>Last update</th><th>Actions</th></tr>';
  const body = STATE.jobs.length ? STATE.jobs.map(rowHtml).join('') : '<tr><td colspan="10"><div class="empty">'+(STATE.view==='new'?'Nothing new. The scan runs daily at 7am; check Backlog or hit Scan now.':'Nothing here.')+'</div></td></tr>';
  $('#jobs').innerHTML = '<div class="tablewrap"><table><thead>'+head+'</thead><tbody>'+body+'</tbody></table></div>';
  for(const id of STATE.open) hydrateDetail(id);
  const r = document.querySelector('tr.sel'); if(r) r.scrollIntoView({block:'nearest'});
}

async function hydrateDetail(id){
  const el = document.querySelector('[data-detailbox="'+CSS.escape(id)+'"]'); if(!el) return;
  try{
    const d = await jget('/api/job?id='+encodeURIComponent(id));
    const ev = (d.events||[]).map(e=>{ const m = e.data && e.data.email; const em = m ? ' · <a href="'+esc(m.url||'#')+'" target="_blank" rel="noopener">'+esc(m.subject||'email')+'</a>'+(e.data.summary?' <span class="muted">'+esc(e.data.summary)+'</span>':'') : (e.data && e.data.ghost ? ' · '+esc(e.data.ghost) : '');
      return '<div class="muted" style="font-size:12px">'+esc(day(e.at))+' · '+esc(e.kind)+(e.to_status?' → '+esc(e.to_status):'')+' ('+esc(e.cause||'')+')'+em+'</div>'; }).join('');
    el.innerHTML = '<div class="resumebox" data-resumebox="'+esc(id)+'">Loading resume…</div>'
      + '<details><summary class="muted">Job description'+(d.jdSnapshot?' (saved when you applied)':'')+'</summary><pre>'+esc((d.jdSnapshot||d.description||'(no description)').slice(0,8000))+'</pre></details>'
      + '<details><summary class="muted">History</summary>'+ev+'</details>';
    loadResume(id);
  }catch(e){ el.textContent = 'Could not load: '+e.message; }
}

/* ---------------- tailored resume ---------------- */
const RSEL = {};       // jobId → selected resume id
const POLLS = {};      // jobId → timer
let vendorLoading = null;
function loadVendor(){
  if(window.docx && window.docx.renderAsync) return Promise.resolve();
  if(vendorLoading) return vendorLoading;
  const add = (src) => new Promise((ok, bad)=>{ const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ()=>bad(new Error('could not load '+src)); document.head.appendChild(s); });
  vendorLoading = add('/vendor/jszip.min.js').then(()=>add('/vendor/docx-preview.min.js'));
  return vendorLoading;
}

async function loadResume(id){
  const box = document.querySelector('[data-resumebox="'+CSS.escape(id)+'"]'); if(!box) return;
  let st;
  try{ st = await jget('/api/resume?id='+encodeURIComponent(id)); }catch(e){ box.textContent = 'Could not load resume: '+e.message; return; }
  clearTimeout(POLLS[id]);
  const running = st.task && st.task.state==='running';
  if(running) POLLS[id] = setTimeout(()=>loadResume(id), 3000);
  if(st.task && st.task.state==='done' && st.task.resumeId && RSEL[id]==null) RSEL[id] = st.task.resumeId;
  const list = st.resumes || [];
  const r = list.find(x=>x.id===RSEL[id]) || list[0];
  if(r) RSEL[id] = r.id;
  let h = '<div class="resumehead"><b>Tailored resume</b>';
  if(list.length) h += ' <select class="inline" data-version="'+esc(id)+'">'+list.map(x=>'<option value="'+x.id+'"'+(r&&x.id===r.id?' selected':'')+'>'+esc(x.path.split('/').pop())+(x.status==='accepted'?' ✓':'')+' · '+esc(day(x.createdAt))+'</option>').join('')+'</select>';
  h += '</div><div class="actions" style="margin:8px 0"><input class="inline" style="max-width:420px" data-note="'+esc(id)+'" placeholder="Note for Claude (optional), e.g. lead with customer-facing work">'
    + '<button class="small" data-gen="'+esc(id)+'"'+(running?' disabled':'')+'>'+(running?'Generating… (20–90 s)':(list.length?'Regenerate':'Generate tailored resume'))+'</button></div>';
  if(st.task && st.task.state==='error') h += '<div class="msg err">Generation failed: '+esc(st.task.error)+'</div>';
  if(r){
    const gained = (r.keywords||[]).filter(k=>!k.before&&k.after).map(k=>k.term), lost = (r.keywords||[]).filter(k=>k.before&&!k.after).map(k=>k.term);
    h += '<div class="chips" style="margin:6px 0">'
      + '<span class="chip '+(r.atsAfter>=r.atsBefore?'ok':'warn')+'">JD keywords '+r.atsBefore+'% → '+r.atsAfter+'%</span>'
      + gained.map(k=>'<span class="chip ok">+ '+esc(k)+'</span>').join('') + lost.map(k=>'<span class="chip warn">− '+esc(k)+'</span>').join('')
      + '<span class="chip">'+r.edits.length+' bullet(s) rewritten</span>'
      + (r.status==='accepted'?'<span class="chip ok">accepted</span>':'<span class="chip">draft</span>') + '</div>';
    if(r.summary) h += '<div class="muted" style="font-size:12px;margin-bottom:6px">'+esc(r.summary)+(r.note?' <i>(note: '+esc(r.note)+')</i>':'')+'</div>';
    h += (r.warnings||[]).map(w=>'<div class="msg" style="color:var(--warn)">⚠ '+esc(w)+'</div>').join('');
    h += (r.rejected||[]).map(x=>'<div class="msg err">✕ rejected '+esc(x.id)+': '+esc(x.reason)+'</div>').join('');
    h += '<div class="actions" style="margin:8px 0">'
      + (r.status!=='accepted'?'<button class="small" data-accept="'+r.id+'" data-job="'+esc(id)+'">Accept</button>':'')
      + '<button class="ghost small" data-open="'+r.id+'">Open in Word</button>'
      + '<a href="/api/resume/file?rid='+r.id+'&download=1">Download .docx</a>'
      + (r.pdfPath?'<a target="_blank" href="/api/resume/file?rid='+r.id+'&type=pdf">PDF ↗</a>':'') + '</div>';
    h += '<div class="rgrid"><div><div class="muted" style="font-size:11px;text-transform:uppercase;margin-bottom:4px">Changed bullets</div>'
      + (r.edits.length ? r.edits.map(x=>'<div class="diff"><div class="role">'+esc(x.role||'')+'</div><div class="del">'+esc(x.before)+'</div><div class="add">'+esc(x.after)+'</div></div>').join('') : '<div class="muted">No bullets changed.</div>')
      + '</div><div><div class="muted" style="font-size:11px;text-transform:uppercase;margin-bottom:4px">Preview <span data-pages="'+r.id+'"></span></div><div class="docxbox" data-preview="'+r.id+'">'+(r.pdfPath?'':'Rendering…')+'</div></div></div>';
  } else if(!running) h += '<div class="muted">No tailored resume yet. Claude rewrites the bullets of your base resume for this job; you review the changes here before anything is used.</div>';
  box.innerHTML = h;
  if(r) renderPreview(r);
}

async function renderPreview(r){
  const el = document.querySelector('[data-preview="'+r.id+'"]'); if(!el) return;
  if(r.pdfPath){ el.innerHTML = '<iframe src="/api/resume/file?rid='+r.id+'&type=pdf" style="width:100%;height:760px;border:0;background:#fff"></iframe>'; return; }
  try{
    await loadVendor();
    const buf = await (await fetch('/api/resume/file?rid='+r.id)).arrayBuffer();
    el.innerHTML = '';
    await window.docx.renderAsync(buf, el, null, { inWrapper:true, breakPages:true, ignoreLastRenderedPageBreak:false });
    const wrap = el.querySelector('.docx-wrapper'), page = el.querySelector('section.docx');
    if(wrap && page && page.offsetWidth) wrap.style.zoom = Math.min(1, (el.clientWidth - 24) / page.offsetWidth); // fit the page to the panel
    const pages = el.querySelectorAll('section.docx').length;
    const tag = document.querySelector('[data-pages="'+r.id+'"]');
    if(tag) tag.innerHTML = pages > 1 ? '<span class="chip warn">about '+pages+' pages</span>' : '<span class="chip ok">1 page</span>';
  }catch(e){ el.textContent = 'Preview unavailable ('+e.message+'). Use Open in Word.'; }
}

async function loadJobs(){
  const j = await jget('/api/jobs?view='+STATE.view);
  STATE.jobs = j.jobs || [];
  STATE.sel = Math.max(0, Math.min(STATE.sel, STATE.jobs.length-1));
  renderJobs();
}

async function setStatus(id, status){
  try{ await jpost('/api/jobs/status',{id,status}); toast(status==='dismissed'?'Dismissed. Press u to undo.':'Moved to '+status+'.','ok'); }
  catch(e){ toast(e.message,'err'); }
  await refresh();
}

async function undo(id){
  try{ const r = await jpost('/api/jobs/undo',{id}); toast('Undone: back to '+r.job.status+'.','ok'); }
  catch(e){ toast(e.message,'err'); }
  await refresh();
}
let lastChanged = null;

/* ---------------- companies ---------------- */
async function loadCompanies(){
  const d = await jget('/api/companies'); STATE.companies = d;
  const cov = d.intake;
  $('#coverageNote').innerHTML = cov.total ? 'Coverage: the dashboard already had <b>'+cov.had+' of '+cov.total+'</b> postings you pasted ('+cov.pct+'%).' : 'Paste any posting you find elsewhere (LinkedIn included). The link is never opened; its company is added to the watchlist and its board scanned.';
  renderCompanies();
}

function renderCompanies(){
  const d = STATE.companies; if(!d) return;
  let list = d.companies.filter(c=>!c.blocked);
  if(STATE.cfilter==='covered') list = list.filter(c=>c.covered);
  if(STATE.cfilter==='none') list = list.filter(c=>!c.covered);
  list.sort((a,b)=>(a.tier>b.tier?1:a.tier<b.tier?-1:0) || b.openMatches-a.openMatches || a.name.localeCompare(b.name));
  const rows = list.map(c=>'<tr><td>'+esc(c.name)+(c.origin&&c.origin!=='seed'?' <span class="chip">'+esc(c.origin)+'</span>':'')+'</td>'
    + '<td><select class="inline" data-tier="'+esc(c.name)+'">'+['A','B','C'].map(t=>'<option'+(t===c.tier?' selected':'')+'>'+t+'</option>').join('')+'</select></td>'
    + '<td>'+(c.covered?esc(c.ats)+' <span class="muted">/'+esc(c.slug)+'</span>':(c.ats==='none'?'<span class="muted">not covered</span> <a target="_blank" rel="noopener" href="https://www.google.com/search?q='+encodeURIComponent(c.name+' careers')+'">careers ↗</a>':'<span class="muted">unchecked</span>'))+'</td>'
    + '<td>'+c.openMatches+'</td><td>'+c.opened30+'</td><td class="muted">'+(c.jobs!=null?c.jobs:'')+'</td><td class="muted nowrap">'+esc(ago(c.lastScanned))+'</td></tr>').join('');
  const cv = d.coverage;
  $('#companies').innerHTML = '<div class="note" style="margin:0 0 8px">'+cv.covered+' covered · '+cv.notCovered+' not covered · '+cv.unchecked+' unchecked · '+d.blocklist.length+' blocklisted</div>'
    + '<div class="tablewrap"><table><thead><tr><th>Company</th><th>Tier</th><th>Board</th><th>Open matches</th><th>New in 30 d</th><th>Jobs on board</th><th>Last scanned</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
}

async function runIntake(){
  const b = $('#intakeBtn'); b.disabled = true; $('#intakeMsg').className='msg'; $('#intakeMsg').textContent = 'Working…';
  try{
    const r = await jpost('/api/intake',{ url:$('#intakeUrl').value.trim(), company:$('#intakeCompany').value.trim(), tier:$('#intakeTier').value });
    $('#intakeMsg').className = 'msg ok'; $('#intakeMsg').textContent = r.message; $('#intakeUrl').value=''; $('#intakeCompany').value='';
    await loadCompanies(); await loadHealth();
  }catch(e){ $('#intakeMsg').className='msg err'; $('#intakeMsg').textContent = e.message; }
  b.disabled = false;
}

async function runAddCompany(){
  const b = $('#addBtn'); b.disabled = true; $('#addMsg').className='msg'; $('#addMsg').textContent = 'Looking for its job board…';
  try{
    const r = await jpost('/api/companies',{ name:$('#addName').value.trim(), tier:$('#addTier').value });
    $('#addMsg').className = 'msg ok'; $('#addMsg').textContent = r.message; $('#addName').value='';
    await loadCompanies(); await loadHealth();
  }catch(e){ $('#addMsg').className='msg err'; $('#addMsg').textContent = e.message; }
  b.disabled = false;
}

/* ---------------- wiring ---------------- */
function showTab(t){
  STATE.tab = t;
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('on', b.dataset.tab===t));
  $('#jobsTab').classList.toggle('hidden', t!=='jobs'); $('#companiesTab').classList.toggle('hidden', t!=='companies');
  if(t==='companies'){ loadCompanies(); pollDiscover(); }
}
function showView(v){
  STATE.view = v; STATE.sel = 0; STATE.open.clear();
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('on', b.dataset.view===v));
  $('#kbdHelp').classList.toggle('hidden', !(v==='new'||v==='backlog'));
  STATE.jobs = []; $('#jobs').innerHTML = '<div class="empty">Loading…</div>';
  loadJobs();
}
async function refresh(){ await Promise.all([loadJobs(), loadHealth(), loadMail()]); }

document.addEventListener('click', async (e)=>{
  const t = e.target;
  if(t.closest('[data-tab]')){ showTab(t.closest('[data-tab]').dataset.tab); return; }
  if(t.closest('[data-view]')){ showView(t.closest('[data-view]').dataset.view); return; }
  const set = t.closest('[data-set]'); if(set){ lastChanged = set.dataset.id; await setStatus(set.dataset.id, set.dataset.set); return; }
  const un = t.closest('[data-undo]'); if(un){ await undo(un.dataset.undo); return; }
  const af = t.closest('[data-applyform]'); if(af){ const f = document.querySelector('[data-form="'+CSS.escape(af.dataset.applyform)+'"]'); f.classList.toggle('hidden'); return; }
  const ap = t.closest('[data-applied]'); if(ap){
    const id = ap.dataset.applied; const sel = document.querySelector('[data-resume="'+CSS.escape(id)+'"]');
    try{ await jpost('/api/jobs/applied',{id, resume: sel ? sel.value : ''}); toast('Marked applied. Follow-up set for 7 days; the JD is saved.','ok'); }
    catch(err){ toast(err.message,'err'); }
    await refresh(); return; }
  const dt = t.closest('[data-detail]'); if(dt){ const id = dt.dataset.detail; if(STATE.open.has(id)) STATE.open.delete(id); else STATE.open.add(id); renderJobs(); return; }
  const gen = t.closest('[data-gen]'); if(gen){ const id = gen.dataset.gen; const note = document.querySelector('[data-note="'+CSS.escape(id)+'"]');
    try{ RSEL[id] = null; await jpost('/api/resume/generate',{id, note: note ? note.value.trim() : ''}); }catch(err){ toast(err.message,'err'); }
    loadResume(id); return; }
  const acc = t.closest('[data-accept]'); if(acc){
    try{ await jpost('/api/resume/accept',{rid:Number(acc.dataset.accept)}); toast('Accepted: this resume is now the one recorded for the job.','ok'); }catch(err){ toast(err.message,'err'); }
    await refresh(); return; }
  const op = t.closest('[data-open]'); if(op){ try{ const r = await jpost('/api/resume/open',{rid:Number(op.dataset.open)}); toast('Opened '+r.opened+'.','ok'); }catch(err){ toast(err.message,'err'); } return; }
  const row = t.closest('tr[data-row]'); if(row && !t.closest('a,button,select')){ STATE.sel = Number(row.dataset.row); renderJobs(); }
});

document.addEventListener('change', async (e)=>{
  const mv = e.target.closest('[data-move]'); if(mv){ await setStatus(mv.dataset.move, mv.value); return; }
  const ver = e.target.closest('[data-version]'); if(ver){ RSEL[ver.dataset.version] = Number(ver.value); loadResume(ver.dataset.version); return; }
  const tr = e.target.closest('[data-tier]'); if(tr){ try{ await jpost('/api/companies/tier',{name:tr.dataset.tier, tier:tr.value}); toast(tr.dataset.tier+' is now tier '+tr.value+'.','ok'); }catch(err){ toast(err.message,'err'); } return; }
  if(e.target.id==='cfilter'){ STATE.cfilter = e.target.value; renderCompanies(); }
});

document.addEventListener('keydown', async (e)=>{
  if(STATE.tab!=='jobs' || !(STATE.view==='new'||STATE.view==='backlog')) return;
  if(e.target.closest('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
  const j = STATE.jobs[STATE.sel];
  if(!STATE.jobs.length) return;
  if(e.key==='j'||e.key==='ArrowDown'){ STATE.sel = Math.min(STATE.sel+1, STATE.jobs.length-1); renderJobs(); e.preventDefault(); }
  else if(e.key==='k'||e.key==='ArrowUp'){ STATE.sel = Math.max(STATE.sel-1, 0); renderJobs(); e.preventDefault(); }
  else if(e.key==='i' && j){ lastChanged = j.id; await setStatus(j.id,'interested'); }
  else if(e.key==='d' && j){ lastChanged = j.id; await setStatus(j.id,'dismissed'); }
  else if(e.key==='o' && j && j.url){ window.open(j.url,'_blank','noopener'); }
  else if(e.key==='u' && lastChanged){ await undo(lastChanged); lastChanged = null; }
  else if(e.key==='Enter' && j){ if(STATE.open.has(j.id)) STATE.open.delete(j.id); else STATE.open.add(j.id); renderJobs(); }
});

function discoverLine(d){
  const t = d.task, last = d.last;
  if(t && t.state==='running') return 'Searching… (about a minute)';
  if(t && t.state==='error') return '<span class="msg err">Discovery failed: '+esc(t.error)+'</span>';
  if(t && t.state==='done'){ const r = t.result; return 'Added '+r.added.length+' compan'+(r.added.length===1?'y':'ies')+(r.added.length?' ('+r.added.map(a=>esc(a.name)+' ('+a.matches+')').join(', ')+')':'')+' · '+r.newJobs+' new job(s) · from '+r.candidates+' postings found'; }
  return last ? 'Last run '+esc(new Date(last.at).toLocaleString())+': '+last.added+' added from '+last.candidates+' postings.' : 'Not run yet.';
}
async function pollDiscover(){
  try{ const d = await jget('/api/discover'); $('#discoverMsg').innerHTML = discoverLine(d);
    const running = d.task && d.task.state==='running'; $('#discoverBtn').disabled = running;
    if(running) setTimeout(pollDiscover, 4000); else if(d.task && d.task.state==='done'){ loadCompanies(); loadHealth(); if(STATE.tab==='jobs') loadJobs(); }
  }catch(e){}
}
$('#discoverBtn').onclick = async ()=>{ try{ await jpost('/api/discover',{}); }catch(e){ toast(e.message,'err'); } pollDiscover(); };
$('#intakeBtn').onclick = runIntake;
$('#addBtn').onclick = runAddCompany;
jget('/api/resumes').then(r=>{ STATE.resumes = r.resumes||[]; }).catch(()=>{});

/* ---------------- email sync ---------------- */
function when(iso){ if(!iso) return ''; const d = new Date(iso); return isNaN(d) ? String(iso) : d.toLocaleString([], {weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}); }
async function loadMail(){
  const box = $('#mail'); if(!box) return;
  let d; try{ d = await jget('/api/mail'); }catch(e){ box.innerHTML = '<div class="note">Email sync unavailable: '+esc(e.message)+'</div>'; return; }
  const r = d.lastRun;
  const head = r ? 'Last email sync '+esc(when(r.at))+' · '+r.processed+' emails · '+r.moved+' moved · '+r.created+' added'+(r.ghosted?' · '+r.ghosted+' ghosted':'') : 'Email sync has not run yet (daily task "Job hunt email sync").';
  const iv = d.interviews.map(x=>'<div>'+(x.needsBooking?'<span class="pill warn">book a time</span> ':'<b>'+esc(when(x.start))+'</b> ')+esc(x.company)+' · '+esc(x.title||'')+(x.calendarEventId?' <span class="pill ok">on calendar</span>':'')+'</div>').join('');
  const opts = d.pipeline.map(j=>'<option value="'+esc(j.id)+'">'+esc(j.company+' · '+j.title+' ('+j.status+')')+'</option>').join('');
  const rv = d.review.map(x=>{ const pre = (x.candidates||[])[0];
    return '<div class="reviewrow" style="padding:6px 0;border-top:1px solid var(--line)"><div><b>'+esc(x.kind)+'</b> · '+esc(x.company||'?')+(x.title?' · '+esc(x.title):'')+' · <a href="'+esc(x.url||'#')+'" target="_blank" rel="noopener">'+esc(x.subject||'email')+'</a> <span class="muted">'+esc(day(x.date))+'</span></div>'
      +'<div class="note" style="margin:2px 0">'+esc(x.reason||'')+(x.summary?' — '+esc(x.summary):'')+'</div>'
      +'<div class="actions"><select class="inline" data-mailpick="'+esc(x.messageId)+'">'+opts.replace('value="'+esc(pre?pre.id:'')+'"','value="'+esc(pre?pre.id:'')+'" selected')+'</select> <button class="small" data-mailassign="'+esc(x.messageId)+'">Apply to job</button> <button class="ghost small" data-maildismiss="'+esc(x.messageId)+'">Dismiss</button></div></div>'; }).join('');
  box.innerHTML = '<h2>Email</h2><div class="note" style="margin:0 0 6px">'+head+'</div>'
    + (iv ? '<div style="margin:6px 0"><div class="muted" style="font-size:12px">Upcoming interviews</div>'+iv+'</div>' : '')
    + (rv ? '<div style="margin-top:6px"><div class="muted" style="font-size:12px">To review ('+d.review.length+'): emails the sync could not place on its own</div>'+rv+'</div>' : '');
}
document.addEventListener('click', async (e)=>{
  const a = e.target.closest('[data-mailassign]'), dm = e.target.closest('[data-maildismiss]');
  if(!a && !dm) return;
  const messageId = (a||dm).dataset.mailassign || (a||dm).dataset.maildismiss;
  const sel = a ? document.querySelector('[data-mailpick="'+CSS.escape(messageId)+'"]') : null;
  try{ const r = await jpost('/api/mail/resolve',{ messageId, jobId: sel ? sel.value : null }); toast(r.dismissed ? 'Dismissed.' : 'Applied: '+r.from+' → '+r.to+'. Undo from the job row.','ok'); }
  catch(err){ toast(err.message,'err'); }
  await refresh();
});
showView('new'); loadHealth(); loadMail();
`;

/** Full interactive page. */
function renderApp() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Job Hunt</title>
<style>${APP_CSS}</style></head><body><div class="wrap">
  <header><h1>Job Hunt</h1><div class="health" id="health"><span class="pill">Loading…</span></div></header>
  <div class="tiles" id="tiles"></div>
  <div class="panel" id="mail"></div>
  <div class="tabs"><button class="tab on" data-tab="jobs">Jobs</button><button class="tab" data-tab="companies">Companies</button></div>
  <div id="flash" class="msg"></div>

  <section id="jobsTab">
    <div class="tabs">
      <button class="tab on" data-view="new">New <span class="n"></span></button>
      <button class="tab" data-view="backlog">Backlog <span class="n"></span></button>
      <button class="tab" data-view="pipeline">Pipeline <span class="n"></span></button>
      <button class="tab" data-view="closed">Closed <span class="n"></span></button>
    </div>
    <div class="note" id="kbdHelp" style="margin:0 0 8px">Keys: <span class="kbd">j</span>/<span class="kbd">k</span> move · <span class="kbd">i</span> interested · <span class="kbd">d</span> dismiss · <span class="kbd">o</span> open posting · <span class="kbd">u</span> undo · <span class="kbd">Enter</span> details. Ranked NYC first, then US-remote; then tier, then newest.</div>
    <div class="panel" id="jobs"><div class="empty">Loading…</div></div>
  </section>

  <section id="companiesTab" class="hidden">
    <div class="panel">
      <h2>Paste a job link</h2>
      <div class="grid">
        <div><label for="intakeUrl">Posting URL</label><input id="intakeUrl" placeholder="https://www.linkedin.com/jobs/view/… or any careers link"></div>
        <div><label for="intakeCompany">Company (if the link doesn't say)</label><input id="intakeCompany" placeholder="optional"></div>
        <div><label for="intakeTier">Tier</label><select id="intakeTier"><option>A</option><option>B</option><option selected>C</option></select></div>
        <div><button id="intakeBtn">Add from link</button></div>
      </div>
      <div id="intakeMsg" class="msg"></div>
      <div class="note" id="coverageNote"></div>
    </div>
    <div class="panel">
      <h2>Discover companies</h2>
      <div class="actions"><button id="discoverBtn">Discover companies</button><span class="note" id="discoverMsg" style="margin:0"></span></div>
      <div class="note">Claude searches the web for current postings with your titles in NYC / US-remote on Greenhouse, Lever, Ashby, SmartRecruiters, Workable and Workday. A company is added (tier C) only if its own board has a matching job right now; fresh ones land in New. Runs by itself once a week with the 7am scan.</div>
    </div>
    <div class="panel">
      <h2>Add a company</h2>
      <div class="grid2">
        <div><label for="addName">Company name</label><input id="addName" placeholder="e.g. Rescale"></div>
        <div><label for="addTier">Tier</label><select id="addTier"><option>A</option><option selected>B</option><option>C</option></select></div>
        <div><button id="addBtn">Add + find board</button></div>
      </div>
      <div id="addMsg" class="msg"></div>
    </div>
    <div class="panel">
      <h2>Watchlist <select id="cfilter" class="inline" style="margin-left:8px"><option value="all">All</option><option value="covered">Covered</option><option value="none">Not covered</option></select></h2>
      <div id="companies"><div class="empty">Loading…</div></div>
    </div>
  </section>
</div>
<script>${APP_JS}</script>
</body></html>`;
}

module.exports = { renderApp, APP_CSS, APP_JS };
