'use strict';
/* Ereunate – kanttekeningen, verwijzingen, uitleg, Vraag Claude, voortgang en back-up.
   Gebruikt de helpers uit app.js ($, esc, ICON, BOOKS, SV, ORIG, settings, store, …). */

/* ---------- Kanttekeningen laden ---------- */
const KT = {};
function ensureNotes(bi) {
  if (KT[bi]) return Promise.resolve(KT[bi]);
  return loadJSON('kt/' + bi).then(d => (KT[bi] = d));
}
const noteLetter = i => String.fromCharCode(97 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26)) : '');
function notesFor(bi, c, v) { return (KT[bi] && KT[bi][c - 1] && KT[bi][c - 1][v - 1]) || null; }

/* SV-tekst met kleine lettertjes achter de trefwoorden van de kanttekeningen */
function svHTML(bi, c, v, text) {
  const notes = settings.marks ? notesFor(bi, c, v) : null;
  if (!notes) return esc(text);
  const toks = text.split(' ');
  const after = {};
  notes.forEach((n, i) => {
    const end = n[0];
    if (end < 1 || end > toks.length) return;
    (after[end - 1] = after[end - 1] || []).push(i);
  });
  return toks.map((t, k) => esc(t) + (after[k]
    ? after[k].map(i => `<button class="kt-m" data-n="${i}" aria-label="Kanttekening ${noteLetter(i)} bij ${esc(notes[i][2] || t)}">${noteLetter(i)}</button>`).join('')
    : '')).join(' ');
}

/* ---------- Verwijzingen ---------- */
// r = [boek, hfst, vers, hfst2, vers2], vers 0 = heel hoofdstuk
function refText(r) {
  const [b, c, v, c2, v2] = r;
  let s = BOOKS[b].abbr + ' ' + c;
  if (!v) return c2 && c2 !== c ? s + '-' + c2 : s;
  s += ':' + v;
  if (c2 !== c) s += '-' + c2 + ':' + v2;
  else if (v2 && v2 !== v) s += '-' + v2;
  return s;
}
function refVerses(r) {
  // lijst [hfst, vers] die bij een verwijzing horen (max 12)
  const [b, c, v, c2, v2] = r; const out = [];
  if (!v) { for (let i = 1; i <= Math.min(BOOKS[b].v[c - 1], 5); i++) out.push([c, i]); return out; }
  let cc = c, vv = v;
  while (out.length < 12) {
    out.push([cc, vv]);
    if (cc === c2 && vv >= v2) break;
    if (vv < BOOKS[b].v[cc - 1]) vv++; else { cc++; vv = 1; if (cc > BOOKS[b].v.length) break; }
  }
  return out;
}
function noteHTML(n, i, focus) {
  const text = esc(n[3]).replace(/\{\{(\d+)\}\}/g, (m, k) => {
    const r = n[4][+k];
    return r ? `<button class="ref" data-r="${r.join('.')}">${esc(refText(r))}</button>` : '';
  });
  return `<article class="note${focus ? ' focus' : ''}" data-i="${i}">
    <div class="note-h"><span class="note-l">${noteLetter(i)}</span>${n[2] ? `<span class="note-cw">${esc(n[2])}</span>` : ''}</div>
    <p>${text}</p></article>`;
}

/* ---------- Uitleg online ---------- */
const KING = ['Gn','Ex','Lv','Nm','Dt','Jz','Ri','Ru','1Sm','2Sm','1Kn','2Kn','1Kr','2Kr','Ea','Ne','Es','Jb','Ps','Sp','Pr','Hl','Js','Jr','Kl','Ez','Dn','Hs','Jl','Am','Ob','Jn','Mi','Na','Hk','Zf','Hg','Zc','Ml',
  'Mt','Mk','Lk','Jh','Hd','Rm','1Ko','2Ko','Gl','Ef','Fp','Ko','1Th','2Th','1Tm','2Tm','Tt','Fm','Hb','Jk','1Pt','2Pt','1Jh','2Jh','3Jh','Jd','Op'];
const SLUG = ['genesis','exodus','leviticus','numbers','deuteronomy','joshua','judges','ruth','1-samuel','2-samuel','1-kings','2-kings','1-chronicles','2-chronicles','ezra','nehemiah','esther','job','psalms','proverbs','ecclesiastes','song-of-solomon','isaiah','jeremiah','lamentations','ezekiel','daniel','hosea','joel','amos','obadiah','jonah','micah','nahum','habakkuk','zephaniah','haggai','zechariah','malachi',
  'matthew','mark','luke','john','acts','romans','1-corinthians','2-corinthians','galatians','ephesians','philippians','colossians','1-thessalonians','2-thessalonians','1-timothy','2-timothy','titus','philemon','hebrews','james','1-peter','2-peter','1-john','2-john','3-john','jude','revelation'];
const EXT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>';
function uitlegHTML(bi, c) {
  const name = esc(BOOKS[bi].name + ' ' + c);
  return `<details class="uitleg"><summary>Uitleg online<small>King Comments · Matthew Henry</small>${ICON.down}</summary>
    <div class="linklist">
      <a href="https://www.kingcomments.com/nl/bijbelstudies/${KING[bi]}/${c}" target="_blank" rel="noopener"><span><b>King Comments</b><small>${name} · kingcomments.com</small></span>${EXT}</a>
      <a href="https://www.studylight.org/commentaries/dut/mhm/${SLUG[bi]}-${c}.html" target="_blank" rel="noopener"><span><b>Matthew Henry</b><small>${name} · studylight.org</small></span>${EXT}</a>
    </div></details>`;
}

/* ---------- Panelen (op elkaar gestapeld, met terugknop) ---------- */
const sheets = [];
let pendingNav = null;
const scrim = document.createElement('div');
scrim.className = 'scrim'; scrim.hidden = true;
scrim.addEventListener('click', () => history.back());
document.body.appendChild(scrim);

function openSheet({ label, crumb, build }) {
  const trail = sheets.length ? [...sheets[sheets.length - 1].trail, crumb] : [crumb];
  const el = document.createElement('section');
  el.className = 'sheet';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label);
  sheets.forEach(s => s.el.classList.add('behind'));
  scrim.hidden = false;
  document.body.appendChild(el);
  const s = { el, trail };
  sheets.push(s);
  history.pushState({ sheet: sheets.length }, '', location.href);
  build(el, trail);
  requestAnimationFrame(() => el.classList.add('open'));
  return s;
}
function sheetHead(title, trail, extra = '') {
  const crumbs = trail.length > 1
    ? `<nav class="crumbs" aria-label="Gevolgde weg"><button class="icon-btn" data-back="1" aria-label="Terug naar ${esc(trail[trail.length - 2])}">${ICON.left}</button>` +
      trail.map((t, i) => i === trail.length - 1
        ? `<span class="crumb cur" aria-current="page">${esc(t)}</span>`
        : `<button class="crumb" data-depth="${i + 1}">${esc(t)}</button>${ICON.right}`).join('') + '</nav>'
    : '';
  return `<div class="grip" aria-hidden="true"></div>${crumbs}
    <div class="sh-top"><h2>${esc(title)}</h2>${extra}<button class="icon-btn" data-close aria-label="Sluiten">${ICON.x}</button></div>`;
}
function popSheet() {
  const s = sheets.pop();
  if (!s) return;
  s.el.classList.remove('open');
  setTimeout(() => s.el.remove(), 220);
  if (sheets.length) sheets[sheets.length - 1].el.classList.remove('behind');
  else scrim.hidden = true;
}
window.addEventListener('popstate', e => {
  const want = (e.state && e.state.sheet) || 0;
  while (sheets.length > want) popSheet();
  if (pendingNav && sheets.length === 0) { const h = pendingNav; pendingNav = null; location.hash = h; }
});
function closeAll() { if (sheets.length) history.go(-sheets.length); }
function goFromSheet(hash) {
  if (!sheets.length) { location.hash = hash; return; }
  pendingNav = hash; history.go(-sheets.length);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheets.length) history.back(); });

/* ---------- Verspaneel ---------- */
async function openVerseSheet(bi, c, v, opt = {}) {
  const ref = opt.ref || [bi, c, v, c, v];
  const single = ref[2] && ref[3] === ref[1] && (!ref[4] || ref[4] === ref[2]);
  const title = opt.root ? BOOKS[bi].name + ' ' + c + ':' + v : (single ? BOOKS[bi].name + ' ' + c + ':' + ref[2] : refLabelFull(ref));
  openSheet({
    label: title, crumb: refText(ref),
    build: async (el, trail) => {
      const m = single ? markFor(bi, ref[1], ref[2]) : null;
      const extra = (single ? `<button class="icon-btn colbtn" data-colbtn aria-label="Markering: ${m && m.col ? COLORS[m.col - 1] : 'geen'}, wijzigen"><span class="dot${m && m.col ? ' hl-' + m.col : ' none'}"></span></button>` : '') +
        `<button class="icon-btn" data-claude aria-label="Vraag Claude">${ICON.chat}</button>` +
        `<button class="icon-btn" data-copy aria-label="Vers kopiëren">${ICON.copy}</button>`;
      el.innerHTML = sheetHead(title, trail, extra) + '<div class="sh-body"><p class="loading">Laden…</p></div>' + (opt.root ? '' : '<div class="sh-foot"></div>');
      try { await ensureNotes(bi); } catch { /* zonder kanttekeningen verder */ }
      if (settings.orig) { try { await ensureOrig(origKind(bi)); } catch { /* alleen SV */ } }
      fillVerseSheet(el, bi, ref, opt);
    }
  });
}
function refLabelFull(r) {
  return BOOKS[r[0]].name + refText(r).slice(BOOKS[r[0]].abbr.length);
}
function fillVerseSheet(el, bi, ref, opt) {
  const verses = refVerses(ref);
  const firstC = verses[0][0];
  let html = '';
  if (!opt.root) {
    html += '<div class="sh-verses">';
    verses.forEach(([c, v]) => {
      const t = SV[bi][c - 1][v - 1];
      const o = settings.orig ? origFor(bi, c, v) : null;
      html += `<div class="sh-verse"><span class="vnum">${verses.length > 1 ? (c !== firstC ? c + ':' : '') + v : ''}</span><div>
        <p class="t-sv" lang="nl">${esc(t)}</p>
        ${o ? `<p class="t-orig" lang="${BOOKS[bi].ot ? 'he' : 'grc'}"${BOOKS[bi].ot ? ' dir="rtl"' : ''}>${esc(o.text)}</p>` : ''}</div></div>`;
    });
    if (!ref[2]) html += `<p class="hint">Eerste verzen van het hoofdstuk.</p>`;
    html += '</div>';
  }
  const versesHTML = html;
  html = '';
  // kanttekeningen van de getoonde verzen
  const groups = verses.map(([c, v]) => ({ c, v, notes: notesFor(bi, c, v) || [] })).filter(g => g.notes.length);
  const total = groups.reduce((n, g) => n + g.notes.length, 0);
  const allRefs = [];
  groups.forEach(g => g.notes.forEach(n => n[4].forEach(r => { if (!allRefs.some(x => x.join() === r.join())) allRefs.push(r); })));
  if (verses.length > 1) html += `<h3 class="sh-h">Kanttekeningen${total ? ' · ' + total : ''}</h3>`;
  if (groups.length === 1 && total > 1) {
    html += `<div class="ltrbar" role="group" aria-label="Spring naar kanttekening">` +
      groups[0].notes.map((n, i) => `<button class="ltr${opt.focus === i ? ' on' : ''}" data-jump="${i}" aria-label="Kanttekening ${noteLetter(i)}${n[2] ? ': ' + esc(n[2]) : ''}">${noteLetter(i)}</button>`).join('') +
      '</div>';
  }
  if (!total) html += '<p class="hint">Bij dit vers staan geen kanttekeningen.</p>';
  const collapse = total > 4 && opt.focus == null;
  let shown = 0;
  groups.forEach(g => {
    if (groups.length > 1) html += `<p class="sh-sub">Vers ${g.c !== firstC ? g.c + ':' : ''}${g.v}</p>`;
    g.notes.forEach((n, i) => {
      const hide = collapse && shown >= 3;
      html += hide ? noteHTML(n, i).replace('<article class="note', '<article hidden class="note more-note') : noteHTML(n, i, opt.focus === i);
      shown++;
    });
  });
  if (collapse) html += `<button class="more" data-more>Toon nog ${total - 3} kanttekening${total - 3 === 1 ? '' : 'en'}</button>`;
  if (allRefs.length > 2) {
    html += `<button class="more" data-allrefs aria-expanded="false">Alle verwijzingen (${allRefs.length})</button>
      <div class="reflist" hidden>${allRefs.map(r => {
        const [b, c, v] = r; const t = SV[b][c - 1][(v || 1) - 1] || '';
        return `<button class="refrow" data-r="${r.join('.')}"><b>${esc(refText(r))}</b><span>${esc(t.length > 80 ? t.slice(0, 78) + '…' : t)}</span></button>`;
      }).join('')}</div>`;
  }
  html += uitlegHTML(bi, firstC);
  const ktHTML = html;
  const single = verses.length === 1;
  const body = el.querySelector('.sh-body');
  let tab = single && ['w', 'cf'].includes(opt.tab) ? opt.tab : 'kt';
  let tabc = body;
  if (single) {
    const [sc, sv_] = verses[0];
    body.innerHTML = versesHTML + mineHTML(bi, sc, sv_) +
      `<div class="utabs" role="tablist" aria-label="Over dit vers">
        <button role="tab" data-tab="kt">Kanttekeningen${total ? `<span class="badge">${total}</span>` : ''}</button><button role="tab" data-tab="w">Woorden</button><button role="tab" data-tab="cf">Kerkvaders<span class="badge cf-n" hidden></span></button></div>
      <div class="tabc"></div>`;
    ensureCfIndex().then(ix => {
      const n = cfCount(bi, sc, sv_);
      const b = body.querySelector('.cf-n'); if (b && n) { b.textContent = n; b.hidden = false; }
    }).catch(() => {});
    wireMine(body, bi, sc, sv_);
    tabc = body.querySelector('.tabc');
    body.querySelector('.utabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b && b.dataset.tab !== tab) { tab = b.dataset.tab; showTab(true); } };
  }
  function showTab(switched) {
    el.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    const mb = body.querySelector('.mine-body');
    if (switched && mb && !mb.hidden && tab !== 'kt') body.querySelector('.mine-sum').click();
    if (tab === 'kt') { tabc.innerHTML = ktHTML; }
    else if (tab === 'cf') {
      tabc.innerHTML = '<p class="loading">Kerkvaders laden…</p>';
      renderFathers(tabc, bi, verses[0][0], verses[0][1]).catch(() => { tabc.innerHTML = '<p class="hint">De kerkvaders konden niet worden geladen. Open dit vers één keer met internet.</p>'; });
    }
    else {
      tabc.innerHTML = '<p class="loading">Woorden laden…</p>';
      renderWords(tabc, bi, verses[0][0], verses[0][1]).catch(() => { tabc.innerHTML = '<p class="hint">Woordinformatie kon niet worden geladen.</p>'; });
    }
    if (switched) body.scrollTo({ top: Math.max(0, tabc.offsetTop - 60) });
  }
  if (!single) body.innerHTML = versesHTML + ktHTML;
  else {
    showTab();
    if (opt.editNote) openMine(el, true);
  }

  const [c0, v0] = verses[0];
  const foot = el.querySelector('.sh-foot');
  if (foot) foot.innerHTML = `<button class="btn primary" data-read>${ICON.book}Lees ${esc(BOOKS[bi].name)} ${firstC}</button>`;

  el.onclick = e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.close != null) { closeAll(); return; }
    if (t.dataset.back) { history.back(); return; }
    if (t.dataset.depth) { history.go(-(sheets.length - +t.dataset.depth)); return; }
    if (t.dataset.r) { const r = t.dataset.r.split('.').map(Number); openVerseSheet(r[0], r[1], r[2] || 1, { ref: r }); return; }
    if (t.dataset.more != null) { el.querySelectorAll('.more-note').forEach(n => (n.hidden = false)); t.remove(); return; }
    if (t.dataset.jump != null) { jumpToNote(el, +t.dataset.jump); return; }
    if (t.dataset.colbtn != null) { openMine(el); return; }
    if (t.dataset.k != null) { selectWord(el, bi, +t.dataset.k, t); return; }
    if (t.dataset.wclaude != null) { openClaudeSheet(bi, ref, { word: el._word }); return; }
    if (t.dataset.cfmore != null) { const q = t.closest('.cf').querySelector('.cf-q'); q.classList.toggle('open'); t.textContent = q.classList.contains('open') ? 'Minder tonen' : 'Lees verder'; return; }
    if (t.dataset.cfclaude != null) { openClaudeSheet(bi, ref, { father: el._cf[+t.dataset.cfclaude] }); return; }
    if (t.dataset.allrefs != null) {
      const list = el.querySelector('.reflist'); list.hidden = !list.hidden;
      t.setAttribute('aria-expanded', String(!list.hidden));
      if (!list.hidden) list.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    if (t.dataset.read != null) { goFromSheet(readHref(bi, firstC, ref[2] || null)); return; }
    if (t.dataset.claude != null) { openClaudeSheet(bi, ref); return; }
    if (t.dataset.copy != null) {
      const txt = verses.map(([c, v]) => SV[bi][c - 1][v - 1]).join(' ');
      copyText(`${refLabelFull(ref[2] ? ref : [bi, c0, v0, c0, v0])} (SV)\n${txt}`);
    }
  };
  if (opt.focus != null) setTimeout(() => jumpToNote(el, opt.focus), 260);
}
function jumpToNote(el, i) {
  // ingeklapte kanttekeningen eerst tonen
  el.querySelectorAll('.more-note').forEach(n => (n.hidden = false));
  const more = el.querySelector('[data-more]'); if (more) more.remove();
  el.querySelectorAll('.note.focus').forEach(n => n.classList.remove('focus'));
  el.querySelectorAll('.ltr').forEach(b => {
    const on = +b.dataset.jump === i;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
  const n = el.querySelector(`.note[data-i="${i}"]`);
  if (!n) return;
  n.classList.add('focus');
  n.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
/* ---------- Woorden ---------- */
const WD = {}; let LEX = { G: null, H: null }, GRAM = null;
function ensureWords(bi) { return WD[bi] ? Promise.resolve(WD[bi]) : loadJSON('w/' + bi).then(d => (WD[bi] = d)); }
async function ensureLex(lang) { if (!LEX[lang]) LEX[lang] = await loadJSON('lex-' + lang.toLowerCase()); return LEX[lang]; }
async function ensureGram() { if (!GRAM) GRAM = await loadJSON('gram'); return GRAM; }
function hebTokens(t) {
  return t.split(/[\s\u05BE]+/).map(x => x.replace(/[\u05C3\u05C0]/g, '')).filter(x => /[\u05D0-\u05EA]/.test(x));
}
function strongLabel(ot, k) { return k > 0 ? (ot ? 'H' : 'G') + k : ''; }
async function origWords(bi, c, v) {
  const ot = BOOKS[bi].ot;
  const W = await ensureWords(bi);
  await ensureOrig(ot ? 'heb' : 'grc');
  const own = c + ':' + v;
  const refs = (MAP[bi] && MAP[bi][own]) || [own];
  const out = [];
  refs.forEach(r => {
    const [oc, ov] = r.split(':').map(Number);
    let f = W.o[oc - 1] && W.o[oc - 1][ov - 1];
    if (!f) return;
    let surf = null;
    if (typeof f[f.length - 1] === 'string') { surf = f[f.length - 1].split('|'); f = f.slice(0, -1); }
    const text = ORIG[ot ? 'heb' : 'grc'][bi][oc - 1][ov - 1] || '';
    const toks = surf || (ot ? hebTokens(text) : text.split(' '));
    for (let i = 0; i < f.length / 2; i++) out.push({ w: toks[i] || '', k: f[2 * i], g: f[2 * i + 1] });
  });
  return out;
}
async function renderWords(body, bi, c, v) {
  const ot = BOOKS[bi].ot;
  const [W, ow] = await Promise.all([ensureWords(bi), origWords(bi, c, v), ensureLex(ot ? 'H' : 'G'), ensureGram()]);
  const toks = SV[bi][c - 1][v - 1].split(' ');
  const flat = (W.s[c - 1] && W.s[c - 1][v - 1]) || [];
  const keysAt = {};
  for (let i = 0; i < flat.length; i += 2) (keysAt[flat[i]] = keysAt[flat[i]] || []).push(flat[i + 1]);
  const svLine = toks.map((t, i) => keysAt[i]
    ? `<button class="wd" data-k="${keysAt[i][0]}" data-side="sv">${esc(t)}</button>` : esc(t)).join(' ');
  const oLine = ow.map((w, i) => w.k ? `<button class="wd" data-k="${w.k}" data-oi="${i}">${esc(w.w)}</button>` : esc(w.w)).join(' ');
  body.innerHTML = `<p class="hint">Tik op een <span class="wd-demo">blauw woord</span> in de SV of het ${ot ? 'Hebreeuws' : 'Grieks'}. De woorden in grijs hebben geen eigen woord in de grondtekst.</p>
    <div class="wbox"><p class="t-sv" lang="nl">${svLine}</p>
    <p class="t-orig" lang="${ot ? 'he' : 'grc'}"${ot ? ' dir="rtl"' : ''}>${oLine}</p></div>
    <div id="wcard"></div>`;
  body._ow = ow;
}
function selectWord(el, bi, k, btn) {
  const ot = BOOKS[bi].ot;
  const body = el.querySelector('.sh-body');
  const cont = el.querySelector('.tabc') || body;
  const ow = cont._ow || [];
  el.querySelectorAll('.wd.sel').forEach(b => b.classList.remove('sel'));
  el.querySelectorAll(`.wd[data-k="${k}"]`).forEach(b => b.classList.add('sel'));
  const lang = ot ? 'H' : 'G';
  const L = LEX[lang] && LEX[lang][String(k)];
  const o = btn.dataset.oi != null ? ow[+btn.dataset.oi] : ow.find(w => w.k === k);
  const svWords = [...el.querySelectorAll(`.wd[data-side="sv"][data-k="${k}"]`)].map(b => b.textContent.replace(/[^\p{L}\-]/gu, ''));
  const box = el.querySelector('#wcard');
  if (!L) { box.innerHTML = '<p class="hint">Voor dit woord is geen woordenboekinformatie.</p>'; return; }
  const [lemma, tl, def, top, n, occ] = L;
  const surface = o ? o.w.replace(/[,.;:·\u0387]/g, '') : lemma;
  const gram = o && GRAM ? (ot ? GRAM.h : GRAM.g)[o.g] || '' : '';
  el._word = { sv: svWords.join(' '), orig: surface, lemma, label: strongLabel(ot, k), ot };
  let refs = '';
  for (let i = 0; i < occ.length; i += 3) {
    const r = [occ[i], occ[i + 1], occ[i + 2], occ[i + 1], occ[i + 2]];
    refs += `<button class="refchip" data-r="${r.join('.')}">${esc(refText(r))}</button>`;
  }
  const tr = 'https://translate.google.com/?sl=en&tl=nl&op=translate&text=' + encodeURIComponent(def);
  box.innerHTML = `<article class="wcard">
    <div class="wc-top"><span class="wc-word" lang="${ot ? 'he' : 'grc'}"${ot ? ' dir="rtl"' : ''}>${esc(surface)}</span>${k > 0 ? `<span class="wc-num">${strongLabel(ot, k)}</span>` : ''}</div>
    <p class="wc-line">Grondvorm <span lang="${ot ? 'he' : 'grc'}" class="wc-lemma">${esc(lemma)}</span>${tl ? ' · <i>' + esc(tl) + '</i>' : ''}</p>
    ${gram ? `<p class="wc-line wc-gram">${esc(gram)}</p>` : ''}
    ${top.length ? `<div class="wc-sec"><h4>Zo vertaalt de SV dit woord</h4><div class="wc-chips">${top.map(([w, c2], i) =>
      `<span class="wchip${i === 0 ? ' first' : ''}">${esc(w)} <small>${c2}×</small></span>`).join('')}</div></div>` : ''}
    <div class="wc-sec"><h4>Betekenis <small>(Engels, Strong)</small></h4><p lang="en" class="wc-def">${esc(def)}</p>
      <a class="wc-link" href="${tr}" target="_blank" rel="noopener">Vertaal naar Nederlands ${EXT}</a></div>
    ${n ? `<div class="wc-sec"><h4>Komt voor in ${n} vers${n === 1 ? '' : 'en'}${n > occ.length / 3 ? ` <small>(eerste ${occ.length / 3})</small>` : ''}</h4><div class="wc-chips">${refs}</div></div>` : ''}
    <button class="btn primary" data-wclaude>${ICON.chat}Vraag Claude over dit woord</button>
  </article>`;
  body.scrollTo({ top: Math.max(0, cont.offsetTop - 70), behavior: 'smooth' });
}

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Gekopieerd.'); }
  catch { toast('Kopiëren lukte niet.'); }
}

/* ---------- Vraag Claude ---------- */
const ASK = [
  { t: 'Letterlijke vertaling', s: 'Woord voor woord, met grondvorm en betekenis',
    q: k => `Geef een zo letterlijk mogelijke Nederlandse vertaling van het ${k}, woord voor woord, met per woord de grondvorm en betekenis. Vergelijk daarna kort met de SV.` },
  { t: 'Waar wijkt de SV af?', s: 'Keuzes van de vertalers en waarom',
    q: k => `Waar kiest de SV een andere weergave dan een letterlijke vertaling uit het ${k} zou geven, en waarom? Let op woordvolgorde, werkwoordstijden en woorden met meerdere betekenissen.` },
  { t: 'Moeilijk te vertalen', s: 'Wat er in het Nederlands verloren gaat',
    q: k => `Welke woorden of constructies in het ${k} laten zich lastig in het Nederlands weergeven? Leg uit wat er bij het vertalen verloren gaat of toegevoegd wordt.` },
  { t: 'Eigen vraag', s: 'Typ zelf wat je wilt weten', q: () => '' }
];
const ASK_WORD = [
  { t: 'Betekenis en gebruik', s: 'Wat het woord betekent, hier en elders',
    q: w => `Leg uit wat het ${w.ot ? 'Hebreeuwse' : 'Griekse'} woord ${w.orig} (grondvorm ${w.lemma}${w.label ? ', Strong ' + w.label : ''}) betekent, hoe het elders in de Bijbel gebruikt wordt, en wat het in dit vers betekent.` },
  { t: 'Waarom zo vertaald?', s: 'De keuze van de SV-vertalers',
    q: w => `De SV vertaalt ${w.orig} hier met "${w.sv}". Waarom is daarvoor gekozen, en welke andere Nederlandse weergaven zouden mogelijk zijn?` },
  { t: 'Eigen vraag', s: 'Typ zelf wat je wilt weten', q: () => '' }
];
const ASK_CF = [
  { t: 'Vertaal en leg uit', s: 'In goed Nederlands, met korte uitleg',
    q: (f, l) => `Vertaal dit citaat in goed, begrijpelijk Nederlands. Leg daarna kort uit wat ${f.name} hier zegt over ${l}.` },
  { t: 'Wat betekent dit voor het vers?', s: 'Hoe deze uitleg het vers verheldert',
    q: (f, l) => `Hoe helpt deze uitleg van ${f.name} om ${l} beter te begrijpen? Waar sluit hij aan bij de tekst en waar gaat hij verder? Antwoord in het Nederlands.` },
  { t: 'Eigen vraag', s: 'Typ zelf wat je wilt weten', q: () => '' }
];
function openClaudeSheet(bi, ref, copts = {}) {
  const W = copts.word;
  const F = copts.father;
  const LIST = F ? ASK_CF : W ? ASK_WORD : ASK;
  const prefKey = F ? 'claudeAskF' : W ? 'claudeAskW' : 'claudeAsk';
  const verses = refVerses(ref);
  const label = ref[2] ? refLabelFull(ref) : BOOKS[bi].name + ' ' + ref[1];
  const ot = BOOKS[bi].ot;
  const lang = ot ? 'Hebreeuws' : 'Grieks';
  openSheet({
    label: 'Vraag Claude', crumb: 'Claude',
    build: async (el, trail) => {
      try { await ensureOrig(origKind(bi)); } catch { /* alleen SV */ }
      const sv = verses.map(([c, v]) => (verses.length > 1 ? v + ' ' : '') + SV[bi][c - 1][v - 1]).join(' ');
      const orig = verses.map(([c, v]) => { const o = origFor(bi, c, v); return o ? (verses.length > 1 ? v + ' ' : '') + o.text : ''; }).filter(Boolean).join(' ');
      const src = ot ? 'de Hebreeuwse grondtekst (Westminster Leningrad Codex)' : 'de Griekse grondtekst (Textus Receptus)';
      let intro = orig
        ? `Hieronder staat ${label} in de Statenvertaling en in ${src}.\n\nSV: ${sv}\n\n${lang}: ${orig}\n\n`
        : `Hieronder staat ${label} in de Statenvertaling.\n\nSV: ${sv}\n\n`;
      if (F) {
        const qt = F.quote.length > 2600 ? F.quote.slice(0, 2600).replace(/\s+\S*$/, '') + ' …' : F.quote;
        intro += `Citaat van ${F.name} (${F.title || 'bron onbekend'}), in Engelse vertaling:\n"${qt}"\n\n`;
      }
      let pick = Math.min(settings[prefKey] || 0, LIST.length - 1);
      el.innerHTML = sheetHead('Vraag Claude', trail) + `
        <div class="sh-body">
          <div class="chips" style="padding:0;margin-bottom:4px"><span class="chip small soft">${esc(label)}</span>${F ? `<span class="chip small">${esc(F.name)}</span>` : W ? `<span class="chip small" lang="${ot ? 'he' : 'grc'}">${esc(W.orig)}</span>` : `<span class="chip small">SV${orig ? ' + ' + lang : ''}</span>`}</div>
          <h3 class="sh-h">Wat wil je weten?</h3>
          <div class="radios" role="radiogroup" aria-label="Wat wil je weten?">
            ${LIST.map((a, i) => `<button class="radio" role="radio" data-i="${i}"><span class="dot"></span><span><b>${a.t}</b><small>${a.s}</small></span></button>`).join('')}
          </div>
          <div class="own" hidden><label for="own-q" class="sh-h" style="display:block">Jouw vraag</label>
            <textarea id="own-q" rows="3" placeholder="Bijv. waarom staat er 'alzo'?"></textarea></div>
          <h3 class="sh-h">Deze vraag gaat naar Claude</h3>
          <pre class="prompt" id="prompt"></pre>
        </div>
        <div class="sh-foot">
          <a class="btn primary" id="go-claude" target="_blank" rel="noopener">Openen in Claude ${EXT}</a>
          <button class="btn" id="copy-q">${ICON.copy}Kopieer</button>
        </div>
        <p class="sh-note">Claude opent in een nieuwe chat met deze vraag. Daarvoor is internet nodig.</p>`;
      const ta = el.querySelector('#own-q');
      const build = () => {
        const own = pick === LIST.length - 1;
        el.querySelector('.own').hidden = !own;
        el.querySelectorAll('.radio').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.i === pick)));
        const q = own ? (ta.value.trim() || '[typ hierboven je vraag]') : (F ? LIST[pick].q(F, label) : W ? LIST[pick].q(W) : LIST[pick].q(lang));
        const prompt = intro + q;
        el.querySelector('#prompt').textContent = prompt;
        el.querySelector('#go-claude').href = 'https://claude.ai/new?q=' + encodeURIComponent(prompt);
        return prompt;
      };
      el.querySelectorAll('.radio').forEach(b => b.onclick = () => { pick = +b.dataset.i; settings[prefKey] = pick; saveSettings(); build(); if (pick === LIST.length - 1) ta.focus(); });
      ta.oninput = build;
      el.querySelector('#copy-q').onclick = () => copyText(build());
      el.querySelector('[data-close]').onclick = () => closeAll();
      const back = el.querySelector('[data-back]'); if (back) back.onclick = () => history.back();
      el.querySelectorAll('[data-depth]').forEach(b => b.onclick = () => history.go(-(sheets.length - +b.dataset.depth)));
      build();
    }
  });
}

/* ---------- Gelezen hoofdstukken ---------- */
let READ = store.get('read', {});        // { boekindex: [hoofdstukken] }
function isRead(bi, c) { return !!(READ[bi] && READ[bi].includes(c)); }
function setRead(bi, c, on) {
  const set = new Set(READ[bi] || []);
  if (on) set.add(c); else set.delete(c);
  if (set.size) READ[bi] = [...set].sort((a, b) => a - b); else delete READ[bi];
  store.set('read', READ);
}
function toggleRead(bi, c) { setRead(bi, c, !isRead(bi, c)); }
function readCount(bi) { return (READ[bi] || []).length; }

/* ---------- Voortgang ---------- */
let REFGRAPH = null;
const prog = { t: null, open: null };
async function renderProgress() {
  view.dataset.view = 'voortgang';
  if (!prog.t) prog.t = BOOKS[pos.b].ot ? 'OT' : 'NT';
  const totalCh = BOOKS.reduce((n, b) => n + b.v.length, 0);
  const readCh = Object.values(READ).reduce((n, a) => n + a.length, 0);
  const doneBooks = BOOKS.filter((b, i) => readCount(i) === b.v.length).map(b => b.name);
  view.innerHTML = `
    ${mineHeader('voortgang')}
    <main class="scroll search-page"><div class="results" id="prog">
      <section class="card stat" aria-label="Totaal">
        <div><b class="big">${readCh}</b> van ${totalCh} hoofdstukken gelezen</div>
        <div class="bar-bg" role="progressbar" aria-valuenow="${readCh}" aria-valuemin="0" aria-valuemax="${totalCh}" aria-label="Hoofdstukken gelezen"><div style="width:${(readCh / totalCh * 100).toFixed(1)}%"></div></div>
        <small>${doneBooks.length ? (doneBooks.length === 1 ? '1 boek' : doneBooks.length + ' boeken') + ' helemaal uit: ' + esc(doneBooks.slice(0, 4).join(', ')) + (doneBooks.length > 4 ? ' en meer' : '') + '.' : 'Vink onderaan een hoofdstuk af, of hieronder hele boeken.'}</small>
      </section>
      <h2 class="group-h">Aanbevolen om nu te lezen</h2>
      <p class="meta" style="margin-top:-6px">Hoofdstukken waar de kanttekeningen bij wat je las het vaakst naar verwijzen.</p>
      <div id="recs"><p class="loading">Even rekenen…</p></div>
      <div class="row-h"><h2 class="group-h">Per boek</h2>
        <div class="seg small" role="group" aria-label="Testament"><button id="p-ot">OT</button><button id="p-nt">NT</button></div></div>
      <div class="booklist" id="booklist"></div>
      <h2 class="group-h">Back-up</h2>
      <section class="card stat">
        <small>Je gelezen hoofdstukken en instellingen staan alleen op deze telefoon. Maak af en toe een back-up, bijvoorbeeld naar je bestanden of cloud.</small>
        <div class="btnrow"><button class="btn primary" id="bk-out">${ICON.dl}Back-up maken</button>
        <label class="btn" for="bk-in">${ICON.up}Terugzetten</label><input type="file" id="bk-in" accept="application/json,.json" hidden></div>
      </section>
    </div></main>`;
  $('#p-ot').onclick = () => { prog.t = 'OT'; prog.open = null; fillBooks(); };
  $('#p-nt').onclick = () => { prog.t = 'NT'; prog.open = null; fillBooks(); };
  $('#bk-out').onclick = exportBackup;
  $('#bk-in').onchange = e => importBackup(e.target.files[0]);
  fillBooks();
  try { REFGRAPH = REFGRAPH || await loadJSON('refgraph'); } catch { /* geen aanbevelingen */ }
  if (view.dataset.view === 'voortgang') fillRecs();
}
function fillRecs() {
  const box = $('#recs'); if (!box) return;
  if (!REFGRAPH) { box.innerHTML = '<p class="hint">Aanbevelingen zijn nu niet beschikbaar.</p>'; return; }
  const score = {}, from = {};
  Object.entries(READ).forEach(([b, chs]) => chs.forEach(c => {
    (REFGRAPH[b + ':' + c] || []).forEach(([tb, tc, n]) => {
      if (isRead(tb, tc)) return;
      const k = tb + ':' + tc;
      score[k] = (score[k] || 0) + n;
      (from[k] = from[k] || {})[b + ':' + c] = ((from[k] || {})[b + ':' + c] || 0) + n;
    });
  }));
  const top = Object.entries(score).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (!top.length) { box.innerHTML = '<p class="hint">Vink hoofdstukken af die je gelezen hebt. Dan zie je hier wat daar het meest mee samenhangt.</p>'; return; }
  box.innerHTML = top.map(([k, n]) => {
    const [b, c] = k.split(':').map(Number);
    const src = Object.entries(from[k]).sort((a, b2) => b2[1] - a[1]).slice(0, 2)
      .map(([s]) => { const [sb, sc] = s.split(':').map(Number); return BOOKS[sb].abbr + ' ' + sc; });
    return `<a class="card rec" href="${readHref(b, c)}"><span><b>${esc(BOOKS[b].name)} ${c}</b>
      <small><em>${n} verwijzing${n === 1 ? '' : 'en'}</em> · vooral vanuit ${esc(src.join(' en '))}</small></span>${ICON.right}</a>`;
  }).join('');
}
function fillBooks() {
  $('#p-ot').setAttribute('aria-pressed', String(prog.t === 'OT'));
  $('#p-nt').setAttribute('aria-pressed', String(prog.t === 'NT'));
  const from = prog.t === 'OT' ? 0 : 39, to = prog.t === 'OT' ? 39 : 66;
  let html = '';
  for (let i = from; i < to; i++) {
    const b = BOOKS[i], n = b.v.length, r = readCount(i), done = r === n;
    html += `<div class="bookrow${prog.open === i ? ' open' : ''}">
      <button class="bk" data-b="${i}" aria-expanded="${prog.open === i}">
        <span class="bk-name${done ? ' done' : ''}">${esc(b.name)}</span>
        <span class="bar-bg"><span style="width:${(r / n * 100).toFixed(1)}%"></span></span>
        <span class="bk-n${done ? ' done' : ''}">${done ? ICON.check + n : r + '/' + n}</span>
      </button>`;
    if (prog.open === i) {
      html += `<div class="bk-detail"><div class="grid6">` +
        b.v.map((_, k) => `<button class="cell${isRead(i, k + 1) ? ' read' : ''}" data-ch="${k + 1}" aria-pressed="${isRead(i, k + 1)}" aria-label="${esc(b.name)} ${k + 1}">${k + 1}</button>`).join('') +
        `</div><div class="btnrow"><button class="btn" data-all>${ICON.check}Heel boek gelezen</button>${r ? '<button class="btn" data-none>Wissen</button>' : ''}</div></div>`;
    }
    html += '</div>';
  }
  const box = $('#booklist');
  box.innerHTML = html;
  box.onclick = e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.b) { const b = +t.dataset.b; prog.open = prog.open === b ? null : b; fillBooks(); return; }
    const bi = prog.open;
    if (t.dataset.ch) { toggleRead(bi, +t.dataset.ch); }
    else if (t.dataset.all != null) { BOOKS[bi].v.forEach((_, k) => setRead(bi, k + 1, true)); }
    else if (t.dataset.none != null) { delete READ[bi]; store.set('read', READ); }
    else return;
    const y = $('.scroll').scrollTop; renderProgressKeep(y);
  };
}
function renderProgressKeep(y) { renderProgress().then(() => {}); requestAnimationFrame(() => { const s = $('.scroll'); if (s) s.scrollTop = y; }); }

/* ---------- Back-up ---------- */
async function exportBackup() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k.startsWith('ereunate:')) continue;
    try { data[k.slice(9)] = JSON.parse(localStorage.getItem(k)); } catch { /* onleesbare waarde overslaan */ }
  }
  const payload = { app: 'ereunate', format: 1, exportedAt: new Date().toISOString(), data };
  const name = 'ereunate-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  const blob = new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' });
  // Alleen iPhone/iPad via het deelmenu: Chrome op Android weigert .json te delen, ook al zegt canShare van wel.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const file = new File([blob], name, { type: 'application/json' });
  if (ios && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (e) { if (e.name === 'AbortError') return; /* anders: gewoon downloaden */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('Back-up gedownload: ' + name);
}
function importBackup(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const p = JSON.parse(r.result);
      if (p.app !== 'ereunate' || !p.data) throw new Error('geen ereunate-back-up');
      const n = p.data.read ? Object.values(p.data.read).reduce((x, a) => x + a.length, 0) : 0;
      if (!confirm(`Back-up van ${p.exportedAt ? new Date(p.exportedAt).toLocaleDateString('nl-NL') : 'onbekende datum'} terugzetten (${n} gelezen hoofdstukken)? Wat nu op deze telefoon staat wordt vervangen.`)) return;
      Object.keys(localStorage).filter(k => k.startsWith('ereunate:')).forEach(k => localStorage.removeItem(k));
      Object.entries(p.data).forEach(([k, v]) => localStorage.setItem('ereunate:' + k, JSON.stringify(v)));
      location.reload();
    } catch (e) {
      toast('Dit bestand is geen geldige back-up.');
    }
  };
  r.readAsText(file);
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});


/* ---------- Markeren en notities ---------- */
const COLORS = ['Geel', 'Oranje', 'Rood', 'Roze', 'Paars', 'Blauw', 'Turkoois', 'Groen', 'Olijf', 'Grijs'];
let MARKS = store.get('marks', {});      // { "boek:hfst:vers": { col: 1-10, note: "", t: tijd } }
const mkKey = (bi, c, v) => bi + ':' + c + ':' + v;
function markFor(bi, c, v) { return MARKS[mkKey(bi, c, v)] || null; }
function setMark(bi, c, v, patch) {
  const k = mkKey(bi, c, v);
  const m = Object.assign({ col: 0, note: '' }, MARKS[k] || {}, patch, { t: Date.now() });
  if (!m.col && !(m.note || '').trim()) delete MARKS[k]; else MARKS[k] = m;
  store.set('marks', MARKS);
}
const TAG_RE = /#([\p{L}\p{N}_-]+)/gu;
function tagsOf(t) { return [...(t || '').matchAll(TAG_RE)].map(m => m[1].toLowerCase()); }

/* Verwijzingen in eigen notities. Een getypte tekstplaats (Gen 43:14) wordt vanzelf een link;
   een gekoppeld woord staat in de notitie als [woord](Gen 43:14). */
const NOTE_LINK = /\[([^[\]\n]+)\]\(([^()\n]+)\)/g;
const NOTE_REF = /(?<![\p{L}\p{N}#_-])([1-3]\s?\.?\s?)?([\p{L}\p{M}]{2,20})\.?\s{0,2}(\d{1,3})(?:(?:\s?:\s?|[.,]|\s?(?:vers|vs|v)\.?\s?)(\d{1,3}))?(?:[-–—](\d{1,3})(?::(\d{1,3}))?)?[ab]?(?![\p{L}\p{N}]|:\d)/giu;
const REF_TIME = ['op', 'dan', 'am', 're'];            // gewone woorden: "dan 10:15" kan ook een tijd zijn
const REF_WORD = [...REF_TIME, 'hand', 'job', 'mark', 'mar', 'mi', 'pr'];
/* Geeft [{ i, n, r }] (link), { …, maybe: true } (voorstel) of { …, bad: 'uitleg' } (bestaat niet).
   loose: de tekst is zeker als tekstplaats bedoeld, dus zonder twijfelgevallen. */
function scanRefs(text, loose) {
  const out = []; let m;
  const re = new RegExp(NOTE_REF.source, NOTE_REF.flags);
  while ((m = re.exec(text))) {
    const key = fold(m[2]), hasV = m[4] != null;
    const find = k => { const a = aliasList.find(x => x.k === k); return a ? a.i : (loose || (hasV && k.length >= 3)) ? findBook(k) : -1; };
    let skip = 0, b = m[1] ? find(m[1][0] + key) : -1;
    if (b < 0) { skip = (m[1] || '').length; b = find(key); }
    if (b < 0) { re.lastIndex = m.index + 1; continue; }
    const hit = { i: m.index + skip, n: m[0].length - skip };
    const B = BOOKS[b], cap = m[2][0] !== m[2][0].toLowerCase();
    let c = +m[3], v = hasV ? +m[4] : 0, c2 = c, v2 = v;
    if (hasV) { if (m[6]) { c2 = +m[5]; v2 = +m[6]; } else if (m[5]) v2 = +m[5]; }
    else if (B.v.length === 1 && c > 1) { v = c; v2 = +m[5] || v; c = c2 = 1; }   // "Judas 3" is vers 3
    else if (m[5]) c2 = +m[5];
    if (!loose) {
      if (!cap && (hasV ? REF_TIME : REF_WORD).includes(key)) { if (!hasV) continue; hit.maybe = true; }
      else if (!hasV && REF_TIME.includes(key)) hit.maybe = true;
    }
    if (c < 1 || c > B.v.length) hit.bad = `${B.name} heeft ${B.v.length} hoofdstuk${B.v.length === 1 ? '' : 'ken'}`;
    else if ((hasV && v < 1) || v > B.v[c - 1]) hit.bad = `${B.name} ${c} heeft ${B.v[c - 1]} verzen`;
    if (hit.bad) { if (hasV && !hit.maybe) out.push(hit); continue; }
    c2 = Math.min(c2, B.v.length);
    if (c2 < c) { c2 = c; v2 = v; }
    if (v) { v2 = Math.min(v2, B.v[c2 - 1]); if (v2 < 1 || (c2 === c && v2 < v)) { c2 = c; v2 = v; } }
    hit.r = [b, c, v, c2, v2];
    out.push(hit);
  }
  return out;
}
/* Hele tekst als één tekstplaats: { r }, { bad } of null */
function parseTarget(t) {
  const s = t.trim(), h = scanRefs(s, true)[0];
  return h && h.i === 0 && h.n === s.length ? h : null;
}
/* Notitie in stukken: [{ i, t, r?, maybe?, bad? }], met i = plek in de notitie */
function noteParts(t) {
  const out = []; let at = 0;
  const plain = (from, to) => {
    const s = t.slice(from, to); let k = 0;
    scanRefs(s).forEach(h => {
      if (h.i > k) out.push({ i: from + k, t: s.slice(k, h.i) });
      out.push({ ...h, i: from + h.i, t: s.slice(h.i, h.i + h.n) });
      k = h.i + h.n;
    });
    if (k < s.length) out.push({ i: from + k, t: s.slice(k) });
  };
  for (const m of t.matchAll(NOTE_LINK)) {
    const h = parseTarget(m[2]);
    if (!h || !h.r) continue;
    plain(at, m.index);
    out.push({ i: m.index, t: m[1], r: h.r });
    at = m.index + m[0].length;
  }
  plain(at, t.length);
  return out;
}
const noteText = t => noteParts(t || '').map(p => p.t).join('');   // leesbare tekst, zonder linkcodes
function myNoteHTML(t, matcher) {
  return noteParts(t).map(p => {
    const h = (matcher ? highlight(p.t, 'sv', matcher) : esc(p.t));
    if (p.r && !p.maybe) return `<button type="button" class="nref" data-nref="${p.r.join('.')}" aria-label="${esc(p.t)}, open ${esc(refLabelFull(p.r))}">${h}</button>`;
    return h.replace(/(?<!&)#([\p{L}\p{N}_-]+)/gu, '<b class="tag">#$1</b>').replace(/\n/g, '<br>');
  }).join('');
}
// Eén afhandeling voor leestekst, verspaneel, Mijn en zoeken; vóór de klik op het vers of de kaart eromheen
document.addEventListener('click', e => {
  const b = e.target.closest('[data-nref]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (document.activeElement) document.activeElement.blur();
  closeVerseBar();
  const r = b.dataset.nref.split('.').map(Number);
  openVerseSheet(r[0], r[1], r[2] || 1, { ref: r });
}, true);
const LINK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19"/></svg>';
function mineHTML(bi, c, v) {
  const m = markFor(bi, c, v) || { col: 0, note: '' };
  const sw = [0, ...COLORS.map((_, i) => i + 1)].map(i =>
    `<button class="sw sw-${i}" role="radio" data-col="${i}" aria-checked="${m.col === i}" aria-label="${i ? COLORS[i - 1] : 'Geen markering'}">${i ? ICON.check : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5"/></svg>'}</button>`).join('');
  return `<section class="mine" aria-label="Markeren en notitie">
    <button class="mine-sum" aria-expanded="false">${mineSummary(m)}</button>
    <div class="mine-view"${(m.note || '').trim() ? '' : ' hidden'}>${myNoteHTML((m.note || '').trim())}</div>
    <div class="mine-body" hidden>
    <div class="mine-h"><h3 class="sh-h">Markeren</h3><span class="mine-c">${m.col ? COLORS[m.col - 1] : 'Niet gemarkeerd'}</span></div>
    <div class="swatches" role="radiogroup" aria-label="Kleur">${sw}</div>
    <label class="sh-h" for="my-note">Mijn notitie</label>
    <textarea id="my-note" rows="2" placeholder="Schrijf je gedachten… Typ Gen 43:14 voor een link, #thema om te groeperen.">${esc(m.note || '')}</textarea>
    <button type="button" class="nl-btn">${LINK_ICON}<span></span></button>
    <form class="nl-form" hidden>
      <label class="nl-lab"></label>
      <input type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Bijv. gen 43:14" aria-label="Tekstplaats">
      <p class="nl-prev" aria-live="polite" hidden></p>
      <div class="nl-act"><button type="button" class="btn" data-nl="cancel">Annuleer</button><button type="button" class="btn" data-nl="unlink" hidden>Ontkoppel</button><button type="submit" class="btn primary" disabled>Koppel</button></div>
    </form>
    <div class="nl-found" hidden></div>
    <small class="mine-s">${m.t ? 'Bewaard ' + new Date(m.t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }) : 'Wordt vanzelf bewaard.'}</small>
    </div>
  </section>`;
}
function mineSummary(m, open) {
  return `<span class="mine-ico">${ICON.pen}</span>` + ((m.note || '').trim()
    ? `<span class="ms-t">Mijn notitie</span><span class="ms-act">${open ? 'Klaar' : 'Bewerk'}</span>`
    : `<span class="ms-t">${m.col ? 'Notitie toevoegen' : 'Kleur of notitie toevoegen'}</span><span class="ms-act">${ICON.down}</span>`);
}
function openMine(el, focus) {
  const sec = el.querySelector('.mine'); if (!sec) return;
  const bodyEl = sec.querySelector('.mine-body');
  if (bodyEl.hidden) sec.querySelector('.mine-sum').click();
  sec.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (focus) setTimeout(() => { const ta = sec.querySelector('textarea'); if (ta) ta.focus(); }, 280);
}
function wireMine(root, bi, c, v) {
  const sec = root.querySelector('.mine');
  const ta = sec.querySelector('textarea');
  const status = sec.querySelector('.mine-s');
  const sum = sec.querySelector('.mine-sum');
  const bodyEl = sec.querySelector('.mine-body');
  const viewEl = sec.querySelector('.mine-view');
  let lastSum = '';
  const refresh = () => {
    if (redrawReader) redrawReader();
    const m = markFor(bi, c, v) || { col: 0, note: '' };
    // alleen bij verandering: anders verdwijnt de knop onder je vinger als het bewaren bij blur gebeurt
    const sumHTML = mineSummary(m, !bodyEl.hidden);
    if (sumHTML !== lastSum) sum.innerHTML = lastSum = sumHTML;
    const note = (m.note || '').trim();
    viewEl.innerHTML = myNoteHTML(note);
    viewEl.hidden = !note || !bodyEl.hidden;
    const sheet = root.closest('.sheet');
    const dot = sheet && sheet.querySelector('.colbtn .dot');
    if (dot) { dot.className = 'dot' + (m.col ? ' hl-' + m.col : ' none'); dot.parentElement.setAttribute('aria-label', 'Markering: ' + (m.col ? COLORS[m.col - 1] : 'geen') + ', wijzigen'); }
  };
  sum.onclick = e => {
    e.stopPropagation();
    const open = bodyEl.hidden;
    bodyEl.hidden = !open; sum.setAttribute('aria-expanded', String(open)); sec.classList.toggle('open', open);
    refresh();
    if (open) setTimeout(grow, 0);
  };
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 260) + 'px'; };
  sec.querySelectorAll('.sw').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const col = +b.dataset.col;
    setMark(bi, c, v, { col });
    sec.querySelectorAll('.sw').forEach(x => x.setAttribute('aria-checked', String(+x.dataset.col === col)));
    sec.querySelector('.mine-c').textContent = col ? COLORS[col - 1] : 'Niet gemarkeerd';
    refresh();
  });
  let timer = null;
  const save = () => { clearTimeout(timer); timer = null; setMark(bi, c, v, { note: ta.value }); status.textContent = 'Bewaard.'; refresh(); };
  ta.oninput = () => { grow(); status.textContent = 'Bewaren…'; clearTimeout(timer); timer = setTimeout(save, 500); };
  ta.onblur = () => { if (timer) save(); };
  setTimeout(grow, 0);
  wireNoteLinks(sec, ta);
}
/* Woord koppelen aan een vers, en tonen welke tekstplaatsen in de notitie herkend zijn */
function wireNoteLinks(sec, ta) {
  const btn = sec.querySelector('.nl-btn'), form = sec.querySelector('.nl-form'), found = sec.querySelector('.nl-found');
  const inp = form.querySelector('input'), prev = form.querySelector('.nl-prev');
  const ok = form.querySelector('[type=submit]'), unlink = form.querySelector('[data-nl="unlink"]');
  let sel = null;
  // selectie zonder spaties eromheen; raakt die een bestaande koppeling, dan de hele koppeling
  const selection = () => {
    let a = ta.selectionStart, b = ta.selectionEnd; const t = ta.value;
    for (const m of t.matchAll(NOTE_LINK)) {
      const end = m.index + m[0].length;
      if (a < end && b > m.index) return { a: m.index, b: end, label: m[1], target: m[2] };
    }
    while (a < b && /\s/.test(t[a])) a++;
    while (b > a && /\s/.test(t[b - 1])) b--;
    return { a, b, label: t.slice(a, b).replace(/[[\]\s]+/g, ' ').trim(), target: '' };
  };
  const short = s => s.length > 24 ? s.slice(0, 22) + '…' : s;
  const syncBtn = () => {
    const s = selection();
    btn.classList.toggle('on', !!s.label);
    btn.querySelector('span').textContent = s.target ? `Koppeling van ‘${short(s.label)}’ wijzigen` : s.label ? `Koppel ‘${short(s.label)}’ aan vers` : 'Vers invoegen';
  };
  const syncFound = () => {
    const seen = new Set(); let html = '';
    noteParts(ta.value).forEach(p => {
      const k = p.bad || (p.r && p.r.join('.') + (p.maybe ? '?' : ''));
      if (!k || seen.has(k)) return; seen.add(k);
      if (p.bad) html += `<p class="nl-bad"><b>${esc(p.t)}</b> bestaat niet: ${esc(p.bad)}.</p>`;
      else if (p.maybe) html += `<button type="button" class="refchip nl-maybe" data-at="${p.i}" data-n="${p.t.length}" data-to="${esc(refText(p.r))}">‘${esc(p.t)}’ koppelen aan ${esc(refText(p.r))}?</button>`;
      else html += `<button type="button" class="refchip" data-nref="${p.r.join('.')}" aria-label="Open ${esc(refLabelFull(p.r))}">${esc(refText(p.r))}</button>`;
    });
    found.innerHTML = html; found.hidden = !html;
  };
  const replace = (a, b, text) => {
    ta.setRangeText(text, a, b, 'end');
    ta.dispatchEvent(new Event('input'));
    ta.focus(); syncBtn();
  };
  const preview = () => {
    const h = parseTarget(inp.value);
    ok.disabled = !(h && h.r);
    prev.hidden = !inp.value.trim();
    if (h && h.r) {
      const [b, c, v] = h.r, t = SV[b][c - 1][(v || 1) - 1];
      prev.innerHTML = `<b>${esc(refLabelFull(h.r))}</b> ${esc(t.length > 140 ? t.slice(0, 138) + '…' : t)}`;
    } else prev.textContent = h ? h.bad + '.' : 'Nog geen tekstplaats herkend.';
  };
  const close = () => { form.hidden = true; btn.hidden = false; ta.focus(); syncBtn(); };
  btn.onpointerdown = e => e.preventDefault();      // selectie en toetsenbord behouden
  btn.onclick = e => {
    e.stopPropagation();
    sel = selection();
    form.querySelector('.nl-lab').textContent = sel.label ? `Koppel ‘${short(sel.label)}’ aan` : 'Welk vers wil je invoegen?';
    ok.textContent = sel.label ? 'Koppel' : 'Voeg in';
    unlink.hidden = !sel.target;
    const own = sel.label && parseTarget(sel.label);
    inp.value = sel.target || (own && own.r ? sel.label : '');
    form.hidden = false; btn.hidden = true;
    preview(); inp.focus(); form.scrollIntoView({ block: 'nearest' });
  };
  inp.oninput = preview;
  form.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  form.onclick = e => {
    const b = e.target.closest('[data-nl]'); if (!b) return;
    close();
    if (b.dataset.nl === 'unlink') replace(sel.a, sel.b, sel.label);
  };
  form.onsubmit = e => {
    e.preventDefault();
    const h = parseTarget(inp.value); if (!h || !h.r) return;
    const to = refText(h.r), t = ta.value;
    let text = `[${sel.label || to}](${to})`;
    if (!sel.label) {
      if (scanRefs(to).some(x => x.r && !x.maybe)) text = to;      // wordt vanzelf herkend
      if (sel.a > 0 && !/[\s(]/.test(t[sel.a - 1])) text = ' ' + text;
      if (/[\p{L}\p{N}]/u.test(t[sel.b] || '')) text += ' ';
    }
    close(); replace(sel.a, sel.b, text);
  };
  found.addEventListener('click', e => {
    const b = e.target.closest('.nl-maybe'); if (!b) return;
    const a = +b.dataset.at, z = a + +b.dataset.n;
    replace(a, z, `[${ta.value.slice(a, z)}](${b.dataset.to})`);
  });
  ta.addEventListener('input', () => { syncFound(); syncBtn(); });
  ['select', 'keyup', 'pointerup', 'focus'].forEach(n => ta.addEventListener(n, () => setTimeout(syncBtn, 0)));
  const onSel = () => { if (!sec.isConnected) document.removeEventListener('selectionchange', onSel); else if (document.activeElement === ta) syncBtn(); };
  document.addEventListener('selectionchange', onSel);
  syncBtn(); syncFound();
}

/* ---------- Tab Mijn: verzen ---------- */
const mine = { f: 'all', val: null, sort: 'bible' };
function mineHeader(active) {
  return `<header class="top"><h1 class="page-title">Mijn</h1>
    <div class="hdr-body"><div class="seg" role="tablist" aria-label="Onderdeel">
      <a role="tab" class="seg-a" href="#/mijn" aria-selected="${active === 'mijn'}">Verzen</a>
      <a role="tab" class="seg-a" href="#/voortgang" aria-selected="${active === 'voortgang'}">Voortgang</a></div>
      ${active === 'mijn' ? '<div class="chips" id="mine-f" role="group" aria-label="Filter"></div>' : ''}</div></header>`;
}
function renderMine() {
  view.dataset.view = 'mijn';
  view.innerHTML = mineHeader('mijn') + '<main class="scroll search-page"><div class="results" id="mine-list"></div></main>';
  fillMine();
}
function fillMine() {
  const all = Object.entries(MARKS).map(([k, m]) => { const [b, c, v] = k.split(':').map(Number); return { b, c, v, ...m }; })
    .filter(x => BOOKS[x.b] && SV[x.b][x.c - 1] && SV[x.b][x.c - 1][x.v - 1] != null);
  const cols = {}; const tags = {}; let withNote = 0;
  all.forEach(x => { if (x.col) cols[x.col] = (cols[x.col] || 0) + 1; if ((x.note || '').trim()) withNote++; tagsOf(x.note).forEach(t => (tags[t] = (tags[t] || 0) + 1)); });
  const f = $('#mine-f');
  const chip = (key, val, label, n, extra = '') =>
    `<button class="chip small${extra}" data-f="${key}" data-val="${val == null ? '' : val}" aria-pressed="${mine.f === key && String(mine.val ?? '') === String(val ?? '')}">${label}${n != null ? ` <span class="cnt">${n}</span>` : ''}</button>`;
  f.innerHTML = chip('all', null, 'Alle', all.length) +
    Object.keys(cols).sort((a, b) => a - b).map(cl => chip('col', cl, `<span class="dot hl-${cl}" aria-hidden="true"></span><span class="sr-only">${COLORS[cl - 1]}</span>`, cols[cl])).join('') +
    (withNote ? chip('note', null, 'Met notitie', withNote) : '') +
    Object.keys(tags).sort().map(t => chip('tag', t, '#' + esc(t), null, ' tagchip')).join('');
  f.onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; mine.f = b.dataset.f; mine.val = b.dataset.val || null; fillMine(); };
  let list = all.filter(x => mine.f === 'all' || (mine.f === 'col' && String(x.col) === mine.val) ||
    (mine.f === 'note' && (x.note || '').trim()) || (mine.f === 'tag' && tagsOf(x.note).includes(mine.val)));
  if (!list.length && mine.f !== 'all') { mine.f = 'all'; mine.val = null; return fillMine(); }
  list.sort(mine.sort === 'bible' ? (a, b) => a.b - b.b || a.c - b.c || a.v - b.v : (a, b) => (b.t || 0) - (a.t || 0));
  const box = $('#mine-list');
  if (!all.length) {
    box.innerHTML = `<p class="empty">Nog geen gemarkeerde verzen.<br><br>Tik bij het lezen op een vers. Bovenaan het paneel kies je een kleur of schrijf je een notitie.</p>`;
    return;
  }
  box.innerHTML = `<div class="row-h"><p class="meta" style="margin:0 4px">${list.length} ${list.length === 1 ? 'vers' : 'verzen'}</p>
      <button class="sortbtn" id="mine-sort">${mine.sort === 'bible' ? 'Bijbelvolgorde' : 'Laatst bewerkt'}${ICON.down}</button></div>` +
    list.map(x => {
      const t = SV[x.b][x.c - 1][x.v - 1];
      return `<a class="card mycard" href="${readHref(x.b, x.c, x.v)}">
        <span class="mc-h">${x.col ? `<span class="dot hl-${x.col}" aria-label="${COLORS[x.col - 1]}"></span>` : ''}<b>${esc(refLabel(x.b, x.c, x.v))}</b></span>
        <span class="txt">${esc(t.length > 140 ? t.slice(0, 138) + '…' : t)}</span>
        ${(x.note || '').trim() ? `<span class="mc-note">${ICON.pen}<span>${myNoteHTML(x.note)}</span></span>` : ''}</a>`;
    }).join('');
  $('#mine-sort').onclick = () => { mine.sort = mine.sort === 'bible' ? 'recent' : 'bible'; fillMine(); };
}

/* ---------- Zoeken in kanttekeningen en notities ---------- */
let KTIDX = null;
function notePlain(n) { return n[3].replace(/\{\{(\d+)\}\}/g, (m, k) => n[4][+k] ? refText(n[4][+k]) : ''); }
function snippet(text, matcher, kind) {
  const { s, map } = normWithMap(text, kind);
  matcher.all.lastIndex = 0;
  const m = matcher.all.exec(s);
  if (!m || text.length <= 320) return text;
  const at = map[m.index];
  let a = Math.max(0, at - 120), b = Math.min(text.length, at + 200);
  while (a > 0 && text[a] !== ' ') a--;
  while (b < text.length && text[b] !== ' ') b++;
  return (a > 0 ? '… ' : '') + text.slice(a, b).trim() + (b < text.length ? ' …' : '');
}
async function runSearchExtra(q, gotoCard, box) {
  const where = settings.searchIn;
  const matcher = makeMatcher(q, 'sv');
  if (!matcher) {
    box.innerHTML = gotoCard || (where === 'kt'
      ? '<p class="empty">Zoek in alle 59.385 kanttekeningen van de Statenvertaling, bijvoorbeeld op <b>verzoening</b> of <b>verbond</b>.</p>'
      : '<p class="empty">Zoek in je eigen notities, ook op #thema.</p>');
    return;
  }
  let hits = [];
  if (where === 'mine') {
    Object.entries(MARKS).forEach(([k, m]) => {
      if (!(m.note || '').trim()) return;
      const [b, c, v] = k.split(':').map(Number);
      if (!inScope(b)) return;
      const ns = normalize(noteText(m.note), 'sv');
      if (matcher.tests.every(t => t.test(ns))) hits.push({ b, c, v, note: m.note, col: m.col });
    });
    hits.sort((a, b) => a.b - b.b || a.c - b.c || a.v - b.v);
  } else {
    if (!KTIDX) {
      box.innerHTML = gotoCard + '<p class="loading">Kanttekeningen laden…</p>';
      try { await Promise.all(BOOKS.map((_, i) => ensureNotes(i))); } catch { box.innerHTML = gotoCard + '<p class="empty">De kanttekeningen konden niet worden geladen.</p>'; return; }
      KTIDX = [];
      BOOKS.forEach((_, b) => KT[b].forEach((ch, ci) => ch.forEach((ns, vi) => { if (ns) ns.forEach((n, i) => KTIDX.push({ b, c: ci + 1, v: vi + 1, i, s: normalize(n[2] + ' ' + notePlain(n), 'sv') })); })));
      if ($('#q') && $('#q').value.trim() !== q) return;
    }
    for (const row of KTIDX) {
      if (!inScope(row.b)) continue;
      if (matcher.tests.every(t => t.test(row.s))) hits.push(row);
    }
  }
  const label = where === 'mine' ? ['notitie', 'notities'] : ['kanttekening', 'kanttekeningen'];
  box.innerHTML = gotoCard + `<p class="meta">${hits.length ? hits.length.toLocaleString('nl-NL') + ' ' + label[hits.length === 1 ? 0 : 1] : 'Geen treffers'} · ${esc(searchSummary())}</p>`;
  const sc = $('#sscroll'); if (sc) sc.scrollTop = 0;
  let shown = 0;
  const more = () => {
    const old = $('#more'); if (old) old.remove();
    const end = Math.min(hits.length, shown + 60);
    let html = '';
    for (let i = shown; i < end; i++) {
      const h = hits[i];
      const vt = SV[h.b][h.c - 1][h.v - 1];
      if (where === 'mine') {
        html += `<a class="card mycard" href="${readHref(h.b, h.c, h.v)}"><span class="mc-h">${h.col ? `<span class="dot hl-${h.col}" aria-label="${COLORS[h.col - 1]}"></span>` : ''}<b class="ref">${esc(refLabel(h.b, h.c, h.v))}</b></span>
          <span class="mc-note">${ICON.pen}<span>${myNoteHTML(h.note, matcher)}</span></span>
          <span class="txt small">${esc(vt.length > 120 ? vt.slice(0, 118) + '…' : vt)}</span></a>`;
      } else {
        const n = KT[h.b][h.c - 1][h.v - 1][h.i];
        const txt = snippet(notePlain(n), matcher, 'sv');
        html += `<a class="card" href="${readHref(h.b, h.c, h.v)}" data-kt="${h.b}.${h.c}.${h.v}.${h.i}"><span class="ref">${esc(refLabel(h.b, h.c, h.v))}</span>
          <span class="kt-cw"><span class="note-l">${noteLetter(h.i)}</span> ${highlight(n[2], 'sv', matcher)}</span>
          <span class="txt">${highlight(txt, 'sv', matcher)}</span></a>`;
      }
    }
    shown = end;
    box.insertAdjacentHTML('beforeend', html);
    if (end < hits.length) {
      box.insertAdjacentHTML('beforeend', `<button class="more" id="more">Meer tonen (${(hits.length - end).toLocaleString('nl-NL')} over)</button>`);
      $('#more').onclick = more;
    }
  };
  more();
  box.onclick = e => {
    const a = e.target.closest('[data-kt]');
    if (!a) return;
    e.preventDefault();
    const [b, c, v, i] = a.dataset.kt.split('.').map(Number);
    openVerseSheet(b, c, v, { focus: i });
  };
}


/* ---------- Kerkvaders ---------- */
let CFIX = null; const CF = {};
async function ensureCfIndex() { if (!CFIX) CFIX = await loadJSON('cf-index'); return CFIX; }
async function renderFathers(box, bi, c, v) {
  const ix = await ensureCfIndex();
  const has = cfCount(bi, c, v) > 0;
  const intro = '<p class="hint">Uitleg van Augustinus en Johannes Chrysostomus bij dit vers, in het Engels. De vertalingen zijn deels 19e-eeuws en deels machinevertaling door historicalchristian.faith. Tik op <b>Vraag Claude</b> voor een Nederlandse vertaling met uitleg.</p>';
  if (!has) { box.innerHTML = intro + '<p class="empty" style="margin:24px 8px">Bij dit vers staat (nog) niets van Augustinus of Chrysostomus. Probeer een vers in de buurt.</p>'; return; }
  if (!CF[bi]) CF[bi] = await loadJSON('cf/' + bi);
  const list = (CF[bi][c + ':' + v] || []).slice().sort((a, b) => a[0] - b[0]);
  const names = ix.fathers;
  const el = box.closest('.sheet');
  el._cf = list.map(e => ({ name: names[e[0]], title: e[1], quote: e[2] }));
  let last = -1;
  box.innerHTML = intro + list.map((e, i) => {
    const [f, title, quote, url, , rng] = e;
    const head = f !== last ? `<h3 class="sh-h cf-father">${esc(names[f])}</h3>` : '';
    last = f;
    const paras = esc(quote).split(/\n\s*\n/).map(p => `<p>${p.replace(/\n/g, ' ')}</p>`).join('');
    const long = quote.length > 520;
    const tr = 'https://translate.google.com/?sl=en&tl=nl&op=translate&text=' + encodeURIComponent(quote.slice(0, 4500));
    return head + `<article class="cf">
      <div class="cf-src"><a href="${esc(url)}" target="_blank" rel="noopener">${esc(title || 'Bron')}</a>${rng ? `<span>over vers ${esc(rng)}</span>` : ''}</div>
      <div class="cf-q${long ? '' : ' open'}" lang="en">${paras}</div>
      ${long ? '<button class="cf-more" data-cfmore>Lees verder</button>' : ''}
      <div class="cf-act"><button class="btn" data-cfclaude="${i}">${ICON.chat}Vraag Claude</button><a class="btn" href="${tr}" target="_blank" rel="noopener">Vertaal ${EXT}</a></div>
    </article>`;
  }).join('');
}


function cfCount(bi, c, v) {
  const ix = CFIX;
  return (ix && ix.v[bi] && ix.v[bi][c] && ix.v[bi][c][v]) || 0;
}

/* ---------- Weergave (Aa) ---------- */
function openWeergave(origName) {
  openSheet({
    label: 'Weergave', crumb: 'Weergave',
    build: (el, trail) => {
      const rows = [
        ['sv', 'Statenvertaling', 'De Nederlandse tekst'],
        ['orig', origName, 'De grondtekst onder of naast de SV'],
        ['marks', 'Kanttekeningen', 'Lettertjes a, b, c in de tekst'],
        ['mine', 'Markeringen en notities', 'Je kleuren en notities bij verzen']
      ];
      el.innerHTML = sheetHead('Weergave', trail) + `<div class="sh-body">
        <div class="switches">${rows.map(([k, l, sub]) => `<button class="switch" role="switch" data-k="${k}"><span><b>${esc(l)}</b><small>${sub}</small></span><span class="track"><span class="knob"></span></span></button>`).join('')}</div>
        <h3 class="sh-h">Indeling</h3>
        <div class="seg" role="group" aria-label="Indeling"><button data-l="stack">Onder elkaar</button><button data-l="cols">Naast elkaar</button></div>
        <p class="hint" id="cols-hint" hidden>Naast elkaar werkt als zowel de SV als de grondtekst aan staan.</p>
        <h3 class="sh-h">Tekstgrootte</h3>
        <div class="sizerow"><button class="size-btn sm" data-s="-1" aria-label="Kleinere tekst">A</button>
          <div class="sizebar" aria-hidden="true"><div></div></div>
          <button class="size-btn lg" data-s="1" aria-label="Grotere tekst">A</button></div>
        <p class="size-demo" lang="nl">Want alzo lief heeft God de wereld gehad…</p>
      </div>`;
      const sync = () => {
        el.querySelectorAll('.switch').forEach(b => b.setAttribute('aria-checked', String(!!settings[b.dataset.k])));
        const both = settings.sv && settings.orig;
        el.querySelectorAll('[data-l]').forEach(b => {
          b.setAttribute('aria-pressed', String((both && settings.layout === 'cols') === (b.dataset.l === 'cols')));
          if (b.dataset.l === 'cols') b.disabled = !both;
        });
        el.querySelector('#cols-hint').hidden = both;
        el.querySelector('.sizebar div').style.width = ((settings.size - 14) / 14 * 100) + '%';
        el.querySelector('.size-demo').style.fontSize = settings.size + 'px';
      };
      el.onclick = e => {
        const t = e.target.closest('button'); if (!t) return;
        if (t.dataset.close != null) { closeAll(); return; }
        if (t.dataset.k) settings[t.dataset.k] = !settings[t.dataset.k];
        else if (t.dataset.l) settings.layout = t.dataset.l;
        else if (t.dataset.s) { settings.size = Math.min(28, Math.max(14, settings.size + +t.dataset.s)); applySize(); }
        else return;
        saveSettings(); sync();
        if (redrawReader) redrawReader();
      };
      sync();
    }
  });
}

/* ---------- Actiebalk bij een vers ---------- */
let verseBarSel = null;
const vbar = document.createElement('section');
vbar.className = 'vbar'; vbar.hidden = true;
document.body.appendChild(vbar);
function closeVerseBar(silent) {
  if (!verseBarSel && vbar.hidden) return;
  const old = verseBarSel; verseBarSel = null;
  vbar.hidden = true;
  const sc = document.querySelector('#reader-scroll'); if (sc) sc.classList.remove('has-bar');
  if (!silent && old) { const el = document.getElementById('v' + old.v); if (el) el.classList.remove('sel'); }
}
function toggleVerseBar(bi, c, v) {
  if (verseBarSel && verseBarSel.b === bi && verseBarSel.c === c && verseBarSel.v === v) { closeVerseBar(); return; }
  document.querySelectorAll('.verse.sel').forEach(x => x.classList.remove('sel'));
  verseBarSel = { b: bi, c, v };
  const vel = document.getElementById('v' + v); if (vel) vel.classList.add('sel');
  renderVerseBar();
  vbar.hidden = false;
  const sc = document.querySelector('#reader-scroll');
  if (sc && vel) {
    sc.classList.add('has-bar');
    requestAnimationFrame(() => {
      const r = vel.getBoundingClientRect(), b = vbar.getBoundingClientRect(), h = document.querySelector('.top').getBoundingClientRect();
      if (r.bottom > b.top - 8) sc.scrollBy({ top: Math.min(r.bottom - b.top + 16, r.top - h.bottom - 8), behavior: 'smooth' });
    });
  }
  ensureCfIndex().then(() => { if (verseBarSel && verseBarSel.v === v) renderVerseBar(); }).catch(() => {});
}
function renderVerseBar() {
  const { b: bi, c, v } = verseBarSel;
  const m = markFor(bi, c, v) || { col: 0, note: '' };
  const kt = (notesFor(bi, c, v) || []).length;
  const cf = cfCount(bi, c, v);
  const badge = n => n ? `<span class="badge">${n}</span>` : '';
  vbar.setAttribute('aria-label', 'Acties voor ' + refLabel(bi, c, v));
  vbar.innerHTML = `<div class="vb-h"><b>${esc(refLabel(bi, c, v))}</b><span>${m.col ? COLORS[m.col - 1] : 'Kies een kleur'}</span>
      <button class="icon-btn" data-vb="close" aria-label="Sluiten">${ICON.x}</button></div>
    <div class="vb-sw" role="radiogroup" aria-label="Kleur">${[0, ...COLORS.map((_, i) => i + 1)].map(i =>
      `<button class="sw sw-${i}" role="radio" data-col="${i}" aria-checked="${m.col === i}" aria-label="${i ? COLORS[i - 1] : 'Geen markering'}">${i ? ICON.check : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5"/></svg>'}</button>`).join('')}</div>
    <div class="vb-act">
      <button data-vb="note">${ICON.pen}<span>${(m.note || '').trim() ? 'Notitie' : 'Notitie'}</span>${(m.note || '').trim() ? '<span class="badge dotb"></span>' : ''}</button>
      <button data-vb="kt">${ICON.doc}<span>Kantt.</span>${badge(kt)}</button>
      <button data-vb="w"><span class="alpha" aria-hidden="true">α</span><span>Woorden</span></button>
      <button data-vb="cf">${ICON.cross}<span>Vaders</span>${badge(cf)}</button>
      <button data-vb="claude">${ICON.chat}<span>Claude</span></button>
      <button data-vb="copy">${ICON.copy}<span>Kopieer</span></button>
    </div>`;
}
vbar.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || !verseBarSel) return;
  const { b: bi, c, v } = verseBarSel;
  if (t.dataset.col != null) {
    setMark(bi, c, v, { col: +t.dataset.col });
    renderVerseBar();
    if (redrawReader) redrawReader();
    return;
  }
  const a = t.dataset.vb;
  if (a === 'close') { closeVerseBar(); return; }
  if (a === 'copy') { copyText(`${refLabel(bi, c, v)} (SV)\n${SV[bi][c - 1][v - 1]}`); return; }
  closeVerseBar();
  if (a === 'claude') { openClaudeSheet(bi, [bi, c, v, c, v]); return; }
  openVerseSheet(bi, c, v, { root: true, tab: a === 'note' ? 'kt' : a, editNote: a === 'note' });
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheets.length && verseBarSel) closeVerseBar(); });


/* ---------- Zoekfilters ---------- */
function openSearchFilters(onChange) {
  openSheet({
    label: 'Filters', crumb: 'Filters',
    build: (el, trail) => {
      let sel = SCOPES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
      sel += '<optgroup label="Oude Testament">' + BOOKS.slice(0, 39).map((b, i) => `<option value="${i}">${esc(b.name)}</option>`).join('') + '</optgroup>';
      sel += '<optgroup label="Nieuwe Testament">' + BOOKS.slice(39).map((b, i) => `<option value="${i + 39}">${esc(b.name)}</option>`).join('') + '</optgroup>';
      const rows = [
        ['wholeWords', 'Hele woorden', '"licht" vindt niet "lichten" of "verlichten"'],
        ['exact', 'Exacte zin', 'De woorden in deze volgorde, naast elkaar'],
        ['showOrigInSearch', 'Grondtekst tonen', 'Grieks of Hebreeuws onder elk resultaat']
      ];
      el.innerHTML = sheetHead('Filters', trail) + `<div class="sh-body">
        <label class="sh-h" for="fscope">Zoeken in</label>
        <div class="selbox"><select id="fscope">${sel}</select>${ICON.down}</div>
        <div class="switches">${rows.map(([k, l, sub]) => `<button class="switch" role="switch" data-k="${k}"><span><b>${l}</b><small>${esc(sub)}</small></span><span class="track"><span class="knob"></span></span></button>`).join('')}</div>
        <button class="more" data-reset>Standaard herstellen</button>
      </div>`;
      const fs = el.querySelector('#fscope');
      fs.value = settings.scope; if (fs.value !== settings.scope) fs.value = 'all';
      const sync = () => el.querySelectorAll('.switch').forEach(b => b.setAttribute('aria-checked', String(!!settings[b.dataset.k])));
      fs.onchange = () => { settings.scope = fs.value; saveSettings(); onChange(); };
      el.onclick = e => {
        const t = e.target.closest('button'); if (!t) return;
        if (t.dataset.close != null) { closeAll(); return; }
        if (t.dataset.reset != null) { Object.assign(settings, { scope: 'all', wholeWords: true, exact: false }); fs.value = 'all'; }
        else if (t.dataset.k) settings[t.dataset.k] = !settings[t.dataset.k];
        else return;
        saveSettings(); sync(); onChange();
      };
      sync();
    }
  });
}
