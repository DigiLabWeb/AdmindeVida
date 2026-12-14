/* Pulse · money, energy and time in one app. No server: data lives in localStorage. */
(() => {
'use strict';

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const dk = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const mk = d => dk(d).slice(0, 7);
const todayK = () => dk(Date.now());
const parseDK = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { d = new Date(d); d.setDate(d.getDate() + n); return d; };
const dim = (y, m) => new Date(y, m + 1, 0).getDate();
const dayDiff = (a, b) => Math.round((parseDK(dk(a)) - parseDK(dk(b))) / 864e5);
const sum = (arr, f = x => x) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const buzz = (ms = 10) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

/* ---------- state ---------- */
const KEY = 'pulse.v1';
const fresh = () => ({ settings: { lang: null, currency: null, calGoal: 2000, theme: 'dark', name: '' }, tx: [], bills: [], meals: [], workouts: [], tasks: [] });
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && typeof d === 'object') { const f = fresh(); return Object.assign(f, d, { settings: Object.assign(f.settings, d.settings) }); }
  } catch (e) {}
  return fresh();
}
let S = load();
const persist = () => localStorage.setItem(KEY, JSON.stringify(S));

/* ---------- i18n & formatting ---------- */
function t(k, vars) {
  let s = (I18N[S.settings.lang] || I18N.en)[k] ?? I18N.en[k] ?? k;
  if (vars) for (const v in vars) s = s.replace('{' + v + '}', vars[v]);
  return s;
}
const loc = () => (LANGS[S.settings.lang] || LANGS.en).locale;
function money(n, compact) {
  try {
    return new Intl.NumberFormat(loc(), { style: 'currency', currency: S.settings.currency || 'USD', notation: compact && Math.abs(n) >= 10000 ? 'compact' : 'standard' }).format(n || 0);
  } catch (e) { return (n || 0).toFixed(2); }
}
const num = n => new Intl.NumberFormat(loc()).format(Math.round(n || 0));
const fdate = (d, o) => new Intl.DateTimeFormat(loc(), o).format(new Date(d));
const ftime = ts => fdate(ts, { hour: 'numeric', minute: '2-digit' });

const CURRENCIES = ['USD', 'EUR', 'MXN', 'GBP', 'CNY', 'INR', 'JPY', 'BRL', 'RUB', 'PKR', 'BDT', 'SAR', 'AED', 'EGP', 'CAD', 'AUD', 'ARS', 'COP', 'CLP', 'PEN', 'GTQ', 'DOP', 'CRC', 'UYU', 'KRW', 'TRY', 'NGN', 'ZAR', 'CHF', 'IDR', 'PHP', 'VND', 'MAD', 'KES', 'PLN', 'SEK'];
const REGION_CUR = { US: 'USD', MX: 'MXN', ES: 'EUR', FR: 'EUR', DE: 'EUR', IT: 'EUR', PT: 'EUR', GB: 'GBP', CN: 'CNY', IN: 'INR', BR: 'BRL', RU: 'RUB', PK: 'PKR', BD: 'BDT', SA: 'SAR', AE: 'AED', EG: 'EGP', CA: 'CAD', AU: 'AUD', AR: 'ARS', CO: 'COP', CL: 'CLP', PE: 'PEN', JP: 'JPY', GT: 'GTQ', DO: 'DOP', CR: 'CRC', UY: 'UYU', KR: 'KRW', TR: 'TRY', NG: 'NGN', ZA: 'ZAR', CH: 'CHF', ID: 'IDR', PH: 'PHP', VN: 'VND', MA: 'MAD', KE: 'KES', PL: 'PLN', SE: 'SEK' };
function guessLocaleDefaults() {
  const nl = (navigator.languages && navigator.languages[0]) || navigator.language || 'en-US';
  const [l, r] = nl.split('-');
  return { lang: LANGS[l] ? l : 'en', currency: REGION_CUR[(r || '').toUpperCase()] || ({ es: 'MXN', pt: 'BRL', fr: 'EUR', zh: 'CNY', hi: 'INR', ru: 'RUB', ar: 'SAR', bn: 'BDT', ur: 'PKR' }[l]) || 'USD' };
}
function curName(c) { try { return new Intl.DisplayNames([loc()], { type: 'currency' }).of(c); } catch (e) { return c; } }

/* ---------- categories ---------- */
const CATS = [['food', '🍔'], ['transport', '🚕'], ['home', '🏠'], ['fun', '🎉'], ['shopping', '🛍️'], ['health', '💊'], ['bills', '🧾'], ['other', '✨']];
const INCATS = [['salary', '💼'], ['other', '✨']];
const CAT_EMOJI = Object.fromEntries([...CATS, ...INCATS]);
const CAT_COLOR = { food: '#ff8a4c', transport: '#4cc9ff', home: '#a78bfa', fun: '#ff5fa2', shopping: '#ffd23f', health: '#3ddc97', bills: '#8892b0', other: '#c0c6d8', salary: '#c6f432' };
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
const MEAL_EMOJI = { breakfast: '🥐', lunch: '🥗', dinner: '🍝', snack: '🍎' };
const mealByHour = () => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 18 ? 'snack' : 'dinner'; };

/* ---------- data helpers ---------- */
let lastRemoved = null;
function upsert(coll, id, obj) {
  if (id) { const i = S[coll].findIndex(x => x.id === id); if (i > -1) { S[coll][i] = Object.assign({}, S[coll][i], obj); return; } }
  S[coll].push(Object.assign({ id: uid() }, obj));
}
function remove(coll, id) {
  const i = S[coll].findIndex(x => x.id === id);
  if (i > -1) lastRemoved = { coll, item: S[coll].splice(i, 1)[0], i };
}
function undoRemove() {
  if (!lastRemoved) return;
  S[lastRemoved.coll].splice(lastRemoved.i, 0, lastRemoved.item);
  lastRemoved = null; persist(); render();
}

const isOut = x => x.type === 'out';
const txOn = k => S.tx.filter(x => dk(x.ts) === k);
const txMonth = m => S.tx.filter(x => mk(x.ts) === m);
const eatenOn = k => sum(S.meals.filter(x => dk(x.ts) === k), x => x.kcal);
const burnedOn = k => sum(S.workouts.filter(x => dk(x.ts) === k), x => x.kcal);

/* bills: monthly bills keep paid months in paidMonths; one-off bills use paid */
function billDueFor(b, monthDate) {
  const day = parseInt(b.date.slice(8), 10) || 1;
  const y = monthDate.getFullYear(), m = monthDate.getMonth();
  return new Date(y, m, Math.min(day, dim(y, m)));
}
function billState(b) {
  if (b.repeat === 'once') return { due: parseDK(b.date), paid: !!b.paid };
  const now = new Date();
  let due = billDueFor(b, now);
  if (b.date > dk(due)) due = parseDK(b.date); // first due date is still in the future
  const paidMonths = b.paidMonths || {};
  if (paidMonths[mk(due)]) due = billDueFor(b, new Date(due.getFullYear(), due.getMonth() + 1, 1));
  return { due, paid: false };
}
function billChip(b) {
  const st = billState(b);
  if (st.paid) return `<span class="pill ok">${t('paid')} ✓</span>`;
  const n = dayDiff(st.due, Date.now());
  if (n < 0) return `<span class="pill bad">${t('late', { n: -n })}</span>`;
  if (n === 0) return `<span class="pill warn">${t('dueToday')}</span>`;
  return `<span class="pill ${n <= 3 ? 'warn' : ''}">${t('dueIn', { n })}</span>`;
}

/* ---------- small visual components ---------- */
function ring(p, color, size, sw, inner) {
  const r = (size - sw) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.min(Math.max(p, 0), 1));
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${sw}" class="track"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${sw}" stroke="${color}" stroke-dasharray="${c}" stroke-dashoffset="${off}" stroke-linecap="round" class="prog" style="--c:${c};--o:${off}"/></svg><div class="ring-in">${inner || ''}</div></div>`;
}
function bars(vals, labels, color, goal, fmt) {
  const max = Math.max(...vals, goal || 0, 1);
  return `<div class="bars">${goal ? `<div class="goal-line" style="top:${(1 - goal / max) * 100}px"></div>` : ''}${vals.map((v, i) => `<div class="bar" title="${esc(fmt ? fmt(v) : v)}"><div class="bt"><div class="bf" style="height:${Math.max(v / max * 100, v ? 4 : 0)}%;background:${color};animation-delay:${i * 40}ms"></div></div><span>${labels[i]}</span></div>`).join('')}</div>`;
}
const last7 = () => [...Array(7)].map((_, i) => addDays(new Date(), i - 6));
const wd = d => fdate(d, { weekday: 'narrow' });
const empty = (txt, emoji = '🌱') => `<div class="empty"><div>${emoji}</div><p>${txt || t('empty')}</p></div>`;

/* ---------- views ---------- */
let view = (location.hash || '#home').slice(1);
if (!['home', 'money', 'energy', 'time'].includes(view)) view = 'home';
let calM = new Date(); calM.setDate(1);
let selDay = todayK();

function header(title, sub, accent) {
  return `<header class="top"><div><small>${cap(sub)}</small><h1>${title}</h1></div><button class="icon-btn" data-act="settings" aria-label="${t('settings')}">⚙️</button></header>`;
}

function vHome() {
  const tk = todayK(), m = mk(Date.now());
  const tT = txOn(tk), tM = txMonth(m);
  const outT = sum(tT.filter(isOut), x => x.amount), outM = sum(tM.filter(isOut), x => x.amount), inM = sum(tM.filter(x => !isOut(x)), x => x.amount);
  const eaten = eatenOn(tk), burned = burnedOn(tk), goal = S.settings.calGoal || 2000;
  const tasksT = S.tasks.filter(x => x.date === tk), doneT = tasksT.filter(x => x.done).length;
  const late = S.tasks.filter(x => !x.done && x.date < tk).length;
  const bills = S.bills.map(b => [b, billState(b)]).filter(([, s]) => !s.paid && dayDiff(s.due, Date.now()) <= 7).sort((a, b) => a[1].due - b[1].due);
  const next = S.tasks.filter(x => !x.done && x.date >= tk).sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'))).slice(0, 4);
  const hour = new Date().getHours();
  const hello = S.settings.name ? t('hiName', { name: esc(S.settings.name) }) : t('hi');
  return `${header(hello + ' ' + (hour < 12 ? '☀️' : hour < 19 ? '🌤️' : '🌙'), fdate(Date.now(), { weekday: 'long', day: 'numeric', month: 'long' }))}
  <section class="card hero money-grad" data-act="go" data-arg="money">
    <small>${t('balance')} · ${t('month')}</small>
    <div class="big">${money(inM - outM)}</div>
    <div class="split"><span>↑ ${money(inM, 1)}</span><span>↓ ${money(outM, 1)}</span><span class="muted">${t('today')}: −${money(outT, 1)}</span></div>
  </section>
  <div class="grid2">
    <section class="card tap" data-act="go" data-arg="energy">
      <small>${t('energy')}</small>
      ${ring(eaten / goal, 'var(--energy)', 104, 11, `<b>${num(eaten)}</b><small>/ ${num(goal)}</small>`)}
      <div class="mini">🔥 ${num(burned)} ${t('kcal')} ${t('burned').toLowerCase()}</div>
    </section>
    <section class="card tap" data-act="go" data-arg="time">
      <small>${t('time')}</small>
      ${ring(tasksT.length ? doneT / tasksT.length : 0, 'var(--time)', 104, 11, `<b>${doneT}/${tasksT.length}</b><small>${t('tasks').toLowerCase()}</small>`)}
      <div class="mini">${late ? `<span class="bad-t">⚠️ ${late} ${t('overdue').toLowerCase()}</span>` : t('doneOf', { a: doneT, b: tasksT.length })}</div>
    </section>
  </div>
  <section class="shortcuts">
    ${[['expense', '💸', 'addExpense'], ['income', '💰', 'addIncome'], ['meal', '🍽️', 'addMeal'], ['exercise', '🏃', 'addExercise'], ['task', '✅', 'addTask']].map(([a, e, k]) => `<button class="sc" data-act="${a}"><span>${e}</span>${t(k)}</button>`).join('')}
  </section>
  ${bills.length ? `<h2>${t('upcomingBills')}</h2><section class="list">${bills.map(([b]) => billRow(b)).join('')}</section>` : ''}
  <h2>${t('tasks')}</h2>
  <section class="list">${next.length ? next.map(taskRow).join('') : empty(t('noTasks'), '🌴')}</section>`;
}

function txRow(x) {
  const o = isOut(x);
  return `<div class="row" data-act="edit" data-arg="tx:${x.id}">
    <div class="ico" style="--ic:${CAT_COLOR[x.cat] || '#999'}">${CAT_EMOJI[x.cat] || '✨'}</div>
    <div class="grow"><b>${esc(x.note) || t('c_' + x.cat)}</b><small>${t('c_' + x.cat)} · ${fdate(x.ts, { day: 'numeric', month: 'short' })} ${ftime(x.ts)}</small></div>
    <div class="amt ${o ? 'out' : 'in'}">${o ? '−' : '+'}${money(x.amount)}</div></div>`;
}
function billRow(b) {
  const st = billState(b);
  return `<div class="row" data-act="edit" data-arg="bills:${b.id}">
    <div class="ico" style="--ic:${CAT_COLOR.bills}">🧾</div>
    <div class="grow"><b>${esc(b.name)}</b><small>${money(b.amount)} · ${fdate(st.due, { day: 'numeric', month: 'short' })} · ${t(b.repeat === 'once' ? 'once' : 'monthly')}</small></div>
    <div class="col-end">${billChip(b)}${st.paid ? '' : `<button class="mini-btn" data-act="payBill" data-arg="${b.id}">${t('markPaid')}</button>`}</div></div>`;
}

function vMoney() {
  const m = mk(Date.now()), tM = txMonth(m);
  const outM = sum(tM.filter(isOut), x => x.amount), inM = sum(tM.filter(x => !isOut(x)), x => x.amount);
  const days = last7(), spent = days.map(d => sum(txOn(dk(d)).filter(isOut), x => x.amount));
  const byCat = CATS.map(([c]) => [c, sum(tM.filter(x => isOut(x) && x.cat === c), x => x.amount)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const recent = [...S.tx].sort((a, b) => b.ts - a.ts).slice(0, 40);
  const bills = [...S.bills].sort((a, b) => billState(a).due - billState(b).due);
  return `${header(t('money'), fdate(Date.now(), { month: 'long', year: 'numeric' }))}
  <section class="card hero money-grad">
    <small>${t('balance')} · ${t('month')}</small>
    <div class="big">${money(inM - outM)}</div>
    <div class="split"><span>↑ ${t('earned')} ${money(inM, 1)}</span><span>↓ ${t('spent')} ${money(outM, 1)}</span></div>
  </section>
  <div class="cat-scroll">
    <button class="chip in-chip" data-act="income">💰 ${t('addIncome')}</button>
    ${CATS.map(([c, e]) => `<button class="chip" data-act="expense" data-arg="${c}">${e} ${t('c_' + c)}</button>`).join('')}
  </div>
  <section class="card"><div class="card-h"><b>${t('last7')}</b><small>${money(sum(spent))}</small></div>${bars(spent, days.map(wd), 'var(--money)', 0, money)}</section>
  ${byCat.length ? `<section class="card"><div class="card-h"><b>${t('byCategory')}</b><small>${t('month')}</small></div>
    ${byCat.map(([c, v]) => `<div class="hbar"><span>${CAT_EMOJI[c]} ${t('c_' + c)}</span><div class="ht"><div class="hf" style="width:${v / byCat[0][1] * 100}%;background:${CAT_COLOR[c]}"></div></div><b>${money(v, 1)}</b></div>`).join('')}</section>` : ''}
  <div class="sec-h"><h2>${t('bills')}</h2><button class="add-link" data-act="bill">+ ${t('addBill')}</button></div>
  <section class="list">${bills.length ? bills.map(billRow).join('') : empty(t('noBills'), '🧾')}</section>
  <h2>${t('recent')}</h2>
  <section class="list">${recent.length ? recent.map(txRow).join('') : empty()}</section>`;
}

function vEnergy() {
  const tk = todayK(), goal = S.settings.calGoal || 2000;
  const eaten = eatenOn(tk), burned = burnedOn(tk), left = goal - eaten + burned;
  const meals = S.meals.filter(x => dk(x.ts) === tk), wos = S.workouts.filter(x => dk(x.ts) === tk);
  const days = last7(), week = days.map(d => eatenOn(dk(d)));
  const seen = new Set(), favs = [...S.meals].sort((a, b) => b.ts - a.ts).filter(x => { const k = (x.name || '').toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
  return `${header(t('energy'), fdate(Date.now(), { weekday: 'long', day: 'numeric', month: 'long' }))}
  <section class="card energy-hero">
    ${ring(eaten / (goal + burned), 'var(--energy)', 168, 16, `<b class="xl">${num(Math.abs(left))}</b><small>${t('kcal')} ${left >= 0 ? t('left') : t('over')}</small>`)}
    <div class="stats">
      <div><small>${t('goal')}</small><b>${num(goal)}</b></div>
      <div><small>🍽️ ${t('eaten')}</small><b>${num(eaten)}</b></div>
      <div><small>🔥 ${t('burned')}</small><b>${num(burned)}</b></div>
    </div>
  </section>
  ${favs.length ? `<div class="cat-scroll">${favs.map(f => `<button class="chip" data-act="again" data-arg="${f.id}">↺ ${esc(f.name)} · ${num(f.kcal)}</button>`).join('')}</div>` : ''}
  ${MEALS.map(mt => { const list = meals.filter(x => x.meal === mt); return `
    <section class="card meal">
      <div class="card-h"><b>${MEAL_EMOJI[mt]} ${t(mt)}</b><small>${list.length ? num(sum(list, x => x.kcal)) + ' ' + t('kcal') : ''}</small><button class="plus" data-act="meal" data-arg="${mt}" aria-label="${t('addMeal')}">+</button></div>
      ${list.map(x => `<div class="row slim" data-act="edit" data-arg="meals:${x.id}"><div class="grow"><b>${esc(x.name) || t(mt)}</b><small>${ftime(x.ts)}</small></div><div class="amt">${num(x.kcal)}</div></div>`).join('')}
    </section>`; }).join('')}
  <div class="sec-h"><h2>🏃 ${t('exercise')}</h2><button class="add-link" data-act="exercise">+ ${t('addExercise')}</button></div>
  <section class="list">${wos.length ? wos.map(x => `<div class="row" data-act="edit" data-arg="workouts:${x.id}"><div class="ico" style="--ic:var(--energy)">🏃</div><div class="grow"><b>${esc(x.name) || t('exercise')}</b><small>${x.minutes ? num(x.minutes) + ' ' + t('minutes').toLowerCase() + ' · ' : ''}${ftime(x.ts)}</small></div><div class="amt in">−${num(x.kcal)}</div></div>`).join('') : empty('', '🏃')}</section>
  <section class="card"><div class="card-h"><b>${t('last7')}</b><small>${t('goal')} ${num(goal)}</small></div>${bars(week, days.map(wd), 'var(--energy)', goal, num)}</section>`;
}

function taskRow(x) {
  const tk = todayK(), late = !x.done && x.date < tk;
  const when = x.date === tk ? t('today') : x.date === dk(addDays(new Date(), 1)) ? t('tomorrow') : fdate(parseDK(x.date), { weekday: 'short', day: 'numeric', month: 'short' });
  return `<div class="row task ${x.done ? 'done' : ''}" data-act="edit" data-arg="tasks:${x.id}">
    <button class="check prio-${x.prio || 'med'}" data-act="toggleTask" data-arg="${x.id}" aria-label="✓">${x.done ? '✓' : ''}</button>
    <div class="grow"><b>${esc(x.title)}</b><small class="${late ? 'bad-t' : ''}">${when}${x.time ? ' · ' + x.time : ''}</small></div></div>`;
}

function vTime() {
  const y = calM.getFullYear(), mo = calM.getMonth(), tk = todayK();
  const offset = (new Date(y, mo, 1).getDay() + 6) % 7, n = dim(y, mo);
  const byDay = {}; S.tasks.forEach(x => { (byDay[x.date] = byDay[x.date] || []).push(x); });
  let cells = '';
  for (let i = 0; i < offset; i++) cells += '<span></span>';
  for (let d = 1; d <= n; d++) {
    const k = `${y}-${pad(mo + 1)}-${pad(d)}`, list = byDay[k] || [], open = list.filter(x => !x.done).length;
    cells += `<button class="day ${k === tk ? 'today' : ''} ${k === selDay ? 'sel' : ''}" data-act="pickDay" data-arg="${k}">${d}${list.length ? `<i class="${open ? '' : 'all'}"></i>` : ''}</button>`;
  }
  const sel = (byDay[selDay] || []).sort((a, b) => (a.done - b.done) || (a.time || '99').localeCompare(b.time || '99'));
  const late = S.tasks.filter(x => !x.done && x.date < tk).sort((a, b) => a.date.localeCompare(b.date));
  const selLabel = selDay === tk ? t('today') : fdate(parseDK(selDay), { weekday: 'long', day: 'numeric', month: 'long' });
  return `${header(t('time'), fdate(Date.now(), { weekday: 'long', day: 'numeric', month: 'long' }))}
  <section class="card cal">
    <div class="cal-h"><button class="icon-btn" data-act="calPrev">‹</button><b>${cap(fdate(calM, { month: 'long', year: 'numeric' }))}</b><button class="icon-btn" data-act="calNext">›</button></div>
    <div class="wk">${[...Array(7)].map((_, i) => `<span>${wd(new Date(2024, 0, 1 + i))}</span>`).join('')}</div>
    <div class="days">${cells}</div>
  </section>
  ${late.length ? `<h2 class="bad-t">⚠️ ${t('overdue')}</h2><section class="list">${late.map(taskRow).join('')}</section>` : ''}
  <div class="sec-h"><h2>${cap(selLabel)}</h2><button class="add-link" data-act="task" data-arg="${selDay}">+ ${t('addTask')}</button></div>
  <section class="list">${sel.length ? sel.map(taskRow).join('') : empty(t('noTasks'), '🌴')}</section>`;
}

/* ---------- onboarding ---------- */
function vWelcome() {
  const d = guessLocaleDefaults();
  if (!S.settings._draftLang) S.settings._draftLang = d.lang;
  const lang = S.settings._draftLang;
  const prev = S.settings.lang; S.settings.lang = lang; // render texts in the picked language
  const html = `<div class="welcome">
    <div class="logo-big">${logoSVG(72)}</div>
    <h1>Pulse</h1><p>${t('welcomeSub')}</p>
    <div class="chips wrap" id="wlang">${Object.entries(LANGS).map(([k, v]) => `<button type="button" class="${k === lang ? 'on' : ''}" data-act="wLang" data-arg="${k}">${v.label}</button>`).join('')}</div>
    <label class="fld"><span>${t('yourName')}</span><input id="wname" autocomplete="given-name" value="${esc(S.settings.name)}"></label>
    <label class="fld"><span>${t('currency')}</span><select id="wcur">${CURRENCIES.map(c => `<option value="${c}" ${c === (S.settings.currency || d.currency) ? 'selected' : ''}>${c} · ${esc(curName(c))}</option>`).join('')}</select></label>
    <button class="btn primary wide" data-act="wStart">${t('start')} →</button>
    <small class="muted">🔒 ${t('privacy')}</small></div>`;
  S.settings.lang = prev;
  return html;
}

/* ---------- render ---------- */
function applyShell() {
  const l = LANGS[S.settings.lang] || LANGS[S.settings._draftLang] || LANGS.en;
  document.documentElement.lang = S.settings.lang || S.settings._draftLang || 'en';
  document.documentElement.dir = l.rtl ? 'rtl' : 'ltr';
  document.documentElement.dataset.theme = S.settings.theme;
  $('meta[name=theme-color]').content = S.settings.theme === 'light' ? '#f6f5fb' : '#0c0b12';
}
function render() {
  applyShell();
  const main = $('#main');
  if (!S.settings.lang) { main.innerHTML = vWelcome(); $('#nav').hidden = true; return; }
  $('#nav').hidden = false;
  main.innerHTML = { home: vHome, money: vMoney, energy: vEnergy, time: vTime }[view]();
  main.dataset.view = view;
  document.querySelectorAll('#nav [data-arg]').forEach(b => {
    b.classList.toggle('on', b.dataset.arg === view);
    b.querySelector('em').textContent = t(b.dataset.arg);
  });
  $('#fab').setAttribute('aria-label', t('quickAdd'));
}
function go(v) {
  if (v === view) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  view = v; history.replaceState(null, '', '#' + v);
  const main = $('#main'); main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter');
  render(); window.scrollTo(0, 0);
}

/* ---------- bottom sheet ---------- */
let sheetCleanup = null;
function openSheet(html, cls = '') {
  const sh = $('#sheet');
  sh.querySelector('.sheet-body').innerHTML = html;
  sh.className = 'sheet open ' + cls;
  sh.hidden = false;
  document.body.classList.add('locked');
}
function closeSheet() {
  if (sheetCleanup) { const f = sheetCleanup; sheetCleanup = null; f(); }
  const sh = $('#sheet'); sh.classList.remove('open');
  document.body.classList.remove('locked');
  setTimeout(() => { if (!sh.classList.contains('open')) sh.hidden = true; }, 260);
}

let toastTimer;
function toast(msg, undo) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button data-act="undo">${t('undo')}</button>` : ''}`;
  el.classList.add('show'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 4500 : 1800);
}

/* ---------- forms ---------- */
function field(f, val) {
  val = val ?? f.def ?? '';
  if (f.type === 'chips') return `<div class="fld"><span>${f.label}</span><div class="chips wrap" data-name="${f.k}" data-val="${esc(val)}">${f.options.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === val ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
  const isNum = f.type === 'number';
  return `<label class="fld ${f.big ? 'big' : ''}"><span>${f.label}</span><input data-name="${f.k}" type="${isNum ? 'text' : f.type}" ${isNum ? 'inputmode="decimal"' : ''} value="${esc(val)}" placeholder="${esc(f.ph || '')}" autocomplete="off" ${f.focus ? 'data-focus' : ''}></label>`;
}
function formSheet({ title, fields, data = {}, onSave, onDelete, accent }) {
  openSheet(`<h3>${title}</h3><form id="f" novalidate>${fields.map(f => field(f, data[f.k])).join('')}
    <div class="actions">${onDelete ? `<button type="button" class="btn ghost danger" id="fdel">${t('del')}</button>` : ''}<button class="btn primary" style="--acc:${accent}">${t('save')}</button></div></form>`);
  const form = $('#f');
  form.querySelectorAll('.chips').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    g.dataset.val = b.dataset.v; buzz(5);
  }));
  form.onsubmit = e => {
    e.preventDefault();
    const v = {};
    for (const f of fields) {
      const el = form.querySelector(`[data-name="${f.k}"]`);
      let x = f.type === 'chips' ? el.dataset.val : el.value.trim();
      if (f.type === 'number') x = x === '' ? NaN : parseFloat(x.replace(/\s/g, '').replace(',', '.'));
      if (f.req && (x === '' || x == null || Number.isNaN(x) || (f.type === 'number' && x <= 0))) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); el.focus(); buzz(30); return; }
      v[f.k] = Number.isNaN(x) ? 0 : x;
    }
    onSave(v); persist(); closeSheet(); render(); toast(t('saved')); buzz(12);
  };
  if (onDelete) $('#fdel').onclick = () => { onDelete(); persist(); closeSheet(); render(); toast(t('deleted'), true); buzz(20); };
  const fe = form.querySelector('[data-focus]');
  if (fe) setTimeout(() => fe.focus(), 280);
}

const A = {
  expense(d = {}, id) {
    formSheet({ title: '💸 ' + t('addExpense'), accent: 'var(--money)', data: d,
      fields: [{ k: 'amount', label: t('amount'), type: 'number', req: 1, big: 1, focus: !d.amount }, { k: 'cat', label: t('category'), type: 'chips', options: CATS.map(([c, e]) => [c, e + ' ' + t('c_' + c)]), def: 'food' }, { k: 'note', label: t('note'), type: 'text' }],
      onSave: v => upsert('tx', id, { type: 'out', amount: v.amount, cat: v.cat || 'other', note: v.note, ts: d.ts || Date.now() }),
      onDelete: id && (() => remove('tx', id)) });
  },
  income(d = {}, id) {
    formSheet({ title: '💰 ' + t('addIncome'), accent: 'var(--money)', data: d,
      fields: [{ k: 'amount', label: t('amount'), type: 'number', req: 1, big: 1, focus: !d.amount }, { k: 'cat', label: t('category'), type: 'chips', options: INCATS.map(([c, e]) => [c, e + ' ' + t('c_' + c)]), def: 'salary' }, { k: 'note', label: t('note'), type: 'text' }],
      onSave: v => upsert('tx', id, { type: 'in', amount: v.amount, cat: v.cat || 'other', note: v.note, ts: d.ts || Date.now() }),
      onDelete: id && (() => remove('tx', id)) });
  },
  meal(d = {}, id) {
    formSheet({ title: '🍽️ ' + t('addMeal'), accent: 'var(--energy)', data: d,
      fields: [{ k: 'name', label: t('name'), type: 'text', focus: !d.name }, { k: 'kcal', label: t('calories'), type: 'number', req: 1, big: 1 }, { k: 'meal', label: '', type: 'chips', options: MEALS.map(m => [m, MEAL_EMOJI[m] + ' ' + t(m)]), def: mealByHour() }],
      onSave: v => upsert('meals', id, { name: v.name, kcal: v.kcal, meal: v.meal || mealByHour(), ts: d.ts || Date.now() }),
      onDelete: id && (() => remove('meals', id)) });
  },
  exercise(d = {}, id) {
    formSheet({ title: '🏃 ' + t('addExercise'), accent: 'var(--energy)', data: d,
      fields: [{ k: 'name', label: t('name'), type: 'text', focus: !d.name }, { k: 'minutes', label: t('minutes'), type: 'number' }, { k: 'kcal', label: t('calories') + ' (' + t('burned').toLowerCase() + ')', type: 'number', req: 1 }],
      onSave: v => upsert('workouts', id, { name: v.name, minutes: v.minutes, kcal: v.kcal, ts: d.ts || Date.now() }),
      onDelete: id && (() => remove('workouts', id)) });
  },
  task(d = {}, id) {
    formSheet({ title: '✅ ' + t('addTask'), accent: 'var(--time)', data: Object.assign({ date: selDay < todayK() && !id ? todayK() : selDay }, d),
      fields: [{ k: 'title', label: t('name'), type: 'text', req: 1, focus: !d.title }, { k: 'date', label: t('date'), type: 'date', req: 1 }, { k: 'time', label: t('hour'), type: 'time' }, { k: 'prio', label: t('priority'), type: 'chips', options: [['low', '🟢 ' + t('low')], ['med', '🟡 ' + t('med')], ['high', '🔴 ' + t('high')]], def: 'med' }],
      onSave: v => upsert('tasks', id, { title: v.title, date: v.date, time: v.time, prio: v.prio || 'med', done: d.done || false }),
      onDelete: id && (() => remove('tasks', id)) });
  },
  bill(d = {}, id) {
    formSheet({ title: '🧾 ' + t('addBill'), accent: 'var(--money)', data: Object.assign({ date: todayK() }, d),
      fields: [{ k: 'name', label: t('name'), type: 'text', req: 1, focus: !d.name }, { k: 'amount', label: t('amount'), type: 'number', req: 1 }, { k: 'date', label: t('nextDue'), type: 'date', req: 1 }, { k: 'repeat', label: t('repeat'), type: 'chips', options: [['monthly', '🔁 ' + t('monthly')], ['once', '1️⃣ ' + t('once')]], def: 'monthly' }],
      onSave: v => upsert('bills', id, { name: v.name, amount: v.amount, date: v.date, repeat: v.repeat || 'monthly' }),
      onDelete: id && (() => remove('bills', id)) });
  }
};

function quickSheet() {
  openSheet(`<h3>${t('quickAdd')}</h3>
    <button class="mic-big" data-act="voice"><span>🎙️</span>${t('voice')}</button>
    <div class="quick-grid">${[['expense', '💸', 'addExpense', 'money'], ['income', '💰', 'addIncome', 'money'], ['meal', '🍽️', 'addMeal', 'energy'], ['exercise', '🏃', 'addExercise', 'energy'], ['task', '✅', 'addTask', 'time'], ['bill', '🧾', 'addBill', 'money']].map(([a, e, k, c]) => `<button class="qa" style="--qc:var(--${c})" data-act="${a}"><span>${e}</span>${t(k)}</button>`).join('')}</div>`);
}

/* ---------- voice ---------- */
const DIGITS = { '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9, '۰': 0, '۱': 1, '۲': 2, '۳': 3, '۴': 4, '۵': 5, '۶': 6, '۷': 7, '۸': 8, '۹': 9, '०': 0, '१': 1, '२': 2, '३': 3, '४': 4, '५': 5, '६': 6, '७': 7, '८': 8, '९': 9, '০': 0, '১': 1, '২': 2, '৩': 3, '৪': 4, '৫': 5, '৬': 6, '৭': 7, '৮': 8, '৯': 9 };
const normDigits = s => s.replace(/[٠-٩۰-۹०-९০-৯]/g, c => DIGITS[c]);
function stripWords(text, words) {
  let s = ' ' + text + ' ';
  for (const w of words.filter(w => w.includes(' ') || /[㐀-鿿]/.test(w))) s = s.split(w).join(' ');
  const single = new Set(words.filter(w => !w.includes(' ')).map(w => w.toLowerCase()));
  return s.split(/\s+/).filter(tok => tok && !single.has(tok.toLowerCase().replace(/[.,!?¡¿]/g, ''))).join(' ');
}
function parseVoice(raw) {
  const txt = normDigits(raw.trim());
  const low = txt.toLowerCase();
  const V = VOICE[S.settings.lang] || VOICE.en, E = VOICE.en;
  const has = list => list.some(w => low.includes(w.toLowerCase()));
  const m = low.replace(/(\d)[,\s.](\d{3})(?!\d)/g, '$1$2').match(/\d+(?:[.,]\d+)?/);
  const n = m ? parseFloat(m[0].replace(',', '.')) : undefined;
  const noNum = s => s.replace(/(\d)[,\s.](\d{3})(?!\d)/g, '$1$2').replace(/[$€£¥₹₽]?\d+(?:[.,]\d+)?[$€£¥₹₽]?/g, ' ').replace(/\s+/g, ' ').trim();
  if (has(V.kcal) || has(E.kcal)) {
    const kw = [...V.kcal, ...E.kcal, 'calories', 'calorías', 'calorias', 'калорий', 'калории'];
    let name = noNum(stripWords(low, [...kw, ...V.fill]));
    for (const k of kw) name = name.split(k).join(' ');
    return ['meal', { kcal: n, name: cap(name.replace(/\s+/g, ' ').trim()), meal: mealByHour() }];
  }
  if (has(V.task) || has(E.task)) {
    const tomorrow = has(V.tomorrow) || has(E.tomorrow);
    const title = stripWords(txt, [...V.task, ...E.task, ...V.tomorrow, ...E.tomorrow]).replace(/\s+/g, ' ').trim();
    return ['task', { title: cap(title), date: dk(addDays(new Date(), tomorrow ? 1 : 0)) }];
  }
  const inc = has(V.inc) || has(E.inc);
  let cat = 'other';
  if (inc) cat = SALARY_WORDS.some(w => low.includes(w)) ? 'salary' : 'other';
  else for (const c in CAT_WORDS) if (CAT_WORDS[c].some(w => low.includes(w))) { cat = c; break; }
  const note = cap(noNum(stripWords(txt, [...V.inc, ...E.inc, ...V.fill, ...E.fill])));
  return [inc ? 'income' : 'expense', { amount: n, cat, note }];
}
function startVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast(t('voiceNo')); return; }
  const r = new SR();
  r.lang = (LANGS[S.settings.lang] || LANGS.en).speech;
  r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  let final = '', aborted = false;
  openSheet(`<div class="listen"><button class="orb" data-act="voice" aria-label="${t('voice')}">🎙️</button><p id="vt">${t('listening')}</p><small>${t('voiceHint')}</small></div>`, 'voice');
  r.onresult = e => { let s = ''; for (const res of e.results) s += res[0].transcript; final = s; const el = $('#vt'); if (el) el.textContent = s; };
  r.onerror = () => {};
  r.onend = () => {
    if (aborted) return;
    $('.orb') && $('.orb').classList.add('idle');
    if (!final.trim()) { const el = $('#vt'); if (el) el.textContent = t('voiceFail'); return; }
    sheetCleanup = null;
    const [kind, data] = parseVoice(final);
    buzz(15);
    A[kind](data);
  };
  sheetCleanup = () => { aborted = true; try { r.abort(); } catch (e) {} };
  try { r.start(); buzz(10); } catch (e) { toast(t('voiceNo')); }
}

/* ---------- settings ---------- */
let resetArmed = false;
function settingsSheet() {
  resetArmed = false;
  openSheet(`<h3>⚙️ ${t('settings')}</h3>
    <label class="fld"><span>${t('yourName')}</span><input id="s-name" value="${esc(S.settings.name)}" autocomplete="given-name"></label>
    <label class="fld"><span>${t('language')}</span><select id="s-lang">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === S.settings.lang ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
    <label class="fld"><span>${t('currency')}</span><select id="s-cur">${CURRENCIES.map(c => `<option value="${c}" ${c === S.settings.currency ? 'selected' : ''}>${c} · ${esc(curName(c))}</option>`).join('')}</select></label>
    <label class="fld"><span>${t('calGoal')}</span><input id="s-cal" inputmode="numeric" value="${S.settings.calGoal}"></label>
    <div class="fld"><span>${t('theme')}</span><div class="chips"><button type="button" data-act="theme" data-arg="dark" class="${S.settings.theme !== 'light' ? 'on' : ''}">🌙 ${t('dark')}</button><button type="button" data-act="theme" data-arg="light" class="${S.settings.theme === 'light' ? 'on' : ''}">☀️ ${t('light')}</button></div></div>
    <div class="stack">
      <button class="btn ghost" data-act="export">⬇️ ${t('exportData')}</button>
      <label class="btn ghost">⬆️ ${t('importData')}<input type="file" id="s-imp" accept="application/json,.json" hidden></label>
      <button class="btn ghost danger" data-act="reset" id="s-reset">🗑️ ${t('reset')}</button>
    </div>
    <small class="muted center">🔒 ${t('privacy')} · Pulse v1.0</small>`);
  $('#s-name').onchange = e => { S.settings.name = e.target.value.trim(); persist(); render(); };
  $('#s-lang').onchange = e => { S.settings.lang = e.target.value; persist(); render(); settingsSheet(); };
  $('#s-cur').onchange = e => { S.settings.currency = e.target.value; persist(); render(); };
  $('#s-cal').onchange = e => { const v = parseInt(e.target.value, 10); if (v > 0) { S.settings.calGoal = v; persist(); render(); } };
  $('#s-imp').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(txt => {
      const d = JSON.parse(txt);
      if (!d || !Array.isArray(d.tx) || !d.settings) throw new Error('bad');
      const base = fresh(); S = Object.assign(base, d, { settings: Object.assign(base.settings, d.settings) });
      persist(); closeSheet(); render(); toast(t('imported'));
    }).catch(() => toast('✗'));
  };
}

/* ---------- actions ---------- */
const ACT = {
  go: a => go(a),
  quick: () => quickSheet(),
  voice: () => { if (sheetCleanup) { const f = sheetCleanup; sheetCleanup = null; f(); } startVoice(); },
  expense: a => A.expense(a && CAT_EMOJI[a] ? { cat: a } : {}),
  income: () => A.income(),
  meal: a => A.meal(MEALS.includes(a) ? { meal: a } : {}),
  exercise: () => A.exercise(),
  task: a => A.task(a ? { date: a } : {}),
  bill: () => A.bill(),
  again: id => { const m = S.meals.find(x => x.id === id); if (m) { S.meals.push({ id: uid(), name: m.name, kcal: m.kcal, meal: mealByHour(), ts: Date.now() }); persist(); render(); toast('+' + num(m.kcal) + ' ' + t('kcal')); buzz(12); } },
  edit: a => {
    const [coll, id] = a.split(':'), x = S[coll].find(i => i.id === id); if (!x) return;
    if (coll === 'tx') (isOut(x) ? A.expense : A.income)(x, id);
    else if (coll === 'meals') A.meal(x, id);
    else if (coll === 'workouts') A.exercise(x, id);
    else if (coll === 'tasks') A.task(x, id);
    else if (coll === 'bills') A.bill(x, id);
  },
  toggleTask: id => { const x = S.tasks.find(i => i.id === id); if (x) { x.done = !x.done; persist(); render(); buzz(x.done ? 15 : 5); } },
  payBill: id => {
    const b = S.bills.find(i => i.id === id); if (!b) return;
    const st = billState(b);
    if (b.repeat === 'once') b.paid = true; else { b.paidMonths = b.paidMonths || {}; b.paidMonths[mk(st.due)] = true; }
    S.tx.push({ id: uid(), type: 'out', amount: b.amount, cat: 'bills', note: b.name, ts: Date.now() });
    persist(); render(); toast(t('paid') + ' ✓'); buzz(15);
  },
  calPrev: () => { calM = new Date(calM.getFullYear(), calM.getMonth() - 1, 1); render(); },
  calNext: () => { calM = new Date(calM.getFullYear(), calM.getMonth() + 1, 1); render(); },
  pickDay: k => { selDay = k; render(); buzz(5); },
  settings: () => settingsSheet(),
  theme: v => { S.settings.theme = v; persist(); render(); settingsSheet(); },
  export: () => {
    const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `pulse-backup-${todayK()}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  reset: (a, el) => {
    if (!resetArmed) { resetArmed = true; el.textContent = '⚠️ ' + t('resetConfirm'); return; }
    S = fresh(); persist(); closeSheet(); render();
  },
  undo: () => { undoRemove(); $('#toast').classList.remove('show'); },
  close: () => closeSheet(),
  wLang: k => { S.settings._draftLang = k; S.settings.name = ($('#wname') || {}).value || ''; const c = ($('#wcur') || {}).value; if (c) S.settings.currency = c; render(); },
  wStart: () => {
    S.settings.lang = S.settings._draftLang || 'en';
    S.settings.name = $('#wname').value.trim();
    S.settings.currency = $('#wcur').value;
    delete S.settings._draftLang;
    persist(); render(); buzz(20);
  }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act; if (!ACT[act]) return;
  if (el.closest('.row') && el !== el.closest('.row')) e.stopPropagation();
  e.preventDefault();
  ACT[act](el.dataset.arg, el);
});
$('#sheet .scrim').addEventListener('click', closeSheet);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });

/* swipe the sheet down to close */
(() => {
  const panel = $('#sheet .panel'); let y0 = null, dy = 0;
  panel.addEventListener('touchstart', e => { if (panel.scrollTop <= 0) { y0 = e.touches[0].clientY; dy = 0; } }, { passive: true });
  panel.addEventListener('touchmove', e => { if (y0 == null) return; dy = e.touches[0].clientY - y0; if (dy > 0) panel.style.transform = `translateY(${dy}px)`; }, { passive: true });
  panel.addEventListener('touchend', () => { panel.style.transform = ''; if (dy > 90) closeSheet(); y0 = null; });
})();

window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (['home', 'money', 'energy', 'time'].includes(v) && v !== view) go(v); });

/* refresh "today" when the app comes back after midnight */
let lastDay = todayK();
document.addEventListener('visibilitychange', () => { if (!document.hidden && todayK() !== lastDay) { lastDay = todayK(); selDay = lastDay; render(); } });

/* ---------- logo ---------- */
function logoSVG(s) {
  return `<svg width="${s}" height="${s}" viewBox="0 0 64 64"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c6f432"/><stop offset=".5" stop-color="#ff6b4a"/><stop offset="1" stop-color="#8b7bff"/></linearGradient></defs><rect width="64" height="64" rx="18" fill="url(#lg)"/><path d="M10 34h11l5-12 8 22 6-14 4 4h10" fill="none" stroke="#0c0b12" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/* ---------- start ---------- */
render();
$('#main').classList.add('enter');
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
window.__pulse = { parseVoice, get state() { return S; } };
})();
