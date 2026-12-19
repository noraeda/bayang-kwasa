(function () {
'use strict';
const $ = s => document.querySelector(s);
const el = (tag, props, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    n.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return n;
};
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};

const CFG = window.CAFE_CONFIG || {};
const PAGE_TITLES = { dash: 'Dashboard', tasks: 'Tasks', book: 'Bookings', stock: '86 list', breaks: 'Break time', sup: 'Supervisor' };
const ROLES = [{ id: 'floor', label: 'Floor' }, { id: 'cashier', label: 'Cashier' }, { id: 'bar', label: 'Bar' }];
const SLOTS = ['Opening', 'Mid-day', 'Closing'];
const STATUS = [['booked', 'Booked'], ['seated', 'Seated'], ['done', 'Done'], ['noshow', 'No-show'], ['cancelled', 'Cancelled']];
const STATIONS = [{ id: 'bar', label: 'Bar' }, { id: 'pastry', label: 'Pastry' }, { id: 'kitchen', label: 'Kitchen' }];
const BREAK_STATIONS = ['Floor', 'Cashier', 'Bar', 'Kitchen'];
const BREAK_MINS = 60;
const BREAK_WIN_START = 16 * 60; // 4:00 pm
const BREAK_WIN_END = 19 * 60;   // 7:00 pm
const STOCK_STATUS = [{ id: 'out', label: '86 / Out', short: '86' }, { id: 'low', label: 'Low stock', short: 'Low' }];
const STARTERS = [
  ['floor', 'Opening', 'Wipe tables, chairs and menus'], ['floor', 'Opening', 'Set up table numbers and condiments'],
  ['floor', 'Opening', 'Check today\u2019s bookings and reserve tables'], ['floor', 'Mid-day', 'Clear and reset tables after rush'],
  ['floor', 'Mid-day', 'Check toilets and refill supplies'], ['floor', 'Closing', 'Sweep and mop dining area'],
  ['floor', 'Closing', 'Stack chairs and take out rubbish'],
  ['cashier', 'Opening', 'Count opening cash float'], ['cashier', 'Opening', 'Turn on POS and card machine'],
  ['cashier', 'Mid-day', 'Check QR payments are going through'], ['cashier', 'Closing', 'Print end-of-day sales report'],
  ['cashier', 'Closing', 'Count cash and lock the drawer'],
  ['bar', 'Opening', 'Warm up and clean the espresso machine'], ['bar', 'Opening', 'Restock milk, syrups and cups'],
  ['bar', 'Mid-day', 'Wipe down the bar and refill ice'], ['bar', 'Closing', 'Backflush machine and clean steam wands'],
  ['bar', 'Closing', 'Wash equipment and store milk in the fridge']
];

const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = s => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const fmtDay = s => parse(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtTime = t => { if (!t) return ''; const p = t.split(':').map(Number); return ((p[0] % 12) || 12) + ':' + pad(p[1]) + ' ' + (p[0] >= 12 ? 'pm' : 'am'); };
const mins = t => { const p = t.split(':').map(Number); return p[0] * 60 + p[1]; };
const nowMins = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
const fmtAt = iso => { try { return new Date(iso).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase(); } catch (e) { return ''; } };
const fmtWhen = iso => {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (isNaN(dt)) return '';
    const dStr = ymd(dt);
    const tStr = dt.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
    if (dStr === state.today) return 'today ' + tStr;
    if (dStr === shift(state.today, -1)) return 'yesterday ' + tStr;
    return fmtDay(dStr) + ' \u00b7 ' + tStr;
  } catch (e) { return ''; }
};
const fmtDur = m => {
  const v = Math.max(0, Math.round(m || 0));
  if (v < 60) return v + 'm';
  const h = Math.floor(v / 60), r = v % 60;
  return r ? h + 'h ' + r + 'm' : h + 'h';
};

const state = {
  user: null, name: '', isAdmin: false,
  tab: 'dash', role: 'floor', navOpen: false,
  today: ymd(new Date()), supDate: null, bookDate: null, breakDate: null,
  tasks: [], doneMap: new Map(), bookings: [], stock86: [], breaks: [],
  fresh: { tasks: false, done: false, bookings: false, stock86: false, breaks: false },
  open: new Set(), editingId: null, bkFormOpen: false,
  editingStockId: null, stFormOpen: false, stockFilter: 'all',
  breakStation: 'Floor', breakNote: ''
};
state.supDate = state.today;
state.bookDate = state.today;
state.breakDate = state.today;
const savedRole = store.get('cafe-role');
if (ROLES.some(r => r.id === savedRole)) {
  state.role = savedRole;
  const match = ROLES.find(r => r.id === savedRole);
  if (match) state.breakStation = match.label;
}

let auth = null, db = null, unsubs = [], slowTimer = null, installEvt = null;
const proofCache = new Map();
let pendingProof = null, uploadingTaskId = null, activePhoto = null;
let camStream = null, camContext = null, camCaptured = null, camReqId = 0, breakBusy = false;
const notices = {};

/* ---------- small helpers ---------- */
function setNotice(k, msg) { notices[k] = msg; renderNotice(); }
function clearNotice(k) { delete notices[k]; renderNotice(); }
function renderNotice() {
  const n = $('#notice'), msgs = Object.values(notices).filter(Boolean);
  n.hidden = !msgs.length;
  n.replaceChildren(...msgs.map(m => el('p', { text: m })));
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}
function armed(label, confirmLabel, onConfirm, cls) {
  const baseClass = cls || 'link danger';
  const b = el('button', { type: 'button', class: baseClass, text: label });
  let t = null;
  b.addEventListener('click', () => {
    if (b.dataset.armed) { clearTimeout(t); onConfirm(); return; }
    b.dataset.armed = '1'; b.textContent = confirmLabel; b.classList.add('armed');
    t = setTimeout(() => { delete b.dataset.armed; b.textContent = label; b.classList.remove('armed'); }, 4000);
  });
  return b;
}

/* ---------- derived data ---------- */
function tasksFor(role) {
  return state.tasks.filter(t => t.role === role && t.title).sort((a, b) =>
    (SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot)) || ((a.order || 0) - (b.order || 0)) || String(a.title).localeCompare(String(b.title)));
}
const isDone = (date, t) => state.doneMap.has(date + '_' + t.id);
function progress(role, date) {
  const ts = tasksFor(role); let n = 0;
  for (const t of ts) if (isDone(date, t)) n++;
  return { done: n, total: ts.length };
}
function totalProgress(date) {
  let done = 0, total = 0;
  for (const r of ROLES) {
    const p = progress(r.id, date);
    done += p.done; total += p.total;
  }
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}
const activeBookings = date => state.bookings.filter(b => b.date === date);
const countsAsBooked = b => b.status !== 'cancelled' && b.status !== 'noshow';
const sortBookings = rows => [...rows].sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')) || String(a.table || '').localeCompare(String(b.table || '')));
const stationObj = id => STATIONS.find(s => s.id === id) || STATIONS[0];
const sortedStock = list => [...list].sort((a, b) => {
  const rank = x => x.status === 'out' ? 0 : 1;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  const sDiff = STATIONS.findIndex(s => s.id === a.station) - STATIONS.findIndex(s => s.id === b.station);
  if (sDiff !== 0) return sDiff;
  return String(a.name || '').localeCompare(String(b.name || ''));
});
function bookingBadge(b, now) {
  const st = b.status || 'booked';
  if (st === 'seated') return { cls: 'is-seated', label: 'Seated' };
  if (st === 'booked' && b.time) {
    const diff = mins(b.time) - now;
    if (diff === 0) return { cls: 'is-soon', label: 'Now' };
    if (diff > 0 && diff <= 60) return { cls: 'is-soon', label: diff < 60 ? 'In ' + diff + 'm' : 'In 1h' };
    if (diff < 0) return { cls: 'is-due', label: 'Due' };
  }
  return { cls: 'is-booked', label: 'Booked' };
}
function breakWindowInfo() {
  const m = nowMins();
  if (m < BREAK_WIN_START) return { state: 'before', label: 'Opens at 4:00 pm', short: '4\u20137 pm', outside: true };
  if (m <= BREAK_WIN_END) return { state: 'open', label: 'Open now \u00b7 4:00 pm \u2013 7:00 pm', short: 'Open now', outside: false };
  return { state: 'after', label: 'Window ended at 7:00 pm', short: 'Ended 7 pm', outside: true };
}
const openBreaks = () => state.breaks.filter(b => !b.endAt).sort((a, b) => String(a.startAt || '').localeCompare(String(b.startAt || '')));
function breakTiming(b, nowMs) {
  const startMs = Date.parse(b.startAt);
  const fallbackEnd = isNaN(startMs) ? nowMs : startMs + BREAK_MINS * 60000;
  const expMs = b.expectedEndAt ? Date.parse(b.expectedEndAt) : fallbackEnd;
  const endRef = b.endAt ? Date.parse(b.endAt) : nowMs;
  const elapsed = isNaN(startMs) ? 0 : Math.max(0, Math.floor((endRef - startMs) / 60000));
  const isOver = !b.endAt && !isNaN(expMs) && nowMs >= expMs;
  const overMins = isOver ? Math.floor((nowMs - expMs) / 60000) : 0;
  const leftMins = (!b.endAt && !isOver && !isNaN(expMs)) ? Math.ceil((expMs - nowMs) / 60000) : 0;
  const pct = Math.min(100, Math.max(0, Math.round((elapsed / BREAK_MINS) * 100)));
  const expIso = isNaN(expMs) ? '' : new Date(expMs).toISOString();
  const endedLate = !!b.endAt && elapsed > BREAK_MINS;
  return { elapsed, isOver, overMins, leftMins, pct, expIso, endedLate };
}
const isMyName = n => String(n || '').trim().toLowerCase() === String(state.name || '').trim().toLowerCase();

/* ---------- drawer & navigation ---------- */
function setDrawer(open) {
  state.navOpen = !!open;
  $('#nav-drawer').classList.toggle('is-open', state.navOpen);
  $('#nav-backdrop').classList.toggle('is-open', state.navOpen);
  $('#nav-drawer').setAttribute('aria-hidden', String(!state.navOpen));
  $('#menu-btn').setAttribute('aria-expanded', String(state.navOpen));
  document.body.classList.toggle('nav-open', state.navOpen);
}
function renderNav() {
  const ids = ['dash', 'tasks', 'book', 'stock', 'breaks', 'sup'];
  $('#nav-sup').hidden = !state.isAdmin;
  if (state.tab === 'sup' && !state.isAdmin) state.tab = 'dash';

  for (const t of ids) {
    const nav = $('#nav-' + t);
    const view = $('#view-' + t);
    const active = state.tab === t;
    if (active) nav.setAttribute('aria-current', 'page');
    else nav.removeAttribute('aria-current');
    view.hidden = !active;
  }

  $('#page-title').textContent = PAGE_TITLES[state.tab] || 'Dashboard';
  $('#today-label').textContent = fmtDay(state.today) + (state.name ? ' \u00b7 Hi, ' + state.name : '');
  $('#quick-dash').hidden = state.tab === 'dash';
  $('#drawer-cafe').textContent = CFG.cafeName || 'Cafe crew board';
  $('#drawer-user').textContent = (state.name || 'Team') + ' \u00b7 ' + (state.isAdmin ? 'Supervisor' : 'Staff');

  const tp = totalProgress(state.today);
  const bt = $('#badge-tasks');
  bt.hidden = !tp.total;
  bt.textContent = tp.done + '/' + tp.total;

  const todayLive = activeBookings(state.today).filter(countsAsBooked);
  const upcoming = todayLive.filter(b => { const st = b.status || 'booked'; return st === 'booked' || st === 'seated'; });
  const now = nowMins();
  const soonCount = upcoming.filter(b => {
    const bd = bookingBadge(b, now);
    return bd && (bd.cls === 'is-soon' || bd.cls === 'is-due');
  }).length;

  const bb = $('#badge-book');
  bb.hidden = !upcoming.length;
  bb.textContent = String(upcoming.length);
  bb.className = 'nav-badge' + (soonCount ? ' is-warn' : '');

  const outCount = state.stock86.filter(x => x.status === 'out').length;
  const lowCount = state.stock86.length - outCount;
  const bs = $('#badge-stock');
  bs.hidden = !state.stock86.length;
  bs.textContent = outCount ? outCount + ' out' : lowCount + ' low';
  bs.className = 'nav-badge ' + (outCount ? 'is-out' : 'is-warn');

  const nowMs = Date.now();
  const activeBr = openBreaks();
  const overBrCount = activeBr.filter(b => breakTiming(b, nowMs).isOver).length;
  const bbr = $('#badge-breaks');
  bbr.hidden = !activeBr.length;
  bbr.textContent = overBrCount ? overBrCount + ' over' : activeBr.length + ' on';
  bbr.className = 'nav-badge ' + (overBrCount ? 'is-out' : 'is-ok');

  const bd = $('#badge-dash');
  const alertTotal = soonCount + overBrCount;
  bd.hidden = !alertTotal;
  bd.textContent = overBrCount ? overBrCount + ' over' : soonCount + ' soon';
  bd.className = 'nav-badge ' + (overBrCount ? 'is-out' : 'is-warn');

  const dot = $('#menu-dot');
  if (outCount > 0 || overBrCount > 0) {
    dot.hidden = false;
    dot.className = 'menu-dot';
  } else if (soonCount > 0) {
    dot.hidden = false;
    dot.className = 'menu-dot is-warn';
  } else {
    dot.hidden = true;
  }
}
function setTab(t) {
  if (t === 'sup' && !state.isAdmin) t = 'dash';
  state.tab = t;
  setDrawer(false);
  renderNav();
  window.scrollTo(0, 0);
}

/* ---------- rendering scheduler ---------- */
let rq = false;
function renderAll() {
  if (rq) return;
  rq = true;
  queueMicrotask(() => { rq = false; doRender(); });
}
function doRender() {
  if (!state.user) return;
  renderNav();
  renderDash();
  renderTasks();
  renderBookings();
  renderStock();
  renderBreaks();
  renderSup();
}

/* ---------- dashboard ---------- */
function renderDash() {
  const wrap = $('#dash-body');
  if (!wrap) return;

  const tp = totalProgress(state.today);
  const todayRows = sortBookings(activeBookings(state.today));
  const live = todayRows.filter(countsAsBooked);
  const upcoming = live.filter(b => { const st = b.status || 'booked'; return st === 'booked' || st === 'seated'; });
  const seatedCount = upcoming.filter(b => (b.status || 'booked') === 'seated').length;
  const waitingCount = upcoming.length - seatedCount;
  const pax = live.reduce((n, b) => n + (Number(b.pax) || 0), 0);
  const tmrDate = shift(state.today, 1);
  const tmrCount = activeBookings(tmrDate).filter(countsAsBooked).length;
  const now = nowMins();
  const soonCount = upcoming.filter(b => {
    const bd = bookingBadge(b, now);
    return bd && (bd.cls === 'is-soon' || bd.cls === 'is-due');
  }).length;
  const nextBk = upcoming.find(b => (b.status || 'booked') === 'booked' && b.time);

  const stockSorted = sortedStock(state.stock86);
  const outCount = stockSorted.filter(x => x.status === 'out').length;
  const lowCount = stockSorted.length - outCount;

  const nowMs = Date.now();
  const activeBr = openBreaks();
  const overBrCount = activeBr.filter(b => breakTiming(b, nowMs).isOver).length;
  const win = breakWindowInfo();

  // 1. Quick KPI 2x2 / 4-col row
  const bkSub = !live.length
    ? 'None today'
    : nextBk
      ? pax + ' pax \u00b7 ' + fmtTime(nextBk.time)
      : seatedCount
        ? seatedCount + ' seated'
        : 'All done';
  const stockSub = !state.fresh.stock86 && !stockSorted.length
    ? 'Loading\u2026'
    : !stockSorted.length
      ? 'All available'
      : [outCount ? outCount + ' out' : '', lowCount ? lowCount + ' low' : ''].filter(Boolean).join(' \u00b7 ');
  const brSub = activeBr.length
    ? (overBrCount
        ? overBrCount + ' overdue'
        : activeBr[0].byName + ' \u00b7 ' + breakTiming(activeBr[0], nowMs).leftMins + 'm left')
    : win.short;

  const kpis = el('div', { class: 'dash-stats' },
    el('button', { type: 'button', class: 'dash-stat', onclick: () => setTab('tasks') },
      el('span', { class: 'dash-stat-label', text: 'Tasks' }),
      el('span', { class: 'dash-stat-val', text: tp.total ? tp.done + '/' + tp.total : '0' }),
      el('div', { class: 'bar' }, el('i', { style: 'width:' + tp.pct + '%' })),
      el('span', { class: 'dash-stat-sub', text: tp.total ? (tp.done === tp.total ? 'All done' : tp.pct + '% done') : 'No tasks' })
    ),
    el('button', {
      type: 'button', class: 'dash-stat' + (soonCount ? ' is-warn' : ''),
      onclick: () => { setBookDate(state.today); setTab('book'); }
    },
      el('span', { class: 'dash-stat-label', text: 'Bookings' }),
      el('span', { class: 'dash-stat-val', text: String(live.length) }),
      el('span', { class: 'dash-stat-sub', text: bkSub })
    ),
    el('button', {
      type: 'button', class: 'dash-stat' + (outCount ? ' is-out' : lowCount ? ' is-warn' : ''),
      onclick: () => { state.stockFilter = 'all'; setTab('stock'); renderStock(); }
    },
      el('span', { class: 'dash-stat-label', text: '86 / Low' }),
      el('span', { class: 'dash-stat-val', text: String(stockSorted.length) }),
      el('span', { class: 'dash-stat-sub', text: stockSub })
    ),
    el('button', {
      type: 'button', class: 'dash-stat' + (overBrCount ? ' is-out' : activeBr.length ? ' is-info' : ''),
      onclick: () => setTab('breaks')
    },
      el('span', { class: 'dash-stat-label', text: 'On break' }),
      el('span', { class: 'dash-stat-val', text: String(activeBr.length) }),
      el('span', { class: 'dash-stat-sub', text: brSub })
    )
  );

  // 2. Reservations quick check card
  let bkBody;
  if (!state.fresh.bookings && !todayRows.length) {
    bkBody = el('p', { class: 'sub', text: 'Loading today\u2019s bookings\u2026' });
  } else if (upcoming.length) {
    bkBody = el('div', { class: 'dash-bk-list' }, upcoming.map(b => {
      const bd = bookingBadge(b, now);
      return el('button', {
        type: 'button', class: 'dash-bk-row ' + bd.cls,
        onclick: () => { setBookDate(state.today); setTab('book'); }
      },
        el('span', { class: 'dash-bk-time', text: fmtTime(b.time) || 'TBD' }),
        el('div', { class: 'dash-bk-info' },
          el('div', { class: 'dash-bk-line1' },
            el('strong', { text: b.pax + ' pax' }),
            b.table ? el('span', { class: 'tag', text: 'Table ' + b.table }) : el('span', { class: 'sub', text: 'No table' })
          ),
          b.note ? el('span', { class: 'dash-bk-note', text: b.note }) : null
        ),
        el('span', { class: 'dash-pill ' + bd.cls, text: bd.label })
      );
    }));
  } else {
    bkBody = el('div', { class: 'dash-empty' },
      el('span', { text: live.length ? 'All ' + live.length + ' booking' + (live.length === 1 ? '' : 's') + ' done for today.' : 'No reservations scheduled for today.' }),
      el('button', { type: 'button', class: 'dash-link', text: '+ Add booking', onclick: () => openNewBooking(state.today) })
    );
  }

  const bkFooter = (upcoming.length || tmrCount)
    ? el('div', { class: 'dash-foot-links' },
        el('span', { class: 'sub', text: upcoming.length ? (waitingCount + ' upcoming' + (seatedCount ? ' \u00b7 ' + seatedCount + ' seated' : '') + ' \u00b7 ' + pax + ' pax total') : 'No upcoming today' }),
        tmrCount ? el('button', {
          type: 'button', class: 'dash-link muted', text: 'Tomorrow: ' + tmrCount + ' \u203a',
          onclick: () => { setBookDate(tmrDate); setTab('book'); }
        }) : null
      )
    : null;

  const bkCard = el('section', { class: 'dash-card' },
    el('div', { class: 'dash-head' },
      el('div', { class: 'dash-title-wrap' },
        el('h2', { class: 'dash-title', text: 'Reservations' }),
        soonCount ? el('span', { class: 'dash-alert', text: soonCount + ' coming up' }) : null
      ),
      el('div', { class: 'dash-links' },
        upcoming.length ? el('button', { type: 'button', class: 'dash-link muted', text: '+ Add', onclick: () => openNewBooking(state.today) }) : null,
        el('button', { type: 'button', class: 'dash-link', text: 'View all \u203a', onclick: () => { setBookDate(state.today); setTab('book'); } })
      )
    ),
    bkBody,
    bkFooter
  );

  // 3. 86 & Low stock quick check card
  let stockBody;
  if (!state.fresh.stock86 && !stockSorted.length) {
    stockBody = el('p', { class: 'sub', text: 'Loading stock status\u2026' });
  } else if (!stockSorted.length) {
    stockBody = el('div', { class: 'dash-empty' },
      el('span', { class: 'dash-stock-ok', text: 'All items available' }),
      el('button', { type: 'button', class: 'dash-link', text: '+ Flag item', onclick: () => openNewStock() })
    );
  } else {
    stockBody = el('div', { class: 'dash-stock-chips' }, stockSorted.map(item => {
      const st = stationObj(item.station);
      const isOut = item.status === 'out';
      return el('button', {
        type: 'button', class: 'dash-stock-chip ' + (isOut ? 'is-out' : 'is-low'),
        onclick: () => { state.stockFilter = 'all'; setTab('stock'); renderStock(); }
      },
        el('span', { class: 'dash-stock-tag', text: isOut ? '86' : 'Low' }),
        el('span', { class: 'dash-stock-name', text: item.name }),
        el('span', { class: 'dash-stock-meta', text: st.label + (item.note ? ' \u00b7 ' + item.note : '') })
      );
    }));
  }

  const stockCard = el('section', { class: 'dash-card' },
    el('div', { class: 'dash-head' },
      el('div', { class: 'dash-title-wrap' },
        el('h2', { class: 'dash-title', text: '86 & Low stock' }),
        outCount ? el('span', { class: 'dash-alert is-out', text: outCount + ' out' })
          : lowCount ? el('span', { class: 'dash-alert', text: lowCount + ' low' }) : null
      ),
      el('div', { class: 'dash-links' },
        stockSorted.length ? el('button', { type: 'button', class: 'dash-link muted', text: '+ Flag', onclick: () => openNewStock() }) : null,
        el('button', { type: 'button', class: 'dash-link', text: 'Manage \u203a', onclick: () => { state.stockFilter = 'all'; setTab('stock'); renderStock(); } })
      )
    ),
    stockBody
  );

  // 4. Breaks quick check card
  let brBody;
  if (!state.fresh.breaks && !state.breaks.length) {
    brBody = el('p', { class: 'sub', text: 'Loading break status\u2026' });
  } else if (activeBr.length) {
    brBody = el('div', { class: 'dash-bk-list' }, activeBr.map(b => {
      const tm = breakTiming(b, nowMs);
      const pillText = tm.isOver ? (tm.overMins ? 'Over ' + fmtDur(tm.overMins) : 'Time up') : tm.leftMins + 'm left';
      return el('button', {
        type: 'button', class: 'dash-bk-row ' + (tm.isOver ? 'is-over' : 'is-info'),
        onclick: () => setTab('breaks')
      },
        el('span', { class: 'dash-bk-time', text: fmtAt(b.startAt) || 'Now' }),
        el('div', { class: 'dash-bk-info' },
          el('div', { class: 'dash-bk-line1' },
            el('strong', { text: b.byName || 'Staff' }),
            b.station ? el('span', { class: 'tag', text: b.station }) : null
          ),
          el('span', { class: 'dash-bk-note', text: 'Back by ' + fmtAt(tm.expIso) + (b.date !== state.today ? ' (' + fmtDay(b.date) + ')' : '') })
        ),
        el('span', { class: 'dash-pill ' + (tm.isOver ? 'is-over' : 'is-info'), text: pillText })
      );
    }));
  } else {
    brBody = el('div', { class: 'dash-empty' },
      el('span', { text: win.state === 'open' ? 'No one on break right now. Closing break window is open.' : 'No one on break \u00b7 Closing shift break: 4:00 pm \u2013 7:00 pm.' }),
      el('button', { type: 'button', class: 'dash-link', text: 'Open breaks \u203a', onclick: () => setTab('breaks') })
    );
  }

  const brCard = el('section', { class: 'dash-card' },
    el('div', { class: 'dash-head' },
      el('div', { class: 'dash-title-wrap' },
        el('h2', { class: 'dash-title', text: 'On break now' }),
        overBrCount ? el('span', { class: 'dash-alert is-out', text: overBrCount + ' overdue' })
          : activeBr.length ? el('span', { class: 'dash-alert is-info', text: activeBr.length + ' away' })
          : win.state === 'open' ? el('span', { class: 'dash-alert is-ok', text: 'Open 4\u20137 pm' }) : null
      ),
      activeBr.length ? el('button', { type: 'button', class: 'dash-link', text: 'Manage \u203a', onclick: () => setTab('breaks') }) : null
    ),
    brBody
  );

  // 5. Station progress shortcuts card
  const stationsCard = el('section', { class: 'dash-card' },
    el('div', { class: 'dash-head' },
      el('h2', { class: 'dash-title', text: 'Tasks by station' }),
      el('button', { type: 'button', class: 'dash-link', text: 'Open tasks \u203a', onclick: () => setTab('tasks') })
    ),
    el('div', { class: 'dash-stations' }, ROLES.map(r => {
      const p = progress(r.id, state.today);
      const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
      return el('button', {
        type: 'button', class: 'dash-station r-' + r.id,
        onclick: () => { state.role = r.id; store.set('cafe-role', r.id); setTab('tasks'); renderTasks(); }
      },
        el('div', { class: 'dash-station-top' },
          el('span', { class: 'dot', 'aria-hidden': 'true' }),
          el('span', { text: r.label })
        ),
        el('div', { class: 'bar' }, el('i', { style: 'width:' + pct + '%' })),
        el('span', { class: 'dash-station-cnt', text: p.total ? p.done + ' / ' + p.total + ' done' : 'No tasks' })
      );
    }))
  );

  wrap.replaceChildren(kpis, bkCard, stockCard, brCard, stationsCard);
}

/* ---------- tasks ---------- */
function seedStarters() {
  const batch = db.batch();
  STARTERS.forEach((s, i) => batch.set(db.collection('tasks').doc(), { role: s[0], slot: s[1], title: s[2], order: i + 1 }));
  batch.commit().then(() => toast('Starter tasks added')).catch(() => toast('Could not add tasks. Check your connection.'));
}
function taskRow(t) {
  const docId = state.today + '_' + t.id;
  const d = state.doneMap.get(docId);
  const id = 'cb-' + t.id;
  const busy = uploadingTaskId === t.id;
  const cb = el('input', {
    type: 'checkbox', id, checked: !!d, disabled: busy,
    onchange: e => { const on = e.target.checked; e.target.blur(); toggleTask(t, on); }
  });
  const meta = d
    ? el('div', { class: 'task-meta' },
        el('span', { class: 'who', text: 'Done' + (d.byName ? ' by ' + d.byName : '') + (d.at ? ' \u00b7 ' + fmtAt(d.at) : '') }),
        d.hasPhoto
          ? el('span', { class: 'proof-pill is-ok', text: 'Proof' })
          : el('span', { class: 'proof-pill is-miss', text: 'No proof' })
      )
    : null;
  const sideBtn = busy
    ? el('button', { type: 'button', class: 'proof-btn', disabled: true, text: 'Saving\u2026' })
    : (d && d.hasPhoto)
      ? el('button', { type: 'button', class: 'proof-btn is-view', text: 'View', onclick: () => openPhoto(state.today, t) })
      : el('button', { type: 'button', class: 'proof-btn' + (d ? ' is-miss' : ''), text: d ? 'Add photo' : 'Photo', onclick: () => pickProof(t, state.today) });
  return el('li', { class: 'task' + (d ? ' is-done' : '') },
    cb,
    el('label', { for: id }, el('span', { class: 'ttl', text: t.title }), meta),
    el('div', { class: 'task-side' }, sideBtn)
  );
}
function renderTasks() {
  $('#roles').replaceChildren(...ROLES.map(r => {
    const p = progress(r.id, state.today);
    return el('button', {
      type: 'button', class: 'rolepill r-' + r.id, 'aria-pressed': String(state.role === r.id),
      onclick: () => { state.role = r.id; store.set('cafe-role', r.id); renderTasks(); }
    }, el('span', { class: 'dot', 'aria-hidden': 'true' }), el('span', { class: 'rl', text: r.label }),
       el('span', { class: 'rc', text: p.total ? p.done + ' of ' + p.total + ' done' : 'No tasks' }));
  }));

  const role = ROLES.find(r => r.id === state.role);
  const ts = tasksFor(role.id), p = progress(role.id, state.today);
  const kids = [];
  if (!ts.length && !state.fresh.tasks) {
    kids.push(el('div', { class: 'empty' }, el('p', { text: 'Loading today\u2019s tasks\u2026' })));
  } else if (!ts.length) {
    const none = !state.tasks.length;
    kids.push(el('div', { class: 'empty' },
      el('p', { text: state.isAdmin ? 'No tasks for ' + role.label + ' yet.' : 'No tasks set for ' + role.label + ' yet. Ask your supervisor to add them.' }),
      state.isAdmin && none ? el('button', { type: 'button', class: 'btn', text: 'Add starter tasks for all roles', onclick: seedStarters }) : null,
      state.isAdmin && !none ? el('p', { class: 'sub', text: 'Add some in Supervisor from the menu.' }) : null));
  } else {
    kids.push(el('div', { class: 'progress r-' + role.id },
      el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(p.total), 'aria-valuenow': String(p.done), 'aria-label': role.label + ' progress' },
        el('i', { style: 'width:' + Math.round((p.done / p.total) * 100) + '%' })),
      el('p', { class: 'sub', text: p.done === p.total ? 'All ' + role.label.toLowerCase() + ' tasks done for today' : p.done + ' of ' + p.total + ' done for today' })));
    const slots = SLOTS.concat(ts.some(t => !SLOTS.includes(t.slot)) ? ['Other'] : []);
    for (const s of slots) {
      const group = ts.filter(t => s === 'Other' ? !SLOTS.includes(t.slot) : t.slot === s);
      if (!group.length) continue;
      kids.push(el('h2', { class: 'slot', text: s }), el('ul', { class: 'tasklist' }, group.map(taskRow)));
    }
  }
  $('#tasks-body').replaceChildren(...kids);
}
function toggleTask(t, on) {
  const docId = state.today + '_' + t.id;
  const d = state.doneMap.get(docId);
  if (!on && d && d.hasPhoto) {
    if (!window.confirm('Untick this task and remove its proof photo?')) {
      renderAll();
      return;
    }
    const batch = db.batch();
    batch.delete(db.collection('done').doc(docId));
    batch.delete(db.collection('proofs').doc(docId));
    batch.commit()
      .then(() => proofCache.delete(docId))
      .catch(() => { toast('Could not untick that task. Check your connection and try again.'); renderAll(); });
    return;
  }
  const ref = db.collection('done').doc(docId);
  const p = on
    ? ref.set({ date: state.today, taskId: t.id, byName: state.name, at: new Date().toISOString(), hasPhoto: false })
    : ref.delete();
  p.catch(() => { toast('Could not save that tick. Check your connection and try again.'); renderAll(); });
}

/* ---------- task proof photos ---------- */
function compressPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file || (file.type && !file.type.startsWith('image/'))) { reject(new Error('not-image')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const encode = (maxSide, quality) => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (!w || !h) return null;
          const scale = Math.min(1, maxSide / Math.max(w, h));
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          return c.toDataURL('image/jpeg', quality);
        };
        let out = encode(900, 0.65);
        if (out && out.length > 260000) out = encode(720, 0.55);
        if (out && out.length > 350000) out = encode(560, 0.45);
        if (!out || out.length > 750000) { reject(new Error('too-big')); return; }
        resolve(out);
      } catch (err) { reject(err); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('load-fail')); };
    img.src = url;
  });
}
function pickProof(t, docDate) {
  pendingProof = { task: t, date: docDate || state.today };
  const inp = $('#proof-file');
  inp.value = '';
  inp.click();
}
async function uploadProof(t, file, docDate) {
  const date = docDate || state.today;
  const docId = date + '_' + t.id;
  uploadingTaskId = t.id;
  renderAll();
  try {
    const photo = await compressPhoto(file);
    const at = new Date().toISOString();
    const batch = db.batch();
    batch.set(db.collection('proofs').doc(docId), { date, taskId: t.id, photo, byName: state.name, at });
    batch.set(db.collection('done').doc(docId), { date, taskId: t.id, byName: state.name, at, hasPhoto: true });
    await batch.commit();
    proofCache.set(docId, { photo, byName: state.name, at });
    toast('Proof saved & task ticked');
    if (activePhoto && activePhoto.docId === docId) openPhoto(date, t);
  } catch (err) {
    const msg = err && err.message === 'not-image'
      ? 'Please choose an image file.'
      : err && err.message === 'too-big'
        ? 'Photo is too large even after resizing. Try taking another shot.'
        : 'Could not save proof photo. Check Firestore rules and your connection.';
    toast(msg);
  } finally {
    uploadingTaskId = null;
    renderAll();
  }
}
async function openPhoto(docDate, t) {
  const docId = docDate + '_' + t.id;
  const d = state.doneMap.get(docId) || {};
  activePhoto = { docId, date: docDate, task: t, type: 'task' };
  $('#pm-title').textContent = t.title || 'Task proof';
  $('#pm-meta').textContent = (d.byName ? 'By ' + d.byName : 'Completed') + (d.at ? ' \u00b7 ' + fmtWhen(d.at) : '');
  $('#pm-replace').hidden = docDate !== state.today;
  $('#pm-remove').hidden = !(docDate === state.today || state.isAdmin);
  $('#pm-foot').hidden = $('#pm-replace').hidden && $('#pm-remove').hidden;
  const img = $('#pm-img'), status = $('#pm-status');
  $('#photo-modal').hidden = false;

  const cached = proofCache.get(docId);
  if (cached && cached.photo) {
    status.hidden = true;
    img.src = cached.photo;
    img.hidden = false;
    return;
  }
  img.hidden = true;
  img.removeAttribute('src');
  status.textContent = 'Loading photo\u2026';
  status.hidden = false;
  try {
    const snap = await db.collection('proofs').doc(docId).get();
    if (!activePhoto || activePhoto.docId !== docId) return;
    const data = snap.exists ? snap.data() : null;
    if (!data || !data.photo) {
      status.textContent = 'No photo found for this task.';
      return;
    }
    proofCache.set(docId, { photo: data.photo, byName: data.byName, at: data.at });
    $('#pm-meta').textContent = (data.byName ? 'By ' + data.byName : 'Completed') + (data.at ? ' \u00b7 ' + fmtWhen(data.at) : '');
    status.hidden = true;
    img.src = data.photo;
    img.hidden = false;
  } catch (e) {
    if (activePhoto && activePhoto.docId === docId) status.textContent = 'Could not load photo. Check Firestore rules and your connection.';
  }
}
async function openBreakPhoto(b, kind) {
  const proofId = b.id + '_' + kind;
  const cacheKey = 'bp_' + proofId;
  activePhoto = { docId: cacheKey, type: 'break' };
  const label = kind === 'start' ? 'Start break proof' : 'Return break proof';
  $('#pm-title').textContent = (b.byName || 'Staff') + ' \u2014 ' + label;
  const timeRef = kind === 'start' ? b.startAt : b.endAt;
  $('#pm-meta').textContent = (b.station ? b.station + ' \u00b7 ' : '') + (timeRef ? fmtWhen(timeRef) : '');
  $('#pm-replace').hidden = true;
  $('#pm-remove').hidden = true;
  $('#pm-foot').hidden = true;
  const img = $('#pm-img'), status = $('#pm-status');
  $('#photo-modal').hidden = false;

  const cached = proofCache.get(cacheKey);
  if (cached && cached.photo) {
    status.hidden = true;
    img.src = cached.photo;
    img.hidden = false;
    return;
  }
  img.hidden = true;
  img.removeAttribute('src');
  status.textContent = 'Loading photo\u2026';
  status.hidden = false;
  try {
    const snap = await db.collection('breakProofs').doc(proofId).get();
    if (!activePhoto || activePhoto.docId !== cacheKey) return;
    const data = snap.exists ? snap.data() : null;
    if (!data || !data.photo) {
      status.textContent = 'No proof photo found.';
      return;
    }
    proofCache.set(cacheKey, { photo: data.photo, byName: data.byName, at: data.at });
    $('#pm-meta').textContent = (data.byName ? data.byName + ' \u00b7 ' : '') + (data.at ? fmtWhen(data.at) : '');
    status.hidden = true;
    img.src = data.photo;
    img.hidden = false;
  } catch (e) {
    if (activePhoto && activePhoto.docId === cacheKey) status.textContent = 'Could not load photo. Check Firestore rules and your connection.';
  }
}
function closePhoto() {
  activePhoto = null;
  const modal = $('#photo-modal');
  if (modal) modal.hidden = true;
  const img = $('#pm-img');
  if (img) { img.hidden = true; img.removeAttribute('src'); }
}

/* ---------- live rear camera (no gallery) ---------- */
function stopCamStream() {
  if (camStream) {
    camStream.getTracks().forEach(tr => tr.stop());
    camStream = null;
  }
  const vid = $('#cam-video');
  if (vid) vid.srcObject = null;
}
function closeCam() {
  camReqId++;
  stopCamStream();
  camContext = null;
  camCaptured = null;
  const modal = $('#cam-modal');
  if (modal) modal.hidden = true;
  $('#cam-video').hidden = true;
  $('#cam-preview').hidden = true;
  $('#cam-preview').removeAttribute('src');
  $('#cam-stamp').textContent = '';
}
async function startCamStream() {
  const reqId = ++camReqId;
  stopCamStream();
  camCaptured = null;
  const vid = $('#cam-video'), prev = $('#cam-preview'), msg = $('#cam-msg');
  prev.hidden = true; prev.removeAttribute('src');
  vid.hidden = true;
  msg.hidden = false;
  msg.textContent = 'Opening rear camera\u2026';
  $('#cam-snap').hidden = false;
  $('#cam-snap').disabled = true;
  $('#cam-retake').hidden = true;
  $('#cam-use').hidden = true;
  $('#cam-stamp').textContent = '';

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    msg.textContent = 'Live camera is not supported in this browser. Open this app in Chrome or Safari over HTTPS (gallery uploads are disabled).';
    return;
  }
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false
    });
  } catch (err) {
    if (err && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      } catch (err2) { err = err2; }
    }
    if (!stream) {
      if (reqId !== camReqId || !camContext) return;
      msg.textContent = err && err.name === 'NotAllowedError'
        ? 'Camera access is blocked. Allow Camera permission in your browser or phone settings, then tap Close and try again.'
        : 'Could not open the camera. Make sure no other app is using it, then try again.';
      return;
    }
  }
  if (reqId !== camReqId || !camContext) {
    stream.getTracks().forEach(tr => tr.stop());
    return;
  }
  camStream = stream;
  vid.srcObject = stream;
  try {
    await vid.play();
  } catch (e) {}
  if (reqId !== camReqId || !camContext) return;
  msg.hidden = true;
  vid.hidden = false;
  $('#cam-snap').disabled = false;
}
function openCam(ctx) {
  camContext = ctx;
  $('#cam-title').textContent = ctx.title || 'Take live proof photo';
  $('#cam-sub').textContent = 'Rear camera only \u00b7 gallery disabled';
  $('#cam-modal').hidden = false;
  startCamStream();
}
function captureCamFrame() {
  const vid = $('#cam-video');
  const vw = vid.videoWidth, vh = vid.videoHeight;
  if (!vw || !vh) { toast('Camera is still loading. Try again.'); return; }
  const nowDt = new Date();
  const stampAt = nowDt.toISOString();
  const actionLabel = camContext && camContext.kind === 'end' ? 'END BREAK' : 'START BREAK';
  const nameLabel = camContext && camContext.byName ? camContext.byName : (state.name || 'Staff');
  const dateLabel = nowDt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const timeLabel = nowDt.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
  const stampText = actionLabel + ' \u00b7 ' + nameLabel + ' \u00b7 ' + dateLabel + ' ' + timeLabel;

  const encode = (maxSide, quality) => {
    const scale = Math.min(1, maxSide / Math.max(vw, vh));
    const w = Math.max(1, Math.round(vw * scale));
    const h = Math.max(1, Math.round(vh * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.drawImage(vid, 0, 0, w, h);
    const fs = Math.max(12, Math.round(w * 0.03));
    const barH = Math.round(fs * 2.2);
    g.fillStyle = 'rgba(15, 24, 22, 0.78)';
    g.fillRect(0, h - barH, w, barH);
    g.fillStyle = '#FFFFFF';
    g.font = '600 ' + fs + 'px system-ui, -apple-system, sans-serif';
    g.textBaseline = 'middle';
    g.fillText(stampText, Math.round(fs * 0.7), h - barH / 2, w - Math.round(fs * 1.4));
    return c.toDataURL('image/jpeg', quality);
  };
  let dataUrl = encode(900, 0.65);
  if (dataUrl.length > 260000) dataUrl = encode(720, 0.55);
  if (dataUrl.length > 350000) dataUrl = encode(560, 0.45);
  if (dataUrl.length > 750000) { toast('Captured photo is too large. Retake and try again.'); return; }

  camCaptured = { photo: dataUrl, at: stampAt, stampText };
  stopCamStream();
  vid.hidden = true;
  const prev = $('#cam-preview');
  prev.src = dataUrl;
  prev.hidden = false;
  $('#cam-msg').hidden = true;
  $('#cam-stamp').textContent = 'Stamped: ' + stampText;
  $('#cam-snap').hidden = true;
  $('#cam-retake').hidden = false;
  $('#cam-use').hidden = false;
  $('#cam-use').disabled = false;
}
async function confirmCamPhoto() {
  if (!camCaptured || !camContext) return;
  const ctx = camContext;
  const cap = camCaptured;
  const btn = $('#cam-use');
  btn.disabled = true;
  breakBusy = true;
  try {
    if (ctx.kind === 'start') {
      const ref = db.collection('breaks').doc();
      const proofId = ref.id + '_start';
      const expAt = new Date(Date.parse(cap.at) + BREAK_MINS * 60000).toISOString();
      const m = nowMins();
      const outside = m < BREAK_WIN_START || m > BREAK_WIN_END;
      const batch = db.batch();
      batch.set(ref, {
        date: state.today,
        byName: state.name,
        station: ctx.station || '',
        note: ctx.note || '',
        startAt: cap.at,
        expectedEndAt: expAt,
        endAt: null,
        hasStartPhoto: true,
        hasEndPhoto: false,
        outsideWindow: outside
      });
      batch.set(db.collection('breakProofs').doc(proofId), {
        date: state.today,
        breakId: ref.id,
        kind: 'start',
        photo: cap.photo,
        byName: state.name,
        at: cap.at
      });
      await batch.commit();
      proofCache.set('bp_' + proofId, { photo: cap.photo, byName: state.name, at: cap.at });
      state.breakNote = '';
      closeCam();
      toast('Break started \u00b7 back by ' + fmtAt(expAt));
    } else if (ctx.kind === 'end') {
      const br = ctx.breakRecord;
      const proofId = br.id + '_end';
      const batch = db.batch();
      batch.update(db.collection('breaks').doc(br.id), { endAt: cap.at, hasEndPhoto: true });
      batch.set(db.collection('breakProofs').doc(proofId), {
        date: br.date || state.today,
        breakId: br.id,
        kind: 'end',
        photo: cap.photo,
        byName: state.name,
        at: cap.at
      });
      await batch.commit();
      proofCache.set('bp_' + proofId, { photo: cap.photo, byName: state.name, at: cap.at });
      closeCam();
      toast('Welcome back! Break logged.');
    }
  } catch (e) {
    toast('Could not save break proof. Check Firestore rules and your connection.');
    btn.disabled = false;
  } finally {
    breakBusy = false;
    renderAll();
  }
}

/* ---------- break time page ---------- */
function renderBreaks() {
  const wrap = $('#br-body');
  if (!wrap) return;
  const nowMs = Date.now();
  const win = breakWindowInfo();
  const d = state.breakDate, T = state.today, minD = shift(T, -6);
  const activeBr = openBreaks();
  const myActive = activeBr.find(b => isMyName(b.byName));
  const kids = [];

  // Shift & window summary card
  kids.push(el('div', { class: 'br-info' + (win.state === 'open' ? ' is-open' : '') },
    el('div', { class: 'br-info-top' },
      el('strong', { text: 'Closing shift break (1 hour)' }),
      el('span', { class: 'dash-alert ' + (win.state === 'open' ? 'is-ok' : 'is-info'), text: win.label })
    ),
    el('p', { class: 'sub', text: 'Closing (3:00 pm \u2013 12:00 am): 1-hour break, take turns between 4:00 pm \u2013 7:00 pm. Opening (7:00 am \u2013 3:00 pm): no break.' })
  ));

  // Date selector (today + past 6 days)
  kids.push(el('div', { class: 'datenav' },
    el('button', { type: 'button', class: 'btn ghost sq', 'aria-label': 'Previous day', disabled: d <= minD, onclick: () => { state.breakDate = shift(d, -1); renderBreaks(); } }, '\u2039'),
    el('div', { class: 'dlabel' }, el('strong', { text: fmtDay(d) }), el('span', { class: 'sub', text: d === T ? 'Today' : 'Past day' })),
    el('button', { type: 'button', class: 'btn ghost sq', 'aria-label': 'Next day', disabled: d >= T, onclick: () => { state.breakDate = shift(d, 1); renderBreaks(); } }, '\u203a')));

  // Active breaks section (shown when viewing today or if any break is still open)
  if (d === T || activeBr.length) {
    kids.push(el('h2', { class: 'slot', text: 'On break right now (' + activeBr.length + ')' }));
    if (!state.fresh.breaks && !state.breaks.length) {
      kids.push(el('p', { class: 'sub', text: 'Loading breaks\u2026' }));
    } else if (!activeBr.length) {
      kids.push(el('p', { class: 'sub', text: 'No one is on break right now.' }));
    } else {
      for (const b of activeBr) {
        const tm = breakTiming(b, nowMs);
        const mine = isMyName(b.byName);
        const canClose = mine || state.isAdmin;
        const timerText = tm.isOver
          ? (tm.overMins ? 'Over ' + fmtDur(tm.overMins) : 'Time\u2019s up')
          : tm.leftMins + 'm left';
        const actions = [];
        if (b.hasStartPhoto) {
          actions.push(el('button', { type: 'button', class: 'proof-btn is-view', text: 'Start photo', onclick: () => openBreakPhoto(b, 'start') }));
        }
        if (canClose) {
          actions.push(el('button', {
            type: 'button', class: 'btn', disabled: breakBusy, text: 'End break (+ live photo)',
            onclick: () => openCam({ kind: 'end', title: 'Return photo \u2014 ' + (b.byName || 'Staff'), byName: b.byName, breakRecord: b })
          }));
          actions.push(el('button', {
            type: 'button', class: 'link', text: 'End without photo',
            onclick: () => {
              if (!window.confirm('End ' + (b.byName || 'this') + ' break without a return photo? It will be tagged No return photo.')) return;
              db.collection('breaks').doc(b.id).update({ endAt: new Date().toISOString(), hasEndPhoto: false })
                .then(() => toast('Break ended (no return photo)'))
                .catch(() => toast('Could not end break. Check your connection.'));
            }
          }));
        }
        if (state.isAdmin) {
          actions.push(armed('Remove', 'Tap again', () => deleteBreak(b)));
        }

        kids.push(el('div', { class: 'br-active' + (tm.isOver ? ' is-over' : '') + (mine ? ' is-mine' : '') },
          el('div', { class: 'br-active-top' },
            el('div', { class: 'br-name-line' },
              el('span', { class: 'br-name', text: b.byName || 'Staff' }),
              mine ? el('span', { class: 'proof-pill is-ok', text: 'You' }) : null,
              b.station ? el('span', { class: 'tag', text: b.station }) : null,
              b.outsideWindow ? el('span', { class: 'proof-pill is-miss', text: 'Outside 4\u20137 pm' }) : null
            ),
            el('span', { class: 'br-timer', text: timerText })
          ),
          el('p', { class: 'br-meta', text: 'Started ' + fmtAt(b.startAt) + (b.date !== T ? ' (' + fmtDay(b.date) + ')' : '') + ' \u00b7 Back by ' + fmtAt(tm.expIso) + ' \u00b7 ' + fmtDur(tm.elapsed) + ' elapsed' }),
          b.note ? el('p', { class: 'sub', text: b.note }) : null,
          el('div', { class: 'bar ' + (tm.isOver ? 'is-over' : 'is-active') }, el('i', { style: 'width:' + tm.pct + '%' })),
          actions.length ? el('div', { class: 'br-actions' }, actions) : null
        ));
      }
    }
  }

  // Start break form (today only, hidden if already on break)
  if (d === T && !myActive) {
    const othersAway = activeBr.map(b => b.byName || 'Someone');
    const stSelect = el('select', {
      id: 'br-station',
      onchange: e => { state.breakStation = e.target.value; }
    }, BREAK_STATIONS.map(s => el('option', { value: s, selected: state.breakStation === s, text: s })));
    const noteInp = el('input', {
      type: 'text', id: 'br-note', maxlength: 60, value: state.breakNote,
      placeholder: 'e.g. Eating, solat (optional)', autocomplete: 'off',
      oninput: e => { state.breakNote = e.target.value; }
    });
    kids.push(el('div', { class: 'card' },
      el('h2', { text: 'Start your break' }),
      othersAway.length ? el('p', { class: 'br-warn', text: othersAway.join(', ') + ' currently on break. Please take turns unless your supervisor approves.' }) : null,
      el('div', { class: 'grid2' },
        el('label', { class: 'f', for: 'br-station' }, 'Station to cover', stSelect),
        el('label', { class: 'f', for: 'br-note' }, 'Note (optional)', noteInp)
      ),
      el('p', { class: 'sub', text: 'Uses live rear camera only (no gallery) and stamps the current date and time onto your proof photo.' }),
      el('div', { class: 'formbtns' },
        el('button', {
          type: 'button', class: 'btn full', disabled: breakBusy, text: 'Take live photo & start break',
          onclick: () => {
            if (othersAway.length && !window.confirm(othersAway.join(', ') + ' is already on break. Start your break anyway?')) return;
            openCam({ kind: 'start', title: 'Start break \u2014 ' + (state.name || 'Staff'), byName: state.name, station: state.breakStation, note: state.breakNote.trim() });
          }
        })
      )
    ));
  }

  // Completed break log for selected day
  const doneRows = state.breaks
    .filter(b => b.date === d && b.endAt)
    .sort((a, b) => String(a.startAt || '').localeCompare(String(b.startAt || '')));
  kids.push(el('h2', { class: 'slot', text: (d === T ? 'Completed today' : 'Break log') + ' (' + doneRows.length + ')' }));
  if (!doneRows.length) {
    kids.push(el('p', { class: 'sub', text: state.fresh.breaks ? 'No completed breaks recorded for ' + fmtDay(d) + '.' : '' }));
  } else {
    kids.push(el('ul', { class: 'brlist' }, doneRows.map(b => {
      const tm = breakTiming(b, nowMs);
      const proofLinks = [];
      if (b.hasStartPhoto) proofLinks.push(el('button', { type: 'button', class: 'sup-proof', text: 'Start photo', onclick: () => openBreakPhoto(b, 'start') }));
      else proofLinks.push(el('span', { class: 'proof-pill is-miss', text: 'No start photo' }));
      if (b.hasEndPhoto) proofLinks.push(el('button', { type: 'button', class: 'sup-proof', text: 'Return photo', onclick: () => openBreakPhoto(b, 'end') }));
      else proofLinks.push(el('span', { class: 'proof-pill is-miss', text: 'No return photo' }));
      if (state.isAdmin) proofLinks.push(armed('Remove', 'Tap again', () => deleteBreak(b)));

      return el('li', { class: 'br-log-row' },
        el('div', { class: 'br-log-top' },
          el('div', { class: 'br-name-line' },
            el('strong', { text: b.byName || 'Staff' }),
            b.station ? el('span', { class: 'tag', text: b.station }) : null,
            b.outsideWindow ? el('span', { class: 'proof-pill is-miss', text: 'Outside 4\u20137 pm' }) : null
          ),
          el('span', { class: 'br-dur' + (tm.endedLate ? ' is-over' : ''), text: fmtDur(tm.elapsed) + (tm.endedLate ? ' (+' + (tm.elapsed - BREAK_MINS) + 'm)' : '') })
        ),
        el('p', { class: 'br-log-times', text: fmtAt(b.startAt) + ' \u2192 ' + fmtAt(b.endAt) + (b.note ? ' \u00b7 ' + b.note : '') }),
        el('div', { class: 'br-actions' }, proofLinks)
      );
    })));
  }

  wrap.replaceChildren(...kids);
}
function deleteBreak(b) {
  const batch = db.batch();
  batch.delete(db.collection('breaks').doc(b.id));
  batch.delete(db.collection('breakProofs').doc(b.id + '_start'));
  batch.delete(db.collection('breakProofs').doc(b.id + '_end'));
  batch.commit()
    .then(() => {
      proofCache.delete('bp_' + b.id + '_start');
      proofCache.delete('bp_' + b.id + '_end');
      toast('Break record removed');
    })
    .catch(() => toast('Could not remove break record. Try again.'));
}

/* ---------- bookings ---------- */
function openNewBooking(date) {
  state.bookDate = date;
  state.editingId = null;
  clearForm();
  state.bkFormOpen = true;
  setTab('book');
  renderAll();
  setTimeout(() => { const inp = $('#bk-time'); if (inp) inp.focus(); }, 0);
}
function bookingRow(b) {
  const status = b.status || 'booked';
  const sel = el('select', {
    'aria-label': 'Status for ' + fmtTime(b.time),
    onchange: e => {
      const v = e.target.value; e.target.blur();
      db.collection('bookings').doc(b.id).update({ status: v }).catch(() => { toast('Could not change the status. Try again.'); renderAll(); });
    }
  }, STATUS.map(s => el('option', { value: s[0], selected: status === s[0], text: s[1] })));
  return el('li', { class: 'booking st-' + status },
    el('div', { class: 'time', text: fmtTime(b.time) }),
    el('div', { class: 'main' },
      el('div', { class: 'line1' }, el('strong', { text: b.pax + ' pax' }),
        b.table ? el('span', { class: 'tag', text: 'Table ' + b.table }) : el('span', { class: 'sub', text: 'No table yet' })),
      b.note ? el('div', { class: 'note', text: b.note }) : null,
      b.byName ? el('div', { class: 'sub', text: 'Added by ' + b.byName }) : null),
    el('div', { class: 'actions' }, sel,
      el('button', { type: 'button', class: 'link', text: 'Edit', onclick: () => startEdit(b) }),
      armed('Remove', 'Tap again to remove', () => {
        db.collection('bookings').doc(b.id).delete().catch(() => toast('Could not remove that booking. Try again.'));
        if (state.editingId === b.id) cancelEdit();
      })));
}
function renderBookings() {
  const d = state.bookDate, dateInput = $('#bk-date');
  dateInput.min = shift(state.today, -7);
  if (dateInput.value !== d && document.activeElement !== dateInput) dateInput.value = d;
  $('#bk-form').hidden = !state.bkFormOpen;
  $('#bk-toggle').hidden = state.bkFormOpen;
  $('#bk-form-title').textContent = state.editingId ? 'Edit booking' : 'Add booking for ' + fmtDay(d);
  $('#bk-submit').textContent = state.editingId ? 'Save changes' : 'Add booking';
  $('#bk-cancel').textContent = state.editingId ? 'Cancel edit' : 'Cancel';

  const list = $('#bk-list');
  const rows = sortBookings(activeBookings(d));
  if (state.editingId && !rows.some(r => r.id === state.editingId)) { state.editingId = null; state.bkFormOpen = false; clearForm(); }
  const live = rows.filter(countsAsBooked);
  const pax = live.reduce((n, b) => n + (Number(b.pax) || 0), 0);
  $('#bk-summary').textContent = !state.fresh.bookings && !rows.length ? 'Loading bookings\u2026'
    : rows.length ? live.length + (live.length === 1 ? ' booking' : ' bookings') + ' \u00b7 ' + pax + ' pax' : 'No bookings';
  const a = document.activeElement;
  if (a && a.tagName === 'SELECT' && list.contains(a)) return;
  if (!rows.length) list.replaceChildren(el('li', { class: 'empty', text: state.fresh.bookings ? 'No bookings for ' + fmtDay(d) + ' yet. Tap + Add booking to add one.' : '' }));
  else list.replaceChildren(...rows.map(bookingRow));
  updateHint();
}
function updateHint() {
  const time = $('#bk-time').value, table = $('#bk-table').value.trim().toLowerCase(), hint = $('#bk-hint');
  if (!time || !table) { hint.textContent = ''; return; }
  const clash = activeBookings(state.bookDate).find(b => b.id !== state.editingId && countsAsBooked(b) && b.status !== 'done' &&
    String(b.table || '').trim().toLowerCase() === table && b.time && Math.abs(mins(b.time) - mins(time)) < 90);
  hint.textContent = clash ? 'Table ' + clash.table + ' is already booked at ' + fmtTime(clash.time) + '. You can still add this one.' : '';
}
function clearForm() {
  for (const id of ['bk-time', 'bk-pax', 'bk-table', 'bk-note']) $('#' + id).value = '';
  $('#bk-err').textContent = ''; $('#bk-hint').textContent = '';
}
function setBookDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
  if (v < shift(state.today, -7)) v = shift(state.today, -7);
  state.editingId = null; state.bkFormOpen = false; clearForm();
  state.bookDate = v;
  renderAll();
}
function startEdit(b) {
  state.editingId = b.id; state.bkFormOpen = true;
  $('#bk-time').value = b.time || ''; $('#bk-pax').value = b.pax || '';
  $('#bk-table').value = b.table || ''; $('#bk-note').value = b.note || '';
  $('#bk-err').textContent = '';
  renderAll();
  setTimeout(() => $('#bk-form').scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
}
function cancelEdit() { state.editingId = null; state.bkFormOpen = false; clearForm(); renderAll(); }

/* ---------- 86 / low stock ---------- */
function clearStockForm() {
  $('#st-name').value = '';
  $('#st-station').value = STATIONS[0].id;
  $('#st-status').value = 'out';
  $('#st-note').value = '';
  $('#st-err').textContent = '';
}
function openNewStock() {
  state.editingStockId = null;
  clearStockForm();
  state.stFormOpen = true;
  setTab('stock');
  renderAll();
  setTimeout(() => { const inp = $('#st-name'); if (inp) inp.focus(); }, 0);
}
function startStockEdit(item) {
  state.editingStockId = item.id;
  state.stFormOpen = true;
  $('#st-name').value = item.name || '';
  $('#st-station').value = stationObj(item.station).id;
  $('#st-status').value = item.status === 'low' ? 'low' : 'out';
  $('#st-note').value = item.note || '';
  $('#st-err').textContent = '';
  renderAll();
  setTimeout(() => $('#st-form').scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
}
function cancelStockEdit() {
  state.editingStockId = null;
  state.stFormOpen = false;
  clearStockForm();
  renderAll();
}
function stockRow(item) {
  const isOut = item.status === 'out';
  const st = stationObj(item.station);
  const nextStatus = isOut ? 'low' : 'out';
  const flipBtn = el('button', {
    type: 'button', class: 'srow-flip', text: isOut ? 'Mark Low' : 'Mark 86',
    onclick: () => {
      db.collection('stock86').doc(item.id).update({ status: nextStatus, byName: state.name, at: new Date().toISOString() })
        .then(() => toast(item.name + (nextStatus === 'out' ? ' marked 86' : ' marked Low')))
        .catch(() => toast('Could not update that item. Try again.'));
    }
  });
  const restockBtn = armed('Restocked', 'Tap again to clear', () => {
    db.collection('stock86').doc(item.id).delete()
      .then(() => toast(item.name + ' is back in stock'))
      .catch(() => toast('Could not clear that item. Try again.'));
    if (state.editingStockId === item.id) cancelStockEdit();
  }, 'link restock');

  return el('li', { class: 'srow ' + (isOut ? 'is-out' : 'is-low') },
    el('div', { class: 'srow-top' },
      el('div', { class: 'srow-main' },
        el('div', { class: 'srow-line1' },
          el('span', { class: 'srow-badge', text: isOut ? '86 / Out' : 'Low' }),
          el('span', { class: 'srow-name', text: item.name }),
          el('span', { class: 'srow-station st-' + st.id },
            el('span', { class: 'srow-dot', 'aria-hidden': 'true' }),
            st.label
          )
        ),
        item.note ? el('span', { class: 'srow-note', text: item.note }) : null,
        el('span', { class: 'sub', text: (item.byName ? 'By ' + item.byName : 'Flagged') + (item.at ? ' \u00b7 ' + fmtWhen(item.at) : '') })
      )
    ),
    el('div', { class: 'srow-actions' },
      flipBtn,
      el('button', { type: 'button', class: 'link', text: 'Edit', onclick: () => startStockEdit(item) }),
      restockBtn
    )
  );
}
function renderStock() {
  if (state.editingStockId && !state.stock86.some(x => x.id === state.editingStockId)) {
    state.editingStockId = null;
    state.stFormOpen = false;
    clearStockForm();
  }
  $('#st-form').hidden = !state.stFormOpen;
  $('#st-toggle').hidden = state.stFormOpen;
  $('#st-form-title').textContent = state.editingStockId ? 'Edit item' : 'Add 86 / low item';
  $('#st-submit').textContent = state.editingStockId ? 'Save changes' : 'Add item';
  $('#st-cancel').textContent = state.editingStockId ? 'Cancel edit' : 'Cancel';

  const all = sortedStock(state.stock86);
  const outAll = all.filter(x => x.status === 'out').length;
  const lowAll = all.length - outAll;
  $('#st-summary').textContent = !state.fresh.stock86 && !all.length
    ? 'Loading stock list\u2026'
    : !all.length
      ? 'All items in stock'
      : [outAll ? outAll + ' out (86)' : '', lowAll ? lowAll + ' low' : ''].filter(Boolean).join(' \u00b7 ');

  const filterDefs = [{ id: 'all', label: 'All', count: all.length }].concat(
    STATIONS.map(s => ({ id: s.id, label: s.label, count: all.filter(x => x.station === s.id).length }))
  );
  $('#st-filters').replaceChildren(...filterDefs.map(f =>
    el('button', {
      type: 'button', class: 'st-pill' + (f.id !== 'all' ? ' st-' + f.id : ''),
      'aria-pressed': String(state.stockFilter === f.id),
      onclick: () => { state.stockFilter = f.id; renderStock(); }
    },
      f.id !== 'all' ? el('span', { class: 'srow-dot', 'aria-hidden': 'true' }) : null,
      f.label + ' (' + f.count + ')'
    )
  ));

  const visible = state.stockFilter === 'all' ? all : all.filter(x => x.station === state.stockFilter);
  const listWrap = $('#st-list');
  if (!visible.length) {
    const emptyText = !state.fresh.stock86
      ? ''
      : state.stockFilter === 'all'
        ? 'No 86 or low stock items right now. Tap + Add item whenever something runs low or sells out.'
        : 'No ' + stationObj(state.stockFilter).label + ' items flagged right now.';
    listWrap.replaceChildren(el('div', { class: 'empty' }, el('p', { text: emptyText })));
    return;
  }

  const outRows = visible.filter(x => x.status === 'out');
  const lowRows = visible.filter(x => x.status !== 'out');
  const kids = [];
  if (outRows.length) {
    kids.push(el('h2', { class: 'slot is-out', text: '86 / Out (' + outRows.length + ')' }), el('ul', { class: 'slist' }, outRows.map(stockRow)));
  }
  if (lowRows.length) {
    kids.push(el('h2', { class: 'slot is-low', text: 'Low stock (' + lowRows.length + ')' }), el('ul', { class: 'slist' }, lowRows.map(stockRow)));
  }
  listWrap.replaceChildren(...kids);
}

/* ---------- supervisor ---------- */
function renderSup() {
  if (!state.isAdmin) return;
  const d = state.supDate, T = state.today, minD = shift(T, -6), kids = [];
  kids.push(el('div', { class: 'datenav' },
    el('button', { type: 'button', class: 'btn ghost sq', 'aria-label': 'Previous day', disabled: d <= minD, onclick: () => { state.supDate = shift(d, -1); renderAll(); } }, '\u2039'),
    el('div', { class: 'dlabel' }, el('strong', { text: fmtDay(d) }), el('span', { class: 'sub', text: d === T ? 'Today' : 'Past day' })),
    el('button', { type: 'button', class: 'btn ghost sq', 'aria-label': 'Next day', disabled: d >= T, onclick: () => { state.supDate = shift(d, 1); renderAll(); } }, '\u203a')));

  for (const r of ROLES) {
    const ts = tasksFor(r.id), p = progress(r.id, d);
    const open = ts.filter(t => !isDone(d, t)), fin = ts.filter(t => isDone(d, t));
    const parts = [
      el('div', { class: 'head' }, el('span', { class: 'dot', 'aria-hidden': 'true' }), el('strong', { text: r.label }),
        el('span', { class: 'cnt', text: p.total ? p.done + '/' + p.total : 'No tasks' })),
      p.total ? el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.round((p.done / p.total) * 100) + '%' })) : null
    ];
    if (!p.total) parts.push(el('p', { class: 'sub', text: 'No tasks set for this role.' }));
    else if (!open.length) parts.push(el('p', { class: 'ok', text: 'All tasks done' }));
    else parts.push(el('div', {}, el('p', { class: 'sub', text: 'Still to do' }),
      el('ul', { class: 'plain' }, open.map(t => el('li', {}, t.title, ' ', el('span', { class: 'meta', text: '\u00b7 ' + t.slot }))))));
    if (fin.length) {
      parts.push(el('details', { open: state.open.has(r.id), ontoggle: e => { e.target.open ? state.open.add(r.id) : state.open.delete(r.id); } },
        el('summary', { text: 'Completed (' + fin.length + ')' }),
        el('ul', { class: 'plain' }, fin.map(t => {
          const x = state.doneMap.get(d + '_' + t.id) || {};
          return el('li', {},
            t.title, ' ',
            el('span', { class: 'meta', text: '\u00b7 ' + (x.byName || 'Someone') + (x.at ? ' \u00b7 ' + fmtAt(x.at) : '') }),
            x.hasPhoto
              ? el('button', { type: 'button', class: 'sup-proof', text: 'View photo', onclick: () => openPhoto(d, t) })
              : el('span', { class: 'sup-noproof', text: 'No proof' })
          );
        }))));
    }
    kids.push(el('section', { class: 'rolecard r-' + r.id }, parts));
  }

  const bs = activeBookings(d).filter(countsAsBooked);
  const bpax = bs.reduce((n, b) => n + (Number(b.pax) || 0), 0);
  kids.push(el('div', { class: 'card' },
    el('p', { class: 'summary', text: bs.length ? 'Bookings that day: ' + bs.length + ' \u00b7 ' + bpax + ' pax' : 'No bookings that day' }),
    el('div', { class: 'formbtns' }, el('button', { type: 'button', class: 'btn ghost', text: 'Open bookings', onclick: () => { setBookDate(d); setTab('book'); } }))));

  const brDay = state.breaks.filter(b => b.date === d);
  const brLate = brDay.filter(b => breakTiming(b, Date.now()).endedLate || (!b.endAt && breakTiming(b, Date.now()).isOver)).length;
  kids.push(el('div', { class: 'card' },
    el('p', { class: 'summary', text: brDay.length ? 'Breaks that day: ' + brDay.length + (brLate ? ' \u00b7 ' + brLate + ' over 1h' : '') : 'No breaks recorded that day' }),
    el('div', { class: 'formbtns' }, el('button', { type: 'button', class: 'btn ghost', text: 'Open break log', onclick: () => { state.breakDate = d; setTab('breaks'); renderBreaks(); } }))));

  $('#sup-overview').replaceChildren(...kids);

  const lk = [];
  if (!state.tasks.length && state.fresh.tasks) lk.push(el('button', { type: 'button', class: 'btn', text: 'Add starter tasks for all roles', onclick: seedStarters }));
  for (const r of ROLES) {
    const ts = tasksFor(r.id);
    lk.push(el('h3', { class: 'slot r-' + r.id, text: r.label }));
    if (!ts.length) { lk.push(el('p', { class: 'sub', text: 'No tasks yet.' })); continue; }
    lk.push(el('div', {}, ts.map(t => el('div', { class: 'trow' },
      el('span', { class: 't', text: t.title }), el('span', { class: 'tag', text: t.slot }),
      armed('Remove', 'Tap again', () => { db.collection('tasks').doc(t.id).delete().catch(() => toast('Could not remove that task. Try again.')); })))));
  }
  $('#sup-tasklist').replaceChildren(...lk);
}

/* ---------- menu, forms & events ---------- */
$('#menu-btn').addEventListener('click', () => setDrawer(!state.navOpen));
$('#nav-close').addEventListener('click', () => setDrawer(false));
$('#nav-backdrop').addEventListener('click', () => setDrawer(false));
$('#quick-dash').addEventListener('click', () => setTab('dash'));
for (const t of ['dash', 'tasks', 'book', 'stock', 'breaks', 'sup']) {
  $('#nav-' + t).addEventListener('click', () => setTab(t));
}

$('#bk-form').addEventListener('submit', e => {
  e.preventDefault();
  const err = $('#bk-err'); err.textContent = '';
  const time = $('#bk-time').value, pax = parseInt($('#bk-pax').value, 10);
  const table = $('#bk-table').value.trim(), note = $('#bk-note').value.trim();
  if (!time) { err.textContent = 'Enter the booking time.'; return; }
  if (!(pax >= 1 && pax <= 99)) { err.textContent = 'Enter how many people (1 to 99).'; return; }
  const col = db.collection('bookings');
  const p = state.editingId
    ? col.doc(state.editingId).update({ time, pax, table, note })
    : col.add({ date: state.bookDate, time, pax, table, note, status: 'booked', byName: state.name, at: new Date().toISOString() });
  toast(state.editingId ? 'Booking updated' : 'Booking added');
  p.catch(() => toast('Could not save the booking. Check your connection and try again.'));
  state.editingId = null; state.bkFormOpen = false; clearForm(); renderAll();
});
for (const id of ['bk-time', 'bk-table']) $('#' + id).addEventListener('input', updateHint);
$('#bk-cancel').addEventListener('click', cancelEdit);
$('#bk-toggle').addEventListener('click', () => {
  state.editingId = null; clearForm(); state.bkFormOpen = true; renderAll();
  setTimeout(() => { const inp = $('#bk-time'); if (inp) inp.focus(); }, 0);
});
$('#bk-prev').addEventListener('click', () => setBookDate(shift(state.bookDate, -1)));
$('#bk-next').addEventListener('click', () => setBookDate(shift(state.bookDate, 1)));
$('#bk-today').addEventListener('click', () => setBookDate(state.today));
$('#bk-date').addEventListener('change', e => { if (e.target.value) setBookDate(e.target.value); });
$('#bk-list').addEventListener('focusout', () => renderAll());

$('#st-station').replaceChildren(...STATIONS.map(s => el('option', { value: s.id, text: s.label })));
$('#st-status').replaceChildren(...STOCK_STATUS.map(s => el('option', { value: s.id, text: s.label })));
$('#st-toggle').addEventListener('click', () => {
  state.editingStockId = null; clearStockForm(); state.stFormOpen = true; renderAll();
  setTimeout(() => { const inp = $('#st-name'); if (inp) inp.focus(); }, 0);
});
$('#st-cancel').addEventListener('click', cancelStockEdit);
$('#st-form').addEventListener('submit', e => {
  e.preventDefault();
  const err = $('#st-err'); err.textContent = '';
  const name = $('#st-name').value.trim();
  const station = $('#st-station').value;
  const status = $('#st-status').value;
  const note = $('#st-note').value.trim();
  if (!name) { err.textContent = 'Enter the item name.'; return; }
  const payload = { name, station, status, note, byName: state.name, at: new Date().toISOString() };
  const col = db.collection('stock86');
  const p = state.editingStockId ? col.doc(state.editingStockId).update(payload) : col.add(payload);
  toast(state.editingStockId ? 'Item updated' : name + (status === 'out' ? ' marked 86' : ' marked Low'));
  p.catch(() => toast('Could not save that item. Check Firestore rules and your connection.'));
  state.editingStockId = null; state.stFormOpen = false; clearStockForm(); renderAll();
});

$('#tk-role').replaceChildren(...ROLES.map(r => el('option', { value: r.id, text: r.label })));
$('#tk-slot').replaceChildren(...SLOTS.map(s => el('option', { value: s, text: s })));
$('#tk-form').addEventListener('submit', e => {
  e.preventDefault();
  const err = $('#tk-err'); err.textContent = '';
  const title = $('#tk-title').value.trim();
  if (!title) { err.textContent = 'Write the task first.'; return; }
  db.collection('tasks').add({ role: $('#tk-role').value, slot: $('#tk-slot').value, title, order: Date.now() })
    .catch(() => { err.textContent = 'Could not add the task. Only the supervisor login can change the task list.'; });
  $('#tk-title').value = '';
  toast('Task added');
});
$('#clear-old').addEventListener('click', async () => {
  const msg = $('#clear-msg'), btn = $('#clear-old'), cutoff = shift(state.today, -30);
  btn.disabled = true; msg.textContent = 'Clearing\u2026';
  let n = 0;
  try {
    for (const c of ['done', 'proofs', 'breaks', 'breakProofs', 'bookings']) {
      const snap = await db.collection(c).where('date', '<', cutoff).limit(400).get();
      const batch = db.batch();
      snap.docs.forEach(d => { batch.delete(d.ref); n++; });
      if (snap.size) await batch.commit();
    }
    msg.textContent = n ? 'Cleared ' + n + ' old records.' : 'Nothing older than 30 days to clear.';
  } catch (e) {
    msg.textContent = 'Something went wrong after clearing ' + n + ' records. Run it again to continue.';
  } finally { btn.disabled = false; }
});

$('#proof-file').addEventListener('change', e => {
  const file = e.target.files && e.target.files[0];
  const target = pendingProof;
  pendingProof = null;
  e.target.value = '';
  if (file && target) uploadProof(target.task, file, target.date);
});
$('#pm-close').addEventListener('click', closePhoto);
$('#photo-modal').addEventListener('click', e => { if (e.target === e.currentTarget) closePhoto(); });
$('#pm-replace').addEventListener('click', () => { if (activePhoto && activePhoto.type === 'task') pickProof(activePhoto.task, activePhoto.date); });
$('#pm-remove').addEventListener('click', async () => {
  if (!activePhoto || activePhoto.type !== 'task') return;
  if (!window.confirm('Remove this proof photo? The task will stay ticked as No proof.')) return;
  const { docId } = activePhoto;
  try {
    const batch = db.batch();
    batch.delete(db.collection('proofs').doc(docId));
    batch.update(db.collection('done').doc(docId), { hasPhoto: false });
    await batch.commit();
    proofCache.delete(docId);
    closePhoto();
    toast('Photo removed');
  } catch (e) {
    toast('Could not remove photo. Check your connection and try again.');
  }
});

$('#cam-close').addEventListener('click', closeCam);
$('#cam-modal').addEventListener('click', e => { if (e.target === e.currentTarget) closeCam(); });
$('#cam-snap').addEventListener('click', captureCamFrame);
$('#cam-retake').addEventListener('click', startCamStream);
$('#cam-use').addEventListener('click', confirmCamPhoto);

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (camContext) closeCam();
  else if (activePhoto) closePhoto();
  else if (state.navOpen) setDrawer(false);
});

/* ---------- live data ---------- */
function mark(k, snap) {
  if (!snap.metadata.fromCache) state.fresh[k] = true;
  if (state.fresh.tasks && state.fresh.done && state.fresh.bookings && state.fresh.stock86 && state.fresh.breaks) {
    clearTimeout(slowTimer); clearNotice('slow'); clearNotice('data');
  }
}
function unsubscribe() { unsubs.forEach(f => f()); unsubs = []; clearTimeout(slowTimer); }
function subscribe() {
  unsubscribe();
  state.fresh = { tasks: false, done: false, bookings: false, stock86: false, breaks: false };
  slowTimer = setTimeout(() => {
    if (!(state.fresh.tasks && state.fresh.done && state.fresh.bookings && state.fresh.stock86 && state.fresh.breaks)) {
      setNotice('slow', 'Still waiting for the latest data. What you see may be out of date.');
    }
  }, 10000);
  const err = () => setNotice('data', 'Could not load the shared data. Check your connection, or sign out and in again.');
  unsubs.push(db.collection('tasks').onSnapshot(snap => {
    state.tasks = snap.docs.map(d => Object.assign({ id: d.id }, d.data())); mark('tasks', snap); renderAll();
  }, err));
  unsubs.push(db.collection('done').where('date', '>=', shift(state.today, -6)).onSnapshot(snap => {
    state.doneMap = new Map(snap.docs.map(d => [d.id, d.data()])); mark('done', snap); renderAll();
  }, err));
  unsubs.push(db.collection('bookings').where('date', '>=', shift(state.today, -7)).onSnapshot(snap => {
    state.bookings = snap.docs.map(d => Object.assign({ id: d.id }, d.data())); mark('bookings', snap); renderAll();
  }, err));
  unsubs.push(db.collection('stock86').onSnapshot(snap => {
    state.stock86 = snap.docs.map(d => Object.assign({ id: d.id }, d.data())); mark('stock86', snap); renderAll();
  }, err));
  unsubs.push(db.collection('breaks').where('date', '>=', shift(state.today, -6)).onSnapshot(snap => {
    state.breaks = snap.docs.map(d => Object.assign({ id: d.id }, d.data())); mark('breaks', snap); renderAll();
  }, err));
}
function checkDay() {
  if (!state.user) return;
  const n = ymd(new Date());
  if (n === state.today) return;
  const old = state.today;
  if (state.supDate === old) state.supDate = n;
  if (state.bookDate === old) state.bookDate = n;
  if (state.breakDate === old) state.breakDate = n;
  state.today = n;
  subscribe(); renderAll();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDay(); });
window.addEventListener('focus', checkDay);
setInterval(() => {
  if (!state.user || document.hidden) return;
  checkDay();
  renderNav();
  renderDash();
  if (state.tab === 'breaks') renderBreaks();
}, 30000);

/* ---------- sign in ---------- */
function showLogin(needNameOnly) {
  setDrawer(false);
  $('#app').hidden = true; $('#login').hidden = false;
  $('#lg-name').value = state.name || store.get('cafe-name') || '';
  $('#lg-pw-row').hidden = !!needNameOnly;
  $('#lg-sup-row').hidden = !!needNameOnly;
  $('#lg-btn').textContent = needNameOnly ? 'Continue' : 'Sign in';
  $('#login-form').dataset.mode = needNameOnly ? 'name' : 'full';
  $('#lg-err').textContent = '';
}
function showApp() {
  $('#login').hidden = true; $('#app').hidden = false;
  state.today = ymd(new Date());
  state.tab = 'dash';
  renderAll(); subscribe();
}
function loginError(code) {
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-login-credentials'].includes(code)) return 'That password is not right. Check it and try again.';
  if (code === 'auth/network-request-failed') return 'No connection. Check your internet and try again.';
  if (code === 'auth/too-many-requests') return 'Too many tries. Wait a few minutes and try again.';
  if (code === 'auth/operation-not-allowed') return 'Email and password sign-in is switched off in Firebase. See README step 2.';
  return 'Could not sign in. Try again.';
}
$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#lg-err'); err.textContent = '';
  const name = $('#lg-name').value.trim();
  if (!name) { err.textContent = 'Enter your name so the team knows who ticked what.'; return; }
  if (e.target.dataset.mode === 'name') {
    state.name = name; store.set('cafe-name', name); showApp(); return;
  }
  const pw = $('#lg-pw').value;
  if (!pw) { err.textContent = 'Enter the team password.'; return; }
  const email = $('#lg-sup').checked ? CFG.supervisorEmail : CFG.staffEmail;
  const btn = $('#lg-btn'); btn.disabled = true;
  try {
    state.name = name; store.set('cafe-name', name);
    await auth.signInWithEmailAndPassword(email, pw);
    $('#lg-pw').value = '';
  } catch (ex) {
    err.textContent = loginError(ex && ex.code);
  } finally { btn.disabled = false; }
});
$('#signout').addEventListener('click', () => { setDrawer(false); auth.signOut(); });

/* ---------- install ---------- */
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); installEvt = e;
  if (!standalone) { $('#install-login').hidden = false; $('#install-app').hidden = false; }
});
for (const id of ['install-login', 'install-app']) $('#' + id).addEventListener('click', async () => {
  if (!installEvt) return;
  installEvt.prompt(); await installEvt.userChoice.catch(() => {});
  installEvt = null; $('#install-login').hidden = true; $('#install-app').hidden = true;
});
if (isIOS && !standalone) $('#ios-tip').hidden = false;
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

/* ---------- start ---------- */
function init() {
  const fb = CFG.firebase || {};
  if (!window.firebase || !fb.apiKey || /^PASTE/.test(fb.apiKey)) {
    showLogin(false);
    $('#setup-msg').hidden = false;
    $('#login-form').hidden = true;
    return;
  }
  firebase.initializeApp(fb);
  auth = firebase.auth();
  db = firebase.firestore();
  db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
  auth.onAuthStateChanged(user => {
    state.user = user;
    if (!user) {
      unsubscribe(); state.isAdmin = false; state.tasks = []; state.bookings = []; state.doneMap = new Map(); state.stock86 = []; state.breaks = [];
      proofCache.clear(); closePhoto(); closeCam();
      showLogin(false);
      return;
    }
    state.isAdmin = (user.email || '').toLowerCase() === String(CFG.supervisorEmail || '').toLowerCase();
    state.name = store.get('cafe-name') || '';
    if (!state.name) { showLogin(true); return; }
    showApp();
  });
}
init();
})();
