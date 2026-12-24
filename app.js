(function () {
'use strict';
const $ = s => document.querySelector(s);
const el = (tag, props, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'value') n.value = v == null ? '' : String(v);
    else if (k === 'checked' || k === 'disabled' || k === 'selected') n[k] = !!v;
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
const STAFF_DOMAIN = String(CFG.staffEmailDomain || 'bayangcrew.app').trim().toLowerCase();
const PAGE_TITLES = { dash: 'Dashboard', tasks: 'Tasks', book: 'Bookings', stock: '86 list', breaks: 'Break time', sup: 'Supervisor' };
const ROLES = [{ id: 'floor', label: 'Floor' }, { id: 'cashier', label: 'Cashier' }, { id: 'bar', label: 'Bar' }];
const SLOTS = ['Opening', 'Before clock out', 'Mid-day', 'Closing'];
const SHIFTS = [
  { id: 'off', label: 'Off', short: 'Off', hours: '' },
  { id: 'opening', label: 'Opening (7am\u20133pm)', short: 'Opening', hours: '7:00 am \u2013 3:00 pm' },
  { id: 'closing', label: 'Closing (3pm\u201312am)', short: 'Closing', hours: '3:00 pm \u2013 12:00 am' },
  { id: 'full', label: 'Full day (7am\u201312am)', short: 'Full day', hours: '7:00 am \u2013 12:00 am' }
];
const SPLIT_MINS = 15 * 60; // 3:00 pm role handover for full-day staff
const STATUS = [['booked', 'Booked'], ['seated', 'Seated'], ['done', 'Done'], ['noshow', 'No-show'], ['cancelled', 'Cancelled']];
const STATIONS = [{ id: 'bar', label: 'Bar' }, { id: 'pastry', label: 'Pastry' }, { id: 'kitchen', label: 'Kitchen' }];
const BREAK_STATIONS = ['Floor', 'Cashier', 'Bar'];
const BREAK_MINS = 60;
const MAX_TASK_PHOTOS = 20;
const STOCK_STATUS = [{ id: 'out', label: '86 / Out', short: '86' }, { id: 'low', label: 'Low stock', short: 'Low' }];
const INBOX_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'task', label: 'Tasks' },
  { id: 'break', label: 'Breaks' },
  { id: 'stock', label: '86' },
  { id: 'booking', label: 'Bookings' },
  { id: 'roster', label: 'Shifts' },
  { id: 'note', label: 'Notes' }
];

// Exact 30-task Bayang opening checklist: [role, slot, title, photosRequired]
const STARTERS = [
  // Bar (7 tasks)
  ['bar', 'Opening', 'Set up & calibrate equipment, snap checklist', 1],
  ['bar', 'Opening', 'Log temp for all 3 chillers', 3],
  ['bar', 'Before clock out', 'Clean bar & restock cups, lids, napkins, straws', 1],
  ['bar', 'Before clock out', 'Throw out rubbish', 1],
  ['bar', 'Before clock out', 'Wash & dry all cups right away', 1],
  ['bar', 'Before clock out', 'Wipe chiller', 3],
  ['bar', 'Before clock out', 'Snap bin after throwing rubbish', 1],
  // Cashier (13 tasks)
  ['cashier', 'Opening', 'Set up POS, printer & counter', 1],
  ['cashier', 'Opening', 'Count cash drawer \u2013 exact RM300', 1],
  ['cashier', 'Opening', 'Check 86 items & update Bar/Kitchen in group', 0],
  ['cashier', 'Opening', 'Check toilets (clean, tissue, soap & cleaner tablet)', 2],
  ['cashier', 'Opening', 'Snap display chiller', 0],
  ['cashier', 'Opening', 'Clean glass doors & mirror wall', 2],
  ['cashier', 'Opening', 'Sweep & mop outside', 2],
  ['cashier', 'Before clock out', 'Snap sales tally for cashier handover', 2],
  ['cashier', 'Before clock out', 'Check & log 86 items', 0],
  ['cashier', 'Before clock out', 'Refill pastries & snap photo', 1],
  ['cashier', 'Before clock out', 'Update cake stock count', 0],
  ['cashier', 'Before clock out', 'Clean downstairs chamber (with Floor)', 2],
  ['cashier', 'Before clock out', 'Update reservation book & send photo to group', 0],
  // Floor (10 tasks)
  ['floor', 'Opening', 'Arrange chairs & tables neatly', 0],
  ['floor', 'Opening', 'Wipe & sanitize all tables', 0],
  ['floor', 'Opening', 'Water/spray plants (on schedule), then mop', 17],
  ['floor', 'Opening', 'Wipe outdoor tables & chairs', 0],
  ['floor', 'Opening', 'Check all cake dates (received & expiry)', 1],
  ['floor', 'Before clock out', 'Clean downstairs chamber (with Cashier)', 2],
  ['floor', 'Before clock out', 'Sweep all areas (incl. toilet front) & wipe indoor/outdoor tables', 0],
  ['floor', 'Before clock out', 'Clean toilet', 2],
  ['floor', 'Before clock out', 'Snap bin after throwing rubbish', 1],
  ['floor', 'Before clock out', 'Wipe cutlery & pastry plates', 1]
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
const fmtAgo = iso => {
  if (!iso) return '';
  const ms = Date.now() - Date.parse(iso);
  if (isNaN(ms)) return '';
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ago';
  return fmtWhen(iso);
};
const fmtDur = m => {
  const v = Math.max(0, Math.round(m || 0));
  if (v < 60) return v + 'm';
  const h = Math.floor(v / 60), r = v % 60;
  return r ? h + 'h ' + r + 'm' : h + 'h';
};
const genPhotoId = () => Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
const roleObj = id => ROLES.find(r => r.id === id) || null;
const roleLabel = id => { const r = roleObj(id); return r ? r.label : ''; };
const shiftObj = id => SHIFTS.find(s => s.id === id) || SHIFTS[0];
const cleanUsername = s => String(s || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
const userToEmail = s => {
  const v = String(s || '').trim().toLowerCase();
  if (v.includes('@')) return v;
  const u = cleanUsername(v);
  return u ? u + '@' + STAFF_DOMAIN : '';
};
const isConfigAdminEmail = email => {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return false;
  if (CFG.supervisorEmail && e === String(CFG.supervisorEmail).trim().toLowerCase()) return true;
  if (Array.isArray(CFG.supervisorEmails) && CFG.supervisorEmails.some(x => e === String(x || '').trim().toLowerCase())) return true;
  return false;
};

/* ---------- splash screen controller ---------- */
const splashStart = Date.now();
let splashDone = false;
let splashFallback = null;
function setSplashStatus(msg) {
  const s = $('#splash-status');
  if (s && msg) s.textContent = msg;
}
function hideSplash() {
  if (splashDone) return;
  splashDone = true;
  clearTimeout(splashFallback);
  const elSp = $('#splash');
  if (!elSp) return;
  const wait = Math.max(0, 620 - (Date.now() - splashStart));
  setTimeout(() => {
    elSp.classList.add('is-hide');
    setTimeout(() => { elSp.hidden = true; }, 360);
  }, wait);
}
splashFallback = setTimeout(hideSplash, 4500);

const state = {
  user: null, uid: '', name: '', username: '', isAdmin: false, profile: null,
  tab: 'dash', supTab: 'overview', role: 'floor', navOpen: false, inboxOpen: false, inboxFilter: 'all',
  showAllRoles: false, manualRolePick: false, lastAutoSlot: '',
  today: ymd(new Date()), supDate: null, rosterDate: null, bookDate: null, breakDate: null,
  tasks: [], doneMap: new Map(), bookings: [], stock86: [], breaks: [], notifications: [],
  users: [], rosters: new Map(),
  fresh: { tasks: false, done: false, bookings: false, stock86: false, breaks: false, users: false, rosters: false, notifications: false },
  editingId: null, bkFormOpen: false,
  editingStockId: null, stFormOpen: false, stockFilter: 'all',
  breakStation: 'Floor', breakNote: ''
};
state.supDate = state.today;
state.rosterDate = state.today;
state.bookDate = state.today;
state.breakDate = state.today;
const savedRole = store.get('cafe-role');
if (ROLES.some(r => r.id === savedRole)) {
  state.role = savedRole;
  state.breakStation = roleLabel(savedRole);
}

let auth = null, db = null, unsubs = [], slowTimer = null, installEvt = null;
const proofCache = new Map();
let activePhoto = null;
let camStream = null, camContext = null, camCaptured = null, camReqId = 0, camBusy = false, uploadingTaskId = null;
let signingInCheck = false;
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

/* ---------- inbox read-state & notification writer ---------- */
const readTsKey = () => 'cafe-inbox-read-' + (state.uid || 'anon');
const readIdsKey = () => 'cafe-inbox-rids-' + (state.uid || 'anon');
function getLastReadAt() {
  const saved = store.get(readTsKey());
  if (saved) return saved;
  return new Date(Date.now() - 24 * 3600000).toISOString();
}
function getReadIds() {
  try { return new Set(JSON.parse(store.get(readIdsKey()) || '[]')); } catch (e) { return new Set(); }
}
function markNotifRead(id) {
  const ids = getReadIds();
  ids.add(id);
  const arr = [...ids].slice(-120);
  store.set(readIdsKey(), JSON.stringify(arr));
}
function markAllNotifsRead() {
  store.set(readTsKey(), new Date().toISOString());
  store.del(readIdsKey());
  renderNav();
  renderInbox();
  toast('Inbox marked as read');
}
function visibleNotifs() {
  return [...state.notifications]
    .filter(n => !n.targetUid || n.targetUid === state.uid || state.isAdmin)
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
}
function isNotifUnread(n, lastReadAt, readIds) {
  if (!n || (n.byUid && n.byUid === state.uid)) return false;
  if (readIds.has(n.id)) return false;
  return String(n.at || '') > lastReadAt;
}
function pushNotif(info) {
  if (!db || !state.uid) return Promise.resolve();
  return db.collection('notifications').add({
    date: info.date || state.today,
    type: info.type || 'note',
    title: String(info.title || '').slice(0, 120),
    message: String(info.message || '').slice(0, 220),
    targetTab: info.targetTab || '',
    targetDate: info.targetDate || '',
    targetRole: info.targetRole || '',
    targetUid: info.targetUid || '',
    byUid: state.uid,
    byName: state.name || 'Staff',
    at: new Date().toISOString()
  }).catch(() => {});
}
function buildLiveAlerts() {
  const alerts = [];
  const nowMs = Date.now();
  const activeBr = openBreaks();
  for (const b of activeBr) {
    const tm = breakTiming(b, nowMs);
    if (tm.isOver) {
      alerts.push({
        id: 'live-br-' + b.id,
        cls: 'is-out',
        tag: 'Overdue',
        title: (b.byName || 'Staff') + ' break overdue',
        msg: 'Over by ' + fmtDur(tm.overMins) + ' \u00b7 back by ' + fmtAt(tm.expIso) + (b.station ? ' \u00b7 ' + b.station : ''),
        tab: 'breaks',
        date: b.date || state.today
      });
    }
  }
  const now = nowMins();
  const todayUpcoming = sortBookings(activeBookings(state.today)).filter(b => (b.status || 'booked') === 'booked' && b.time);
  for (const b of todayUpcoming) {
    const bd = bookingBadge(b, now);
    if (bd.cls === 'is-soon' || bd.cls === 'is-due') {
      alerts.push({
        id: 'live-bk-' + b.id,
        cls: 'is-warn',
        tag: bd.label,
        title: b.pax + ' pax at ' + fmtTime(b.time),
        msg: (b.table ? 'Table ' + b.table : 'No table assigned') + (b.note ? ' \u00b7 ' + b.note : ''),
        tab: 'book',
        date: state.today
      });
    }
  }
  const outItems = sortedStock(state.stock86).filter(x => x.status === 'out');
  for (const item of outItems) {
    alerts.push({
      id: 'live-st-' + item.id,
      cls: 'is-out',
      tag: '86 / Out',
      title: item.name + ' is sold out',
      msg: stationObj(item.station).label + (item.note ? ' \u00b7 ' + item.note : ''),
      tab: 'stock'
    });
  }
  return alerts;
}

/* ---------- photo count & multi-photo helpers ---------- */
function taskReqPhotos(t) {
  const n = Number(t && t.photosRequired != null ? t.photosRequired : 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_TASK_PHOTOS, Math.round(n));
}
function getDonePhotos(d) {
  if (!d) return [];
  if (Array.isArray(d.photos)) return d.photos.filter(Boolean);
  if (d.hasPhoto) {
    return [{
      id: '__legacy__',
      legacy: true,
      thumb: '',
      byUid: d.byUid || '',
      byName: d.byName || '',
      at: d.at || ''
    }];
  }
  return [];
}
function proofDocId(docId, entry) {
  return (!entry || entry.legacy) ? docId : (docId + '_' + entry.id);
}
function isTaskDone(date, t) {
  const d = state.doneMap.get(date + '_' + t.id);
  if (!d) return false;
  const req = taskReqPhotos(t);
  if (req === 0) return d.completed !== false;
  return getDonePhotos(d).length >= req;
}
function isTaskPartial(date, t) {
  const d = state.doneMap.get(date + '_' + t.id);
  if (!d) return false;
  const req = taskReqPhotos(t);
  if (req === 0) return false;
  const cnt = getDonePhotos(d).length;
  return cnt > 0 && cnt < req;
}

/* ---------- roster & ownership helpers ---------- */
function rosterFor(date, uid) {
  return state.rosters.get(date + '_' + uid) || null;
}
function myTodayRoster() {
  return state.uid ? rosterFor(state.today, state.uid) : null;
}
function activeShiftSlot(r) {
  if (!r || r.shift === 'off') return '';
  if (r.shift === 'full') return nowMins() < SPLIT_MINS ? 'am' : 'pm';
  return 'single';
}
function activeShiftRole(r) {
  if (!r || r.shift === 'off') return null;
  if (r.shift === 'full') {
    return nowMins() < SPLIT_MINS ? (r.role1 || 'floor') : (r.role2 || r.role1 || 'floor');
  }
  return r.role1 || 'floor';
}
function myAssignedRoles(r) {
  if (!r || r.shift === 'off') return [];
  if (r.shift === 'full') {
    const out = [];
    if (r.role1) out.push(r.role1);
    if (r.role2 && !out.includes(r.role2)) out.push(r.role2);
    return out;
  }
  return r.role1 ? [r.role1] : [];
}
function canTickRole(roleId) {
  if (state.isAdmin) return true;
  const r = myTodayRoster();
  if (!r) return true;
  if (r.shift === 'off') return false;
  return myAssignedRoles(r).includes(roleId);
}
function canEditDone(d) {
  if (state.isAdmin) return true;
  if (!d) return true;
  return !!(d.byUid && d.byUid === state.uid);
}
function isMyBreak(b) {
  if (!b) return false;
  return !!(b.byUid && b.byUid === state.uid);
}
function myTodayBreak() {
  return state.breaks.find(b => b.date === state.today && b.byUid === state.uid) || null;
}
function canCloseBreak(b) {
  return state.isAdmin || isMyBreak(b);
}
function syncAssignedRole(notifySwitch) {
  const r = myTodayRoster();
  if (!r || r.shift === 'off') return;
  const slot = activeShiftSlot(r);
  const targetRole = activeShiftRole(r);
  if (!targetRole) return;
  if (notifySwitch && r.shift === 'full' && state.lastAutoSlot === 'am' && slot === 'pm') {
    state.manualRolePick = false;
    state.showAllRoles = false;
    state.role = targetRole;
    state.breakStation = roleLabel(targetRole) || state.breakStation;
    state.lastAutoSlot = slot;
    toast('3:00 pm handover \u2014 switched to ' + roleLabel(targetRole));
    return;
  }
  if (!state.manualRolePick && (!state.lastAutoSlot || state.lastAutoSlot !== slot)) {
    state.role = targetRole;
    state.breakStation = roleLabel(targetRole) || state.breakStation;
    state.lastAutoSlot = slot;
  }
}

/* ---------- derived data ---------- */
function tasksFor(role) {
  return state.tasks.filter(t => t.role === role && t.title).sort((a, b) =>
    (SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot)) || ((a.order || 0) - (b.order || 0)) || String(a.title).localeCompare(String(b.title)));
}
function progress(role, date) {
  const ts = tasksFor(role); let n = 0;
  for (const t of ts) if (isTaskDone(date, t)) n++;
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
function bookingBadge(b, now, dayDate) {
  const st = b.status || 'booked';
  if (st === 'seated') return { cls: 'is-seated', label: 'Seated' };
  if (st === 'booked' && b.time && (!dayDate || dayDate === state.today)) {
    const diff = mins(b.time) - now;
    if (diff === 0) return { cls: 'is-soon', label: 'Now' };
    if (diff > 0 && diff <= 60) return { cls: 'is-soon', label: diff < 60 ? 'In ' + diff + 'm' : 'In 1h' };
    if (diff < 0) return { cls: 'is-due', label: 'Due' };
  }
  return { cls: 'is-booked', label: 'Booked' };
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
function sortedUsers() {
  return [...state.users].sort((a, b) => {
    const aa = a.active === false ? 1 : 0, ba = b.active === false ? 1 : 0;
    if (aa !== ba) return aa - ba;
    const ar = a.role === 'supervisor' ? 0 : 1, br = b.role === 'supervisor' ? 0 : 1;
    if (ar !== br) return ar - br;
    return String(a.name || a.username || '').localeCompare(String(b.name || b.username || ''));
  });
}

/* ---------- drawers (left menu & right inbox) & navigation ---------- */
function syncBodyScrollLock() {
  document.body.classList.toggle('nav-open', state.navOpen || state.inboxOpen);
}
function setDrawer(open) {
  state.navOpen = !!open;
  if (state.navOpen && state.inboxOpen) setInbox(false);
  $('#nav-drawer').classList.toggle('is-open', state.navOpen);
  $('#nav-backdrop').classList.toggle('is-open', state.navOpen);
  $('#nav-drawer').setAttribute('aria-hidden', String(!state.navOpen));
  $('#menu-btn').setAttribute('aria-expanded', String(state.navOpen));
  syncBodyScrollLock();
}
function setInbox(open) {
  state.inboxOpen = !!open;
  if (state.inboxOpen && state.navOpen) setDrawer(false);
  $('#inbox-drawer').classList.toggle('is-open', state.inboxOpen);
  $('#inbox-backdrop').classList.toggle('is-open', state.inboxOpen);
  $('#inbox-drawer').setAttribute('aria-hidden', String(!state.inboxOpen));
  $('#inbox-btn').setAttribute('aria-expanded', String(state.inboxOpen));
  syncBodyScrollLock();
  if (state.inboxOpen) renderInbox();
}
function jumpFromInbox(item) {
  setInbox(false);
  if (item.targetTab === 'book') {
    if (item.targetDate) setBookDate(item.targetDate);
    setTab('book');
  } else if (item.targetTab === 'breaks') {
    if (item.targetDate && item.targetDate >= shift(state.today, -6) && item.targetDate <= state.today) {
      state.breakDate = item.targetDate;
    }
    setTab('breaks');
    renderBreaks();
  } else if (item.targetTab === 'stock') {
    state.stockFilter = 'all';
    setTab('stock');
    renderStock();
  } else if (item.targetTab === 'tasks') {
    if (item.targetRole && ROLES.some(r => r.id === item.targetRole)) {
      state.role = item.targetRole;
      state.manualRolePick = true;
      state.showAllRoles = !canTickRole(item.targetRole) || state.isAdmin;
      store.set('cafe-role', item.targetRole);
    }
    setTab('tasks');
    renderTasks();
  } else if (item.targetTab === 'sup' && state.isAdmin) {
    setTab('sup');
  }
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
  $('#drawer-cafe').textContent = CFG.cafeName || 'Bayang Crew';
  $('#drawer-user').textContent = (state.name || 'Team') + (state.username ? ' (@' + state.username + ')' : '') + ' \u00b7 ' + (state.isAdmin ? 'Supervisor' : 'Staff');

  const r = myTodayRoster();
  const bt = $('#badge-tasks');
  if (!state.isAdmin && r && r.shift !== 'off') {
    const assigned = myAssignedRoles(r);
    let d = 0, tot = 0;
    for (const rid of assigned) { const p = progress(rid, state.today); d += p.done; tot += p.total; }
    bt.hidden = !tot;
    bt.textContent = d + '/' + tot;
  } else {
    const tp = totalProgress(state.today);
    bt.hidden = !tp.total;
    bt.textContent = tp.done + '/' + tp.total;
  }

  const todayLive = activeBookings(state.today).filter(countsAsBooked);
  const upcoming = todayLive.filter(b => { const st = b.status || 'booked'; return st === 'booked' || st === 'seated'; });
  const now = nowMins();
  const soonCount = upcoming.filter(b => {
    const bd = bookingBadge(b, now, state.today);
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

  // Right-top inbox badge
  const lastReadAt = getLastReadAt();
  const readIds = getReadIds();
  const unreadCount = visibleNotifs().filter(n => isNotifUnread(n, lastReadAt, readIds)).length;
  const redLive = outCount + overBrCount;
  const ib = $('#inbox-badge');
  if (unreadCount > 0) {
    ib.hidden = false;
    ib.className = 'inbox-badge';
    ib.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
  } else if (redLive > 0) {
    ib.hidden = false;
    ib.className = 'inbox-badge';
    ib.textContent = redLive > 99 ? '99+' : String(redLive);
  } else if (soonCount > 0) {
    ib.hidden = false;
    ib.className = 'inbox-badge is-warn';
    ib.textContent = soonCount > 99 ? '99+' : String(soonCount);
  } else {
    ib.hidden = true;
  }
}

function renderInbox() {
  const body = $('#inbox-body');
  if (!body) return;
  const lastReadAt = getLastReadAt();
  const readIds = getReadIds();
  const liveAlerts = buildLiveAlerts();
  const feed = visibleNotifs();
  const unreadCount = feed.filter(n => isNotifUnread(n, lastReadAt, readIds)).length;

  $('#inbox-post-form').hidden = !state.isAdmin;
  $('#inbox-read-all').hidden = unreadCount === 0;
  const subParts = [];
  if (unreadCount) subParts.push(unreadCount + ' unread');
  if (liveAlerts.length) subParts.push(liveAlerts.length + ' live alert' + (liveAlerts.length === 1 ? '' : 's'));
  $('#inbox-sub').textContent = subParts.length ? subParts.join(' \u00b7 ') : 'All caught up';

  $('#inbox-filters').replaceChildren(...INBOX_FILTERS.map(f => {
    const cnt = f.id === 'all' ? feed.length : feed.filter(n => n.type === f.id).length;
    return el('button', {
      type: 'button', class: 'ib-chip', 'aria-pressed': String(state.inboxFilter === f.id),
      onclick: () => { state.inboxFilter = f.id; renderInbox(); }
    }, f.label + (cnt ? ' (' + cnt + ')' : ''));
  }));

  const sections = [];

  if (state.inboxFilter === 'all' && liveAlerts.length) {
    sections.push(el('div', { class: 'ib-section' },
      el('h3', { class: 'ib-section-title', text: 'Live alerts (' + liveAlerts.length + ')' }),
      el('ul', { class: 'ib-list' }, liveAlerts.map(a =>
        el('li', {},
          el('button', {
            type: 'button', class: 'ib-item ' + a.cls,
            onclick: () => jumpFromInbox({ targetTab: a.tab, targetDate: a.date })
          },
            el('div', { class: 'ib-top' },
              el('span', { class: 'ib-title', text: a.title }),
              el('span', { class: 'ib-tag', text: a.tag })
            ),
            a.msg ? el('span', { class: 'ib-msg', text: a.msg }) : null
          )
        )
      ))
    ));
  }

  const filtered = state.inboxFilter === 'all' ? feed : feed.filter(n => n.type === state.inboxFilter);
  const typeTag = t => {
    if (t === 'task') return { text: 'Task', cls: 'is-good' };
    if (t === 'break') return { text: 'Break', cls: '' };
    if (t === 'stock') return { text: '86', cls: '' };
    if (t === 'booking') return { text: 'Booking', cls: '' };
    if (t === 'roster') return { text: 'Shift', cls: '' };
    if (t === 'note') return { text: 'Note', cls: 'is-note' };
    return { text: 'Update', cls: '' };
  };

  if (!filtered.length) {
    sections.push(el('div', { class: 'ib-empty', text: state.fresh.notifications ? 'No recent updates here yet.' : 'Loading updates\u2026' }));
  } else {
    sections.push(el('div', { class: 'ib-section' },
      el('h3', { class: 'ib-section-title', text: 'Recent activity (' + filtered.length + ')' }),
      el('ul', { class: 'ib-list' }, filtered.map(n => {
        const unread = isNotifUnread(n, lastReadAt, readIds);
        const tg = typeTag(n.type);
        const isNote = n.type === 'note';
        const clickable = !!n.targetTab;
        const cls = 'ib-item' + (unread ? ' is-unread' : '') + (isNote ? ' is-note' : '') + (!clickable ? ' is-static' : '');

        const inner = [
          el('div', { class: 'ib-top' },
            el('span', { class: 'ib-title' },
              unread ? el('span', { class: 'ib-dot', 'aria-hidden': 'true' }) : null,
              n.title || 'Update'
            ),
            el('span', { class: 'ib-tag' + (tg.cls ? ' ' + tg.cls : ''), text: tg.text })
          ),
          n.message ? el('span', { class: 'ib-msg', text: n.message }) : null,
          el('div', { class: 'ib-meta-row' },
            el('span', { class: 'ib-meta', text: (n.byName ? n.byName + ' \u00b7 ' : '') + fmtAgo(n.at) }),
            state.isAdmin && isNote
              ? armed('Remove', 'Tap again', () => {
                  db.collection('notifications').doc(n.id).delete()
                    .then(() => toast('Note removed'))
                    .catch(() => toast('Could not remove note.'));
                })
              : null
          )
        ];

        if (clickable && !(state.isAdmin && isNote)) {
          return el('li', {},
            el('button', {
              type: 'button', class: cls,
              onclick: () => {
                if (unread) { markNotifRead(n.id); renderNav(); }
                jumpFromInbox(n);
              }
            }, inner)
          );
        }
        return el('li', {},
          el('div', {
            class: cls,
            onclick: () => {
              if (unread) { markNotifRead(n.id); renderNav(); renderInbox(); }
            }
          }, inner)
        );
      }))
    ));
  }

  body.replaceChildren(...sections);
}

function setTab(t) {
  if (t === 'sup' && !state.isAdmin) t = 'dash';
  state.tab = t;
  setDrawer(false);
  renderNav();
  window.scrollTo(0, 0);
}
function setSupTab(st) {
  state.supTab = st;
  renderSup();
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
  syncAssignedRole(false);
  renderNav();
  renderDash();
  renderTasks();
  renderBookings();
  renderStock();
  renderBreaks();
  renderSup();
  if (state.inboxOpen) renderInbox();
}

/* ---------- my shift card builder ---------- */
function buildMyShiftCard(r, compact) {
  if (!r) {
    if (state.isAdmin) return null;
    return el('div', { class: 'shift-card is-unassigned' },
      el('div', { class: 'shift-head' },
        el('strong', { text: 'Today\u2019s shift' }),
        el('span', { class: 'shift-pill', text: 'Not assigned' })
      ),
      el('p', { class: 'sub', text: 'Your supervisor hasn\u2019t set your role for today yet. You can view all stations below.' })
    );
  }
  const sh = shiftObj(r.shift);
  if (r.shift === 'off') {
    return el('div', { class: 'shift-card is-off' },
      el('div', { class: 'shift-head' },
        el('strong', { text: 'Today\u2019s shift' }),
        el('span', { class: 'shift-pill is-off', text: 'Day off' })
      ),
      el('div', { class: 'shift-foot' },
        el('span', { class: 'sub', text: 'You are scheduled Off today.' }),
        compact ? el('button', { type: 'button', class: 'dash-link', text: 'View tasks \u203a', onclick: () => setTab('tasks') })
          : el('button', { type: 'button', class: 'dash-link', text: state.showAllRoles ? 'Hide stations' : 'View all stations', onclick: () => { state.showAllRoles = !state.showAllRoles; renderTasks(); } })
      )
    );
  }
  if (r.shift === 'full') {
    const isAm = nowMins() < SPLIT_MINS;
    const mkSlot = (slotKey, timeLbl, roleId, isNow) => el('button', {
      type: 'button', class: 'shift-slot r-' + roleId,
      'aria-pressed': String(!compact && state.role === roleId && (!state.showAllRoles || canTickRole(roleId))),
      onclick: () => {
        state.role = roleId;
        state.manualRolePick = true;
        state.showAllRoles = false;
        state.lastAutoSlot = slotKey;
        store.set('cafe-role', roleId);
        if (compact) setTab('tasks');
        renderTasks();
      }
    },
      el('div', { class: 'shift-slot-top' },
        el('span', { class: 'shift-slot-time', text: timeLbl }),
        el('span', { class: 'shift-pill ' + (isNow ? 'is-now' : 'is-later'), text: isNow ? 'Now' : (slotKey === 'am' ? 'Done?' : 'At 3 pm') })
      ),
      el('div', { class: 'shift-slot-role' },
        el('span', { class: 'dot', 'aria-hidden': 'true' }),
        el('span', { text: roleLabel(roleId) || 'Unset' })
      )
    );
    return el('div', { class: 'shift-card' },
      el('div', { class: 'shift-head' },
        el('strong', { text: 'Full day \u00b7 7:00 am \u2013 12:00 am' }),
        el('span', { class: 'shift-pill is-now', text: '1h break' })
      ),
      el('div', { class: 'shift-split' },
        mkSlot('am', '7 am \u2013 3 pm', r.role1 || 'floor', isAm),
        mkSlot('pm', '3 pm \u2013 12 am', r.role2 || r.role1 || 'floor', !isAm)
      ),
      compact
        ? null
        : el('div', { class: 'shift-foot' },
            el('span', { class: 'sub', text: 'Tap a shift slot above to view its tasks.' }),
            !state.isAdmin ? el('button', { type: 'button', class: 'dash-link muted', text: state.showAllRoles ? 'My shift only' : 'View all stations', onclick: () => { state.showAllRoles = !state.showAllRoles; renderTasks(); } }) : null
          )
    );
  }
  const roleId = r.role1 || 'floor';
  return el('div', { class: 'shift-card' },
    el('div', { class: 'shift-head' },
      el('strong', { text: sh.short + ' \u00b7 ' + sh.hours }),
      el('span', { class: 'shift-pill ' + (r.shift === 'closing' ? 'is-now' : 'is-off'), text: r.shift === 'closing' ? '1h break' : 'No break' })
    ),
    el('div', { class: 'shift-foot' },
      el('span', { class: 'shift-slot-role r-' + roleId },
        el('span', { class: 'dot', style: 'background:var(--rc)', 'aria-hidden': 'true' }),
        el('span', { text: 'Assigned role: ' + (roleLabel(roleId) || 'Unset') })
      ),
      compact
        ? el('button', { type: 'button', class: 'dash-link', text: 'Open tasks \u203a', onclick: () => { state.role = roleId; state.showAllRoles = false; state.manualRolePick = false; setTab('tasks'); renderTasks(); } })
        : (!state.isAdmin ? el('button', { type: 'button', class: 'dash-link muted', text: state.showAllRoles ? 'My shift only' : 'View all stations', onclick: () => { state.showAllRoles = !state.showAllRoles; renderTasks(); } }) : null)
    )
  );
}

/* ---------- dashboard (with weekly bookings) ---------- */
function renderDash() {
  const wrap = $('#dash-body');
  if (!wrap) return;

  const tp = totalProgress(state.today);
  const myR = myTodayRoster();
  const now = nowMins();
  const tmrDate = shift(state.today, 1);

  // Build next 7 days booking groups (today -> day +6)
  const weekGroups = [];
  let weekLiveCount = 0;
  let weekPax = 0;
  let weekUpcomingCount = 0;
  let todayLiveCount = 0;
  let todayDoneCount = 0;
  let soonCount = 0;
  let seatedCount = 0;

  for (let i = 0; i < 7; i++) {
    const dayDate = shift(state.today, i);
    const dayRows = sortBookings(activeBookings(dayDate));
    const live = dayRows.filter(countsAsBooked);
    const upcoming = live.filter(b => {
      const st = b.status || 'booked';
      return st === 'booked' || st === 'seated';
    });
    if (i === 0) {
      todayLiveCount = live.length;
      todayDoneCount = live.filter(b => b.status === 'done').length;
      seatedCount = upcoming.filter(b => (b.status || 'booked') === 'seated').length;
      soonCount = upcoming.filter(b => {
        const bd = bookingBadge(b, now, dayDate);
        return bd && (bd.cls === 'is-soon' || bd.cls === 'is-due');
      }).length;
    }
    weekLiveCount += live.length;
    weekPax += live.reduce((n, b) => n + (Number(b.pax) || 0), 0);
    if (upcoming.length) {
      weekUpcomingCount += upcoming.length;
      const dayPax = upcoming.reduce((n, b) => n + (Number(b.pax) || 0), 0);
      weekGroups.push({ date: dayDate, isToday: i === 0, isTmr: i === 1, rows: upcoming, pax: dayPax });
    }
  }

  const stockSorted = sortedStock(state.stock86);
  const outCount = stockSorted.filter(x => x.status === 'out').length;
  const lowCount = stockSorted.length - outCount;

  const nowMs = Date.now();
  const activeBr = openBreaks();
  const overBrCount = activeBr.filter(b => breakTiming(b, nowMs).isOver).length;

  const shiftCard = buildMyShiftCard(myR, true);

  let taskDoneVal = tp.done, taskTotVal = tp.total, taskPct = tp.pct, taskLbl = 'Tasks';
  if (!state.isAdmin && myR && myR.shift !== 'off') {
    const assigned = myAssignedRoles(myR);
    taskDoneVal = 0; taskTotVal = 0;
    for (const rid of assigned) { const p = progress(rid, state.today); taskDoneVal += p.done; taskTotVal += p.total; }
    taskPct = taskTotVal ? Math.round((taskDoneVal / taskTotVal) * 100) : 0;
    taskLbl = 'My tasks';
  }

  const bkSub = !weekLiveCount
    ? 'None this week'
    : todayLiveCount + ' today \u00b7 ' + weekPax + ' pax';
  const stockSub = !state.fresh.stock86 && !stockSorted.length
    ? 'Loading\u2026'
    : !stockSorted.length
      ? 'All available'
      : [outCount ? outCount + ' out' : '', lowCount ? lowCount + ' low' : ''].filter(Boolean).join(' \u00b7 ');
  const brSub = activeBr.length
    ? (overBrCount
        ? overBrCount + ' overdue'
        : activeBr[0].byName + ' \u00b7 ' + breakTiming(activeBr[0], nowMs).leftMins + 'm left')
    : 'None now';

  const kpis = el('div', { class: 'dash-stats' },
    el('button', { type: 'button', class: 'dash-stat', onclick: () => setTab('tasks') },
      el('span', { class: 'dash-stat-label', text: taskLbl }),
      el('span', { class: 'dash-stat-val', text: taskTotVal ? taskDoneVal + '/' + taskTotVal : '0' }),
      el('div', { class: 'bar' }, el('i', { style: 'width:' + taskPct + '%' })),
      el('span', { class: 'dash-stat-sub', text: taskTotVal ? (taskDoneVal === taskTotVal ? 'All done' : taskPct + '% done') : 'No tasks' })
    ),
    el('button', {
      type: 'button', class: 'dash-stat' + (soonCount ? ' is-warn' : ''),
      onclick: () => { setBookDate(state.today); setTab('book'); }
    },
      el('span', { class: 'dash-stat-label', text: 'Bookings (7d)' }),
      el('span', { class: 'dash-stat-val', text: String(weekLiveCount) }),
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

  // Weekly reservations card
  let bkBody;
  if (!state.fresh.bookings && !weekGroups.length) {
    bkBody = el('p', { class: 'sub', text: 'Loading this week\u2019s bookings\u2026' });
  } else if (weekGroups.length) {
    bkBody = el('div', { class: 'dash-week-list' }, weekGroups.map(g => {
      const label = g.isToday ? 'Today \u00b7 ' + fmtDay(g.date) : g.isTmr ? 'Tomorrow \u00b7 ' + fmtDay(g.date) : fmtDay(g.date);
      return el('div', { class: 'dash-week-group' },
        el('div', { class: 'dash-day-head' + (g.isToday ? ' is-today' : '') },
          el('span', { class: 'dash-day-label', text: label }),
          el('span', { class: 'dash-day-meta', text: g.rows.length + (g.rows.length === 1 ? ' booking' : ' bookings') + ' \u00b7 ' + g.pax + ' pax' })
        ),
        el('div', { class: 'dash-bk-list' }, g.rows.map(b => {
          const bd = bookingBadge(b, now, g.date);
          return el('button', {
            type: 'button', class: 'dash-bk-row ' + bd.cls,
            onclick: () => { setBookDate(g.date); setTab('book'); }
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
        }))
      );
    }));
  } else {
    bkBody = el('div', { class: 'dash-empty' },
      el('span', { text: todayDoneCount ? 'All today\u2019s bookings are done, and none ahead for the next 7 days.' : 'No reservations scheduled for the next 7 days.' }),
      el('button', { type: 'button', class: 'dash-link', text: '+ Add booking', onclick: () => openNewBooking(state.today) })
    );
  }

  const bkFooter = weekGroups.length
    ? el('div', { class: 'dash-foot-links' },
        el('span', {
          class: 'sub',
          text: weekUpcomingCount + ' upcoming in 7 days' + (seatedCount ? ' \u00b7 ' + seatedCount + ' seated now' : '') + (todayDoneCount ? ' \u00b7 ' + todayDoneCount + ' done today' : '')
        }),
        el('button', {
          type: 'button', class: 'dash-link muted', text: 'Tomorrow \u203a',
          onclick: () => { setBookDate(tmrDate); setTab('book'); }
        })
      )
    : null;

  const bkCard = el('section', { class: 'dash-card' },
    el('div', { class: 'dash-head' },
      el('div', { class: 'dash-title-wrap' },
        el('h2', { class: 'dash-title', text: 'Weekly bookings' }),
        soonCount ? el('span', { class: 'dash-alert', text: soonCount + ' soon' }) : null
      ),
      el('div', { class: 'dash-links' },
        weekGroups.length ? el('button', { type: 'button', class: 'dash-link muted', text: '+ Add', onclick: () => openNewBooking(state.today) }) : null,
        el('button', { type: 'button', class: 'dash-link', text: 'View all \u203a', onclick: () => { setBookDate(state.today); setTab('book'); } })
      )
    ),
    bkBody,
    bkFooter
  );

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
      el('span', { text: 'No one on break right now.' }),
      el('button', { type: 'button', class: 'dash-link', text: 'Open breaks \u203a', onclick: () => setTab('breaks') })
    );
  }

  const brCard = el('section', { class: 'dash-card' },
    el('div', { class: 'dash-head' },
      el('div', { class: 'dash-title-wrap' },
        el('h2', { class: 'dash-title', text: 'On break now' }),
        overBrCount ? el('span', { class: 'dash-alert is-out', text: overBrCount + ' overdue' })
          : activeBr.length ? el('span', { class: 'dash-alert is-info', text: activeBr.length + ' away' })
          : null
      ),
      activeBr.length ? el('button', { type: 'button', class: 'dash-link', text: 'Manage \u203a', onclick: () => setTab('breaks') }) : null
    ),
    brBody
  );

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
        onclick: () => {
          state.role = r.id;
          state.manualRolePick = true;
          state.showAllRoles = !canTickRole(r.id) || state.isAdmin;
          store.set('cafe-role', r.id);
          setTab('tasks');
          renderTasks();
        }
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

  wrap.replaceChildren(...[shiftCard, kpis, bkCard, stockCard, brCard, stationsCard].filter(Boolean));
}

/* ---------- tasks & inline photo thumbnails ---------- */
async function loadBayangChecklist(replaceExisting) {
  try {
    const batch = db.batch();
    if (replaceExisting) {
      state.tasks.forEach(t => batch.delete(db.collection('tasks').doc(t.id)));
    }
    STARTERS.forEach((s, i) => {
      batch.set(db.collection('tasks').doc(), {
        role: s[0],
        slot: s[1],
        title: s[2],
        photosRequired: s[3],
        order: i + 1
      });
    });
    await batch.commit();
    toast(replaceExisting ? 'Replaced with Bayang checklist (30 tasks)' : 'Bayang checklist loaded (30 tasks)');
  } catch (e) {
    toast('Could not load checklist. Check Firestore rules and connection.');
  }
}

function buildThumbStrip(docDate, t, photos, allowAdd, cls) {
  const req = taskReqPhotos(t);
  const showIdx = photos.length > 1 || req > 1;
  const kids = photos.map((entry, idx) => {
    if (entry.thumb) {
      return el('button', {
        type: 'button',
        class: 'thumb-btn',
        'aria-label': 'View proof photo ' + (idx + 1) + ' of ' + photos.length,
        onclick: () => openPhoto(docDate, t, idx)
      },
        el('img', { src: entry.thumb, alt: 'Proof ' + (idx + 1), loading: 'lazy' }),
        showIdx ? el('span', { class: 'thumb-idx', text: String(idx + 1) }) : null
      );
    }
    return el('button', {
      type: 'button',
      class: 'thumb-placeholder',
      text: showIdx ? 'Pic ' + (idx + 1) : 'View',
      onclick: () => openPhoto(docDate, t, idx)
    });
  });

  if (allowAdd && photos.length < MAX_TASK_PHOTOS) {
    kids.push(el('button', {
      type: 'button',
      class: 'thumb-add',
      'aria-label': 'Take next photo for ' + t.title,
      text: '+',
      onclick: () => openTaskCam(t, docDate, { mode: 'add' })
    }));
  }
  return el('div', { class: cls || 'task-thumbs' }, kids);
}

function taskRow(t) {
  const docId = state.today + '_' + t.id;
  const d = state.doneMap.get(docId);
  const photos = getDonePhotos(d);
  const req = taskReqPhotos(t);
  const done = isTaskDone(state.today, t);
  const partial = isTaskPartial(state.today, t);
  const id = 'cb-' + t.id;
  const busy = uploadingTaskId === t.id;
  const allowedRole = canTickRole(t.role);
  const editable = d ? canEditDone(d) : allowedRole;
  const lockedByOther = !!(d && !canEditDone(d));
  const lockedRole = !d && !allowedRole;

  const cb = el('input', {
    type: 'checkbox',
    id,
    checked: done,
    disabled: busy || !editable,
    onchange: e => {
      const on = e.target.checked;
      e.target.blur();
      toggleTask(t, on);
    }
  });

  const metaItems = [];
  if (done) {
    metaItems.push(el('span', {
      class: 'who',
      text: 'Done' + (d && d.byName ? ' by ' + d.byName : '') + (d && d.at ? ' \u00b7 ' + fmtAt(d.at) : '')
    }));
    if (req > 0) {
      metaItems.push(el('span', { class: 'proof-pill is-ok', text: req === 1 ? 'Proof 1/1' : 'Proof ' + photos.length + '/' + req }));
    } else if (photos.length > 0) {
      metaItems.push(el('span', { class: 'proof-pill is-ok', text: photos.length + (photos.length === 1 ? ' photo' : ' photos') }));
    } else {
      metaItems.push(el('span', { class: 'proof-pill is-lock', text: 'No photo needed' }));
    }
  } else if (partial) {
    metaItems.push(el('span', {
      class: 'who',
      text: (d && d.byName ? d.byName + ' \u00b7 ' : '') + 'Not done yet'
    }));
    metaItems.push(el('span', { class: 'proof-pill is-miss', text: photos.length + '/' + req + ' photos' }));
  } else if (req > 0) {
    metaItems.push(el('span', { class: 'proof-pill is-miss', text: req === 1 ? '1 photo needed' : req + ' photos needed' }));
  } else {
    metaItems.push(el('span', { class: 'proof-pill is-lock', text: 'No photo needed' }));
  }

  if (lockedByOther) metaItems.push(el('span', { class: 'proof-pill is-lock', text: 'Locked' }));
  else if (lockedRole) metaItems.push(el('span', { class: 'proof-pill is-lock', text: 'View only' }));

  let sideBtn = null;
  if (busy) {
    sideBtn = el('button', { type: 'button', class: 'proof-btn', disabled: true, text: 'Saving\u2026' });
  } else if (partial && editable) {
    sideBtn = el('button', {
      type: 'button',
      class: 'proof-btn is-miss',
      text: '+ Photo (' + photos.length + '/' + req + ')',
      onclick: () => openTaskCam(t, state.today, { mode: 'add' })
    });
  } else if (photos.length > 0 && (done || !editable)) {
    sideBtn = el('button', {
      type: 'button',
      class: 'proof-btn is-view',
      text: photos.length > 1 ? 'View (' + photos.length + ')' : 'View',
      onclick: () => openPhoto(state.today, t, 0)
    });
  } else if (editable) {
    sideBtn = el('button', {
      type: 'button',
      class: 'proof-btn' + (req > 0 ? ' is-miss' : ''),
      text: req > 1 ? 'Photo (0/' + req + ')' : 'Photo',
      onclick: () => openTaskCam(t, state.today, { mode: 'add' })
    });
  }

  const allowThumbAdd = editable && ((req > 0 && photos.length < req) || (req === 0 && photos.length > 0 && photos.length < MAX_TASK_PHOTOS));
  const thumbs = photos.length ? buildThumbStrip(state.today, t, photos, allowThumbAdd, 'task-thumbs') : null;

  return el('li', { class: 'task' + (done ? ' is-done' : '') + (partial ? ' is-partial' : '') + (!editable ? ' is-locked' : '') },
    el('div', { class: 'task-top' },
      cb,
      el('label', { for: id },
        el('span', { class: 'ttl', text: t.title }),
        el('div', { class: 'task-meta' }, metaItems)
      ),
      sideBtn ? el('div', { class: 'task-side' }, sideBtn) : null
    ),
    thumbs
  );
}

function renderTasks() {
  const myR = myTodayRoster();
  const shiftBar = $('#task-shift-bar');
  const shiftCard = buildMyShiftCard(myR, false);
  shiftBar.replaceChildren(...(shiftCard ? [shiftCard] : []));

  const showRoleTabs = state.isAdmin || !myR || state.showAllRoles;
  const rolesEl = $('#roles');
  rolesEl.hidden = !showRoleTabs;
  if (showRoleTabs) {
    rolesEl.replaceChildren(...ROLES.map(r => {
      const p = progress(r.id, state.today);
      return el('button', {
        type: 'button', class: 'rolepill r-' + r.id, 'aria-pressed': String(state.role === r.id),
        onclick: () => { state.role = r.id; state.manualRolePick = true; store.set('cafe-role', r.id); renderTasks(); }
      }, el('span', { class: 'dot', 'aria-hidden': 'true' }), el('span', { class: 'rl', text: r.label }),
         el('span', { class: 'rc', text: p.total ? p.done + ' of ' + p.total + ' done' : 'No tasks' }));
    }));
  }

  const role = ROLES.find(r => r.id === state.role) || ROLES[0];
  const ts = tasksFor(role.id), p = progress(role.id, state.today);
  const kids = [];
  if (!state.isAdmin && myR && !canTickRole(role.id)) {
    kids.push(el('p', { class: 'br-warn', text: 'Viewing ' + role.label + ' (read-only). You can only tick tasks for your assigned role today.' }));
  }
  if (!ts.length && !state.fresh.tasks) {
    kids.push(el('div', { class: 'empty' }, el('p', { text: 'Loading today\u2019s tasks\u2026' })));
  } else if (!ts.length) {
    const none = !state.tasks.length;
    kids.push(el('div', { class: 'empty' },
      el('p', { text: state.isAdmin ? 'No tasks for ' + role.label + ' yet.' : 'No tasks set for ' + role.label + ' yet. Ask your supervisor to add them.' }),
      state.isAdmin && none ? el('button', { type: 'button', class: 'btn', text: 'Load Bayang checklist (30 tasks)', onclick: () => loadBayangChecklist(false) }) : null,
      state.isAdmin && !none ? el('p', { class: 'sub', text: 'Add some in Supervisor \u2192 Tasks.' }) : null));
  } else {
    kids.push(el('div', { class: 'progress r-' + role.id },
      el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(p.total), 'aria-valuenow': String(p.done), 'aria-label': role.label + ' progress' },
        el('i', { style: 'width:' + Math.round((p.done / p.total) * 100) + '%' })),
      el('p', { class: 'sub', text: p.done === p.total ? 'All ' + role.label.toLowerCase() + ' tasks done for today' : role.label + ': ' + p.done + ' of ' + p.total + ' done for today' })));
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
  const req = taskReqPhotos(t);
  const photos = getDonePhotos(d);

  if (d && !canEditDone(d)) {
    toast('Only ' + (d.byName || 'the person who started this') + ' or a supervisor can change it.');
    renderAll();
    return;
  }
  if (!d && !canTickRole(t.role)) {
    toast('This task is outside your assigned role today.');
    renderAll();
    return;
  }

  // Strictly refuse checking off if required photos aren't all uploaded yet
  if (on && req > 0 && photos.length < req) {
    renderAll();
    const left = req - photos.length;
    toast('Need ' + left + ' more live photo' + (left === 1 ? '' : 's') + ' (' + photos.length + '/' + req + ') to mark done.');
    openTaskCam(t, state.today, { mode: 'add' });
    return;
  }

  if (!on && photos.length > 0) {
    const msg = photos.length === 1
      ? 'Untick this task and remove its proof photo?'
      : 'Untick this task and remove all ' + photos.length + ' proof photos?';
    if (!window.confirm(msg)) {
      renderAll();
      return;
    }
    const batch = db.batch();
    batch.delete(db.collection('done').doc(docId));
    for (const entry of photos) {
      const pid = proofDocId(docId, entry);
      batch.delete(db.collection('proofs').doc(pid));
    }
    batch.commit()
      .then(() => {
        for (const entry of photos) proofCache.delete(proofDocId(docId, entry));
        state.doneMap.delete(docId);
        renderAll();
        toast('Task unticked & photos removed');
      })
      .catch(() => { toast('Could not untick that task. Only the owner or supervisor can edit it.'); renderAll(); });
    return;
  }

  const wasDone = isTaskDone(state.today, t);
  const prevRoleProg = progress(t.role, state.today);
  const ref = db.collection('done').doc(docId);
  const payload = { date: state.today, taskId: t.id, byUid: state.uid, byName: state.name, at: new Date().toISOString(), hasPhoto: false, completed: true, photos: [] };
  const p = on ? ref.set(payload) : ref.delete();
  p.then(() => {
    if (on && !wasDone) {
      state.doneMap.set(docId, payload);
      pushNotif({
        type: 'task',
        title: roleLabel(t.role) + ': task done',
        message: t.title,
        targetTab: 'tasks',
        targetDate: state.today,
        targetRole: t.role
      });
      const newRoleProg = progress(t.role, state.today);
      if (newRoleProg.total > 0 && prevRoleProg.done < prevRoleProg.total && newRoleProg.done === newRoleProg.total) {
        pushNotif({
          type: 'task',
          title: 'All ' + roleLabel(t.role) + ' tasks completed!',
          message: newRoleProg.done + '/' + newRoleProg.total + ' done for ' + fmtDay(state.today),
          targetTab: 'sup',
          targetDate: state.today,
          targetRole: t.role
        });
      }
    }
  }).catch(() => { toast('Could not save that tick. Check your permissions and connection.'); renderAll(); });
}

/* ---------- proof viewer (multi-photo strip + arrows) ---------- */
function renderPhotoViewer() {
  if (!activePhoto || activePhoto.type !== 'task') return;
  const { docId, date: docDate, task: t } = activePhoto;
  const d = state.doneMap.get(docId) || {};
  const photos = getDonePhotos(d);
  if (!photos.length) { closePhoto(); return; }

  const req = taskReqPhotos(t);
  const idx = Math.max(0, Math.min(activePhoto.index || 0, photos.length - 1));
  activePhoto.index = idx;
  const entry = photos[idx];
  const canModify = canEditDone(d);

  $('#pm-title').textContent = t.title || 'Task proof';
  const metaParts = [];
  if (photos.length > 1 || req > 1) metaParts.push('Photo ' + (idx + 1) + ' of ' + photos.length + (req > 1 ? ' (need ' + req + ')' : ''));
  if (entry.byName || d.byName) metaParts.push('By ' + (entry.byName || d.byName));
  if (entry.at || d.at) metaParts.push(fmtWhen(entry.at || d.at));
  $('#pm-meta').textContent = metaParts.join(' \u00b7 ');

  const multi = photos.length > 1;
  $('#pm-nav').hidden = !multi;
  if (multi) {
    $('#pm-counter').textContent = (idx + 1) + ' / ' + photos.length;
    $('#pm-prev').disabled = idx <= 0;
    $('#pm-next').disabled = idx >= photos.length - 1;
  }

  const strip = $('#pm-strip');
  strip.hidden = !multi;
  if (multi) {
    strip.replaceChildren(...photos.map((p, i) => {
      const btn = el('button', {
        type: 'button',
        class: 'pm-strip-btn' + (i === idx ? ' is-active' : ''),
        'aria-label': 'Photo ' + (i + 1),
        onclick: () => { activePhoto.index = i; renderPhotoViewer(); }
      }, p.thumb ? el('img', { src: p.thumb, alt: String(i + 1) }) : el('span', { class: 'sub', text: String(i + 1) }));
      return btn;
    }));
    const activeBtn = strip.querySelector('.is-active');
    if (activeBtn && activeBtn.scrollIntoView) activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }

  const showAdd = canModify && docDate === state.today && photos.length < MAX_TASK_PHOTOS;
  const showReplace = canModify && docDate === state.today;
  const showRemove = canModify && (docDate === state.today || state.isAdmin);
  $('#pm-add').hidden = !showAdd;
  $('#pm-replace').hidden = !showReplace;
  $('#pm-remove').hidden = !showRemove;
  $('#pm-foot').hidden = !showAdd && !showReplace && !showRemove;

  const img = $('#pm-img'), status = $('#pm-status');
  const pid = proofDocId(docId, entry);
  const cached = proofCache.get(pid);
  if (cached && cached.photo) {
    status.hidden = true;
    img.src = cached.photo;
    img.hidden = false;
    return;
  }
  if (entry.thumb) {
    img.src = entry.thumb;
    img.hidden = false;
    status.textContent = 'Loading full size\u2026';
    status.hidden = false;
  } else {
    img.hidden = true;
    img.removeAttribute('src');
    status.textContent = 'Loading photo\u2026';
    status.hidden = false;
  }
  db.collection('proofs').doc(pid).get()
    .then(snap => {
      if (!activePhoto || activePhoto.type !== 'task' || activePhoto.docId !== docId || activePhoto.index !== idx) return;
      const data = snap.exists ? snap.data() : null;
      if (!data || !data.photo) {
        status.textContent = 'Full-size photo not found.';
        return;
      }
      proofCache.set(pid, { photo: data.photo, byName: data.byName, at: data.at });
      status.hidden = true;
      img.src = data.photo;
      img.hidden = false;
    })
    .catch(() => {
      if (activePhoto && activePhoto.type === 'task' && activePhoto.docId === docId && activePhoto.index === idx) {
        status.textContent = 'Could not load full-size photo. Check connection.';
      }
    });
}
function openPhoto(docDate, t, startIndex) {
  const docId = docDate + '_' + t.id;
  activePhoto = { docId, date: docDate, task: t, type: 'task', index: Number(startIndex) || 0 };
  $('#photo-modal').hidden = false;
  renderPhotoViewer();
}
async function openBreakPhoto(b, kind) {
  const proofId = b.id + '_' + kind;
  const cacheKey = 'bp_' + proofId;
  activePhoto = { docId: cacheKey, type: 'break' };
  const label = kind === 'start' ? 'Start break proof' : 'Return break proof';
  $('#pm-title').textContent = (b.byName || 'Staff') + ' \u2014 ' + label;
  const timeRef = kind === 'start' ? b.startAt : b.endAt;
  $('#pm-meta').textContent = (b.station ? b.station + ' \u00b7 ' : '') + (timeRef ? fmtWhen(timeRef) : '');
  $('#pm-nav').hidden = true;
  $('#pm-strip').hidden = true;
  $('#pm-add').hidden = true;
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
  $('#pm-nav').hidden = true;
  $('#pm-strip').hidden = true;
}

/* ---------- live rear camera (no gallery) + Save & next ---------- */
function stopCamStream() {
  if (camStream) {
    camStream.getTracks().forEach(tr => tr.stop());
    camStream = null;
  }
  const vid = $('#cam-video');
  if (vid) vid.srcObject = null;
}
function isStreamLive() {
  return !!(camStream && camStream.getTracks().some(tr => tr.readyState === 'live'));
}
function closeCam() {
  camReqId++;
  stopCamStream();
  const reopen = camContext && camContext.reopenViewer;
  camContext = null;
  camCaptured = null;
  const modal = $('#cam-modal');
  if (modal) modal.hidden = true;
  $('#cam-video').hidden = true;
  $('#cam-preview').hidden = true;
  $('#cam-preview').removeAttribute('src');
  $('#cam-stamp').textContent = '';
  $('#cam-prog-wrap').hidden = true;
  if (reopen) {
    const docId = reopen.date + '_' + reopen.task.id;
    if (getDonePhotos(state.doneMap.get(docId)).length > 0) {
      openPhoto(reopen.date, reopen.task, reopen.index || 0);
    }
  }
}
function updateCamHeader() {
  if (!camContext) return;
  $('#cam-title').textContent = camContext.title || 'Take live proof photo';
  if (camContext.kind === 'task') {
    const req = taskReqPhotos(camContext.task);
    const doneCnt = getDonePhotos(state.doneMap.get((camContext.date || state.today) + '_' + camContext.task.id)).length;
    if (camContext.mode === 'replace') {
      $('#cam-sub').textContent = 'Retaking photo ' + (camContext.replaceIndex + 1) + ' \u00b7 rear camera only';
      $('#cam-prog-wrap').hidden = true;
    } else if (req > 1) {
      const nextNum = Math.min(req, doneCnt + 1);
      $('#cam-sub').textContent = 'Photo ' + nextNum + ' of ' + req + ' \u00b7 rear camera only (gallery disabled)';
      $('#cam-prog-wrap').hidden = false;
      $('#cam-prog-fill').style.width = Math.min(100, Math.round((doneCnt / req) * 100)) + '%';
    } else if (req === 1) {
      $('#cam-sub').textContent = '1 photo required \u00b7 rear camera only (gallery disabled)';
      $('#cam-prog-wrap').hidden = true;
    } else {
      $('#cam-sub').textContent = 'Optional proof \u00b7 rear camera only (gallery disabled)';
      $('#cam-prog-wrap').hidden = true;
    }
  } else {
    $('#cam-sub').textContent = 'Rear camera only \u00b7 gallery disabled';
    $('#cam-prog-wrap').hidden = true;
  }
}
function showLiveFeedOrStart() {
  camCaptured = null;
  const vid = $('#cam-video'), prev = $('#cam-preview'), msg = $('#cam-msg');
  prev.hidden = true; prev.removeAttribute('src');
  $('#cam-stamp').textContent = '';
  $('#cam-snap').hidden = false;
  $('#cam-retake').hidden = true;
  $('#cam-use').hidden = true;
  updateCamHeader();
  if (isStreamLive() && vid.srcObject === camStream) {
    msg.hidden = true;
    vid.hidden = false;
    $('#cam-snap').disabled = false;
    vid.play().catch(() => {});
  } else {
    startCamStream();
  }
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
  updateCamHeader();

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
  try { await vid.play(); } catch (e) {}
  if (reqId !== camReqId || !camContext) return;
  msg.hidden = true;
  vid.hidden = false;
  $('#cam-snap').disabled = false;
}
function openCam(ctx) {
  camContext = ctx;
  updateCamHeader();
  $('#cam-modal').hidden = false;
  startCamStream();
}
function openTaskCam(t, docDate, opts) {
  const date = docDate || state.today;
  const docId = date + '_' + t.id;
  const existing = state.doneMap.get(docId);
  if (existing && !canEditDone(existing)) {
    toast('Only ' + (existing.byName || 'the owner') + ' or a supervisor can edit photos.');
    return;
  }
  if (!existing && !canTickRole(t.role)) {
    toast('This task is outside your assigned role today.');
    return;
  }
  const o = opts || {};
  const photos = getDonePhotos(existing);
  if (o.mode !== 'replace' && photos.length >= MAX_TASK_PHOTOS) {
    toast('Maximum of ' + MAX_TASK_PHOTOS + ' photos reached for this task.');
    return;
  }
  openCam({
    kind: 'task',
    mode: o.mode === 'replace' ? 'replace' : 'add',
    replaceIndex: o.replaceIndex != null ? o.replaceIndex : -1,
    reopenViewer: o.reopenViewer || null,
    title: t.title || 'Task proof',
    byName: (existing && existing.byName && state.isAdmin) ? existing.byName : state.name,
    task: t,
    date
  });
}
function captureCamFrame() {
  const vid = $('#cam-video');
  const vw = vid.videoWidth, vh = vid.videoHeight;
  if (!vw || !vh) { toast('Camera is still loading. Try again.'); return; }
  const nowDt = new Date();
  const stampAt = nowDt.toISOString();
  const ctx = camContext || {};
  const actionLabel = ctx.kind === 'end' ? 'END BREAK' : ctx.kind === 'start' ? 'START BREAK' : 'TASK PROOF';
  const nameLabel = ctx.byName || state.name || 'Staff';
  const dateLabel = nowDt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const timeLabel = nowDt.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
  const lineMain = actionLabel + ' \u00b7 ' + nameLabel + ' \u00b7 ' + dateLabel + ' ' + timeLabel;

  let lineTask = '';
  let nextCountAfter = 1, reqCount = 0;
  if (ctx.kind === 'task' && ctx.task) {
    reqCount = taskReqPhotos(ctx.task);
    const curPhotos = getDonePhotos(state.doneMap.get((ctx.date || state.today) + '_' + ctx.task.id));
    nextCountAfter = ctx.mode === 'replace' ? curPhotos.length : (curPhotos.length + 1);
    const seqNum = ctx.mode === 'replace' ? (ctx.replaceIndex + 1) : nextCountAfter;
    const seqSuffix = reqCount > 1 ? ' (' + seqNum + '/' + reqCount + ')' : '';
    lineTask = (String(ctx.task.title || '').slice(0, 56)) + seqSuffix;
  }

  const encode = (maxSide, quality) => {
    const scale = Math.min(1, maxSide / Math.max(vw, vh));
    const w = Math.max(1, Math.round(vw * scale));
    const h = Math.max(1, Math.round(vh * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.drawImage(vid, 0, 0, w, h);
    const fs = Math.max(12, Math.round(w * 0.03));
    const padX = Math.round(fs * 0.7);
    const barH = lineTask ? Math.round(fs * 3.3) : Math.round(fs * 2.2);
    g.fillStyle = 'rgba(15, 24, 22, 0.8)';
    g.fillRect(0, h - barH, w, barH);
    g.fillStyle = '#FFFFFF';
    g.textBaseline = 'middle';
    if (lineTask) {
      g.font = '600 ' + fs + 'px system-ui, -apple-system, sans-serif';
      g.fillText(lineTask, padX, h - barH + barH * 0.33, w - padX * 2);
      g.fillStyle = '#DDEFEA';
      g.font = '500 ' + Math.max(11, Math.round(fs * 0.88)) + 'px system-ui, -apple-system, sans-serif';
      g.fillText(lineMain, padX, h - barH + barH * 0.7, w - padX * 2);
    } else {
      g.font = '600 ' + fs + 'px system-ui, -apple-system, sans-serif';
      g.fillText(lineMain, padX, h - barH / 2, w - padX * 2);
    }
    return c.toDataURL('image/jpeg', quality);
  };
  const encodeThumb = (maxSide, quality) => {
    const scale = Math.min(1, maxSide / Math.max(vw, vh));
    const w = Math.max(1, Math.round(vw * scale));
    const h = Math.max(1, Math.round(vh * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(vid, 0, 0, w, h);
    return c.toDataURL('image/jpeg', quality);
  };

  let dataUrl = encode(860, 0.62);
  if (dataUrl.length > 240000) dataUrl = encode(680, 0.5);
  if (dataUrl.length > 320000) dataUrl = encode(520, 0.42);
  if (dataUrl.length > 750000) { toast('Captured photo is too large. Retake and try again.'); return; }

  let thumbUrl = '';
  if (ctx.kind === 'task') {
    thumbUrl = encodeThumb(140, 0.45);
    if (thumbUrl.length > 18000) thumbUrl = encodeThumb(110, 0.38);
  }

  camCaptured = { photo: dataUrl, thumb: thumbUrl, at: stampAt, stampText: lineTask ? lineTask + ' | ' + lineMain : lineMain };
  vid.hidden = true;
  const prev = $('#cam-preview');
  prev.src = dataUrl;
  prev.hidden = false;
  $('#cam-msg').hidden = true;
  $('#cam-stamp').textContent = 'Stamped: ' + camCaptured.stampText;
  $('#cam-snap').hidden = true;
  $('#cam-retake').hidden = false;

  const useBtn = $('#cam-use');
  if (ctx.kind === 'task' && ctx.mode !== 'replace' && reqCount > 1) {
    if (nextCountAfter < reqCount) useBtn.textContent = 'Save & next (' + nextCountAfter + '/' + reqCount + ')';
    else useBtn.textContent = 'Save & finish (' + nextCountAfter + '/' + reqCount + ')';
  } else {
    useBtn.textContent = 'Use photo';
  }
  useBtn.hidden = false;
  useBtn.disabled = false;
}
async function confirmCamPhoto() {
  if (!camCaptured || !camContext) return;
  const ctx = camContext;
  const cap = camCaptured;
  const btn = $('#cam-use');
  btn.disabled = true;
  camBusy = true;
  try {
    if (ctx.kind === 'task') {
      const t = ctx.task, date = ctx.date || state.today;
      const docId = date + '_' + t.id;
      const existing = state.doneMap.get(docId);
      const wasDone = isTaskDone(date, t);
      const prevRoleProg = progress(t.role, date);
      const existingPhotos = getDonePhotos(existing);
      const req = taskReqPhotos(t);
      const ownerUid = (existing && existing.byUid && state.isAdmin) ? existing.byUid : state.uid;
      const ownerName = (existing && existing.byName && state.isAdmin) ? existing.byName : state.name;
      uploadingTaskId = t.id;

      let nextPhotos;
      let targetPid;
      let newEntry;
      const batch = db.batch();

      if (ctx.mode === 'replace' && ctx.replaceIndex >= 0 && ctx.replaceIndex < existingPhotos.length) {
        const old = existingPhotos[ctx.replaceIndex];
        targetPid = proofDocId(docId, old);
        newEntry = {
          id: old.id,
          legacy: !!old.legacy,
          thumb: cap.thumb,
          byUid: ownerUid,
          byName: state.name,
          at: cap.at
        };
        nextPhotos = existingPhotos.slice();
        nextPhotos[ctx.replaceIndex] = newEntry;
      } else {
        const photoId = genPhotoId();
        targetPid = docId + '_' + photoId;
        newEntry = {
          id: photoId,
          thumb: cap.thumb,
          byUid: state.uid,
          byName: state.name,
          at: cap.at
        };
        nextPhotos = existingPhotos.concat([newEntry]);
      }

      const completed = req === 0 ? true : (nextPhotos.length >= req);
      const donePayload = {
        date,
        taskId: t.id,
        byUid: ownerUid,
        byName: ownerName,
        at: cap.at,
        hasPhoto: nextPhotos.length > 0,
        completed,
        photos: nextPhotos
      };

      batch.set(db.collection('proofs').doc(targetPid), {
        date,
        taskId: t.id,
        photoId: newEntry.legacy ? '' : newEntry.id,
        photo: cap.photo,
        byUid: ownerUid,
        byName: state.name,
        at: cap.at
      });
      batch.set(db.collection('done').doc(docId), donePayload);
      await batch.commit();

      proofCache.set(targetPid, { photo: cap.photo, byName: state.name, at: cap.at });
      state.doneMap.set(docId, donePayload);

      // Fire inbox notification once when task crosses into fully done
      if (!wasDone && completed && ctx.mode !== 'replace') {
        pushNotif({
          date,
          type: 'task',
          title: roleLabel(t.role) + ': task done',
          message: t.title + (req > 0 ? ' (' + nextPhotos.length + '/' + req + ' proof)' : ''),
          targetTab: 'tasks',
          targetDate: date,
          targetRole: t.role
        });
        const newRoleProg = progress(t.role, date);
        if (newRoleProg.total > 0 && prevRoleProg.done < prevRoleProg.total && newRoleProg.done === newRoleProg.total) {
          pushNotif({
            date,
            type: 'task',
            title: 'All ' + roleLabel(t.role) + ' tasks completed!',
            message: newRoleProg.done + '/' + newRoleProg.total + ' done for ' + fmtDay(date),
            targetTab: 'sup',
            targetDate: date,
            targetRole: t.role
          });
        }
      }

      if (ctx.mode !== 'replace' && req > 1 && nextPhotos.length < req) {
        toast('Saved ' + nextPhotos.length + '/' + req + ' \u2014 snap next');
        showLiveFeedOrStart();
        renderAll();
        return;
      }

      closeCam();
      if (ctx.mode === 'replace') toast('Proof photo updated');
      else if (req > 1) toast('All ' + nextPhotos.length + '/' + req + ' photos saved \u2014 task done!');
      else toast('Live proof saved & task ticked');
    } else if (ctx.kind === 'start') {
      if (myTodayBreak()) {
        closeCam();
        toast('You already took your break today (1 per day).');
        return;
      }
      // Fixed doc ID {date}_{uid} enforces strictly 1 break per day per account
      const breakId = state.today + '_' + state.uid;
      const ref = db.collection('breaks').doc(breakId);
      const proofId = breakId + '_start';
      const expAt = new Date(Date.parse(cap.at) + BREAK_MINS * 60000).toISOString();
      const batch = db.batch();
      batch.set(ref, {
        date: state.today,
        byUid: state.uid,
        byName: state.name,
        station: ctx.station || '',
        note: ctx.note || '',
        startAt: cap.at,
        expectedEndAt: expAt,
        endAt: null,
        hasStartPhoto: true,
        hasEndPhoto: false
      });
      batch.set(db.collection('breakProofs').doc(proofId), {
        date: state.today,
        breakId,
        kind: 'start',
        photo: cap.photo,
        byUid: state.uid,
        byName: state.name,
        at: cap.at
      });
      await batch.commit();
      proofCache.set('bp_' + proofId, { photo: cap.photo, byName: state.name, at: cap.at });
      state.breakNote = '';
      pushNotif({
        type: 'break',
        title: (state.name || 'Staff') + ' started break',
        message: (ctx.station ? 'Covering: ' + ctx.station + ' \u00b7 ' : '') + 'Back by ' + fmtAt(expAt) + (ctx.note ? ' \u00b7 ' + ctx.note : ''),
        targetTab: 'breaks',
        targetDate: state.today
      });
      closeCam();
      toast('Break started \u00b7 back by ' + fmtAt(expAt));
    } else if (ctx.kind === 'end') {
      const br = ctx.breakRecord;
      const proofId = br.id + '_end';
      const elapsed = breakTiming(Object.assign({}, br, { endAt: cap.at }), Date.now()).elapsed;
      const batch = db.batch();
      batch.update(db.collection('breaks').doc(br.id), { endAt: cap.at, hasEndPhoto: true });
      batch.set(db.collection('breakProofs').doc(proofId), {
        date: br.date || state.today,
        breakId: br.id,
        kind: 'end',
        photo: cap.photo,
        byUid: br.byUid || state.uid,
        byName: state.name,
        at: cap.at
      });
      await batch.commit();
      proofCache.set('bp_' + proofId, { photo: cap.photo, byName: state.name, at: cap.at });
      pushNotif({
        type: 'break',
        title: (br.byName || state.name) + ' back from break',
        message: fmtDur(elapsed) + (elapsed > BREAK_MINS ? ' (over by ' + (elapsed - BREAK_MINS) + 'm)' : ''),
        targetTab: 'breaks',
        targetDate: br.date || state.today
      });
      closeCam();
      toast('Welcome back! Break logged.');
    }
  } catch (e) {
    toast(ctx.kind === 'start' ? 'Could not start break (only 1 break per day allowed). Check rules.' : 'Could not save proof. Check Firestore rules and permissions.');
    btn.disabled = false;
  } finally {
    uploadingTaskId = null;
    camBusy = false;
    renderAll();
  }
}

/* ---------- break time page (1 break per day) ---------- */
function renderBreaks() {
  const wrap = $('#br-body');
  if (!wrap) return;
  const nowMs = Date.now();
  const d = state.breakDate, T = state.today, minD = shift(T, -6);
  const activeBr = openBreaks();
  const myActive = activeBr.find(isMyBreak);
  const myTodayBr = myTodayBreak();
  const myR = myTodayRoster();
  const kids = [];

  kids.push(el('div', { class: 'datenav' },
    el('button', { type: 'button', class: 'btn ghost sq', 'aria-label': 'Previous day', disabled: d <= minD, onclick: () => { state.breakDate = shift(d, -1); renderBreaks(); } }, '\u2039'),
    el('div', { class: 'dlabel' }, el('strong', { text: fmtDay(d) }), el('span', { class: 'sub', text: d === T ? 'Today' : 'Past day' })),
    el('button', { type: 'button', class: 'btn ghost sq', 'aria-label': 'Next day', disabled: d >= T, onclick: () => { state.breakDate = shift(d, 1); renderBreaks(); } }, '\u203a')));

  if (d === T || activeBr.length) {
    kids.push(el('h2', { class: 'slot', text: 'On break right now (' + activeBr.length + ')' }));
    if (!state.fresh.breaks && !state.breaks.length) {
      kids.push(el('p', { class: 'sub', text: 'Loading breaks\u2026' }));
    } else if (!activeBr.length) {
      kids.push(el('p', { class: 'sub', text: 'No one is on break right now.' }));
    } else {
      for (const b of activeBr) {
        const tm = breakTiming(b, nowMs);
        const mine = isMyBreak(b);
        const canClose = canCloseBreak(b);
        const timerText = tm.isOver
          ? (tm.overMins ? 'Over ' + fmtDur(tm.overMins) : 'Time\u2019s up')
          : tm.leftMins + 'm left';
        const actions = [];
        if (b.hasStartPhoto) {
          actions.push(el('button', { type: 'button', class: 'proof-btn is-view', text: 'Start photo', onclick: () => openBreakPhoto(b, 'start') }));
        }
        if (canClose) {
          actions.push(el('button', {
            type: 'button', class: 'btn', disabled: camBusy, text: 'End break (+ live photo)',
            onclick: () => openCam({ kind: 'end', title: 'Return photo \u2014 ' + (b.byName || 'Staff'), byName: b.byName, breakRecord: b })
          }));
          actions.push(el('button', {
            type: 'button', class: 'link', text: 'End without photo',
            onclick: () => {
              if (!window.confirm('End ' + (b.byName || 'this') + ' break without a return photo? It will be tagged No return photo.')) return;
              const endIso = new Date().toISOString();
              const elapsed = breakTiming(Object.assign({}, b, { endAt: endIso }), Date.now()).elapsed;
              db.collection('breaks').doc(b.id).update({ endAt: endIso, hasEndPhoto: false })
                .then(() => {
                  pushNotif({
                    type: 'break',
                    title: (b.byName || state.name) + ' back from break',
                    message: fmtDur(elapsed) + ' \u00b7 No return photo',
                    targetTab: 'breaks',
                    targetDate: b.date || state.today
                  });
                  toast('Break ended (no return photo)');
                })
                .catch(() => toast('Could not end break. Only the owner or supervisor can end it.'));
            }
          }));
        } else {
          actions.push(el('span', { class: 'proof-pill is-lock', text: 'Locked to ' + (b.byName || 'owner') }));
        }
        if (state.isAdmin) {
          actions.push(armed('Remove', 'Tap again', () => deleteBreak(b)));
        }

        kids.push(el('div', { class: 'br-active' + (tm.isOver ? ' is-over' : '') + (mine ? ' is-mine' : '') },
          el('div', { class: 'br-active-top' },
            el('div', { class: 'br-name-line' },
              el('span', { class: 'br-name', text: b.byName || 'Staff' }),
              mine ? el('span', { class: 'proof-pill is-ok', text: 'You' }) : null,
              b.station ? el('span', { class: 'tag', text: b.station }) : null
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

  if (d === T && !myActive) {
    if (myTodayBr && myTodayBr.endAt) {
      const tm = breakTiming(myTodayBr, nowMs);
      kids.push(el('div', { class: 'br-done-card' },
        el('div', { class: 'br-done-head' },
          el('strong', { text: 'Break used for today' }),
          el('span', { class: 'proof-pill is-ok', text: '1 break / day' })
        ),
        el('p', { class: 'br-log-times', text: fmtAt(myTodayBr.startAt) + ' \u2192 ' + fmtAt(myTodayBr.endAt) + ' (' + fmtDur(tm.elapsed) + ')' + (myTodayBr.station ? ' \u00b7 ' + myTodayBr.station : '') }),
        el('p', { class: 'sub', text: 'Each account can take 1 break per day. You can start your next break tomorrow' + (state.isAdmin ? ', or remove the record below if logged by mistake.' : '. Ask a supervisor if logged by mistake.') })
      ));
    } else {
      const othersAway = activeBr.map(b => b.byName || 'Someone');
      const isOpeningOnly = myR && myR.shift === 'opening';
      const isOff = myR && myR.shift === 'off';
      const curStation = BREAK_STATIONS.includes(state.breakStation) ? state.breakStation : BREAK_STATIONS[0];
      state.breakStation = curStation;
      const stSelect = el('select', {
        id: 'br-station',
        onchange: e => { state.breakStation = e.target.value; }
      }, BREAK_STATIONS.map(s => el('option', { value: s, selected: curStation === s, text: s })));
      const noteInp = el('input', {
        type: 'text', id: 'br-note', maxlength: 60, value: state.breakNote,
        placeholder: 'e.g. Eating, solat (optional)', autocomplete: 'off',
        oninput: e => { state.breakNote = e.target.value; }
      });
      kids.push(el('div', { class: 'card' },
        el('div', { class: 'br-done-head' },
          el('h2', { text: 'Start your break' }),
          el('span', { class: 'proof-pill is-info', text: '1 break / day' })
        ),
        isOpeningOnly ? el('p', { class: 'br-warn', text: 'Your roster today is Opening (7am\u20133pm), which normally has no break.' }) : null,
        isOff ? el('p', { class: 'br-warn', text: 'Your roster today is marked Off.' }) : null,
        othersAway.length ? el('p', { class: 'br-warn', text: othersAway.join(', ') + ' currently on break. Please take turns unless your supervisor approves.' }) : null,
        el('div', { class: 'grid2' },
          el('label', { class: 'f', for: 'br-station' }, 'Station to cover', stSelect),
          el('label', { class: 'f', for: 'br-note' }, 'Note (optional)', noteInp)
        ),
        el('p', { class: 'sub', text: '1 break per day \u00b7 1-hour timer. Locked to your account. Uses live rear camera only (no gallery) with date and time watermark.' }),
        el('div', { class: 'formbtns' },
          el('button', {
            type: 'button', class: 'btn full', disabled: camBusy, text: 'Take live photo & start break',
            onclick: () => {
              if (myTodayBreak()) { toast('You already took your break today (1 per day).'); return; }
              if (isOpeningOnly && !window.confirm('Opening shift normally has no break. Start a break anyway?')) return;
              if (othersAway.length && !window.confirm(othersAway.join(', ') + ' is already on break. Start your break anyway?')) return;
              openCam({ kind: 'start', title: 'Start break \u2014 ' + (state.name || 'Staff'), byName: state.name, station: state.breakStation, note: state.breakNote.trim() });
            }
          })
        )
      ));
    }
  }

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
            b.station ? el('span', { class: 'tag', text: b.station }) : null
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
      db.collection('bookings').doc(b.id).update({ status: v })
        .then(() => {
          if (v === 'cancelled' || v === 'noshow') {
            pushNotif({
              type: 'booking',
              title: 'Booking ' + (v === 'cancelled' ? 'cancelled' : 'no-show') + ': ' + fmtDay(b.date) + ' ' + fmtTime(b.time),
              message: b.pax + ' pax' + (b.table ? ' \u00b7 Table ' + b.table : ''),
              targetTab: 'book',
              targetDate: b.date
            });
          }
        })
        .catch(() => { toast('Could not change the status. Try again.'); renderAll(); });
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
      db.collection('stock86').doc(item.id).update({ status: nextStatus, byUid: state.uid, byName: state.name, at: new Date().toISOString() })
        .then(() => {
          pushNotif({
            type: 'stock',
            title: item.name + (nextStatus === 'out' ? ' marked 86 / Out' : ' marked Low'),
            message: st.label + (item.note ? ' \u00b7 ' + item.note : ''),
            targetTab: 'stock'
          });
          toast(item.name + (nextStatus === 'out' ? ' marked 86' : ' marked Low'));
        })
        .catch(() => toast('Could not update that item. Try again.'));
    }
  });
  const restockBtn = armed('Restocked', 'Tap again to clear', () => {
    db.collection('stock86').doc(item.id).delete()
      .then(() => {
        pushNotif({
          type: 'stock',
          title: item.name + ' is back in stock',
          message: st.label,
          targetTab: 'stock'
        });
        toast(item.name + ' is back in stock');
      })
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

/* ---------- supervisor: overview (inline thumbs!), roster, staff, tasks ---------- */
function saveRosterEntry(date, u, nextShift, nextRole1, nextRole2) {
  const docId = date + '_' + u.uid;
  const r1 = nextShift === 'off' ? '' : (nextRole1 || 'floor');
  const r2 = nextShift === 'full' ? (nextRole2 || (nextRole1 === 'floor' ? 'cashier' : 'floor')) : '';
  const payload = {
    date,
    uid: u.uid,
    name: u.name || u.username || 'Staff',
    shift: nextShift,
    role1: r1,
    role2: r2,
    updatedBy: state.uid,
    updatedByName: state.name,
    updatedAt: new Date().toISOString()
  };
  db.collection('rosters').doc(docId).set(payload)
    .then(() => {
      const desc = nextShift === 'off'
        ? 'Off'
        : nextShift === 'full'
          ? 'Full day (AM ' + roleLabel(r1) + ' / PM ' + roleLabel(r2) + ')'
          : shiftObj(nextShift).short + ' \u00b7 ' + roleLabel(r1);
      pushNotif({
        type: 'roster',
        title: 'Shift updated for ' + fmtDay(date),
        message: payload.name + ': ' + desc,
        targetTab: 'tasks',
        targetDate: date,
        targetRole: r1 || '',
        targetUid: u.uid
      });
      toast('Saved ' + payload.name);
    })
    .catch(() => toast('Could not save roster. Check Firestore rules.'));
}
function copyPrevRoster(targetDate) {
  const prevDate = shift(targetDate, -1);
  const activeUsers = sortedUsers().filter(u => u.active !== false);
  const batch = db.batch();
  let count = 0;
  for (const u of activeUsers) {
    const prev = rosterFor(prevDate, u.uid);
    if (!prev) continue;
    count++;
    batch.set(db.collection('rosters').doc(targetDate + '_' + u.uid), {
      date: targetDate,
      uid: u.uid,
      name: u.name || u.username || 'Staff',
      shift: prev.shift || 'off',
      role1: prev.role1 || '',
      role2: prev.role2 || '',
      updatedBy: state.uid,
      updatedByName: state.name,
      updatedAt: new Date().toISOString()
    });
  }
  if (!count) { toast('No roster found on ' + fmtDay(prevDate) + ' to copy.'); return; }
  batch.commit()
    .then(() => {
      pushNotif({
        type: 'roster',
        title: 'Roster posted for ' + fmtDay(targetDate),
        message: count + ' shift' + (count === 1 ? '' : 's') + ' copied from ' + fmtDay(prevDate),
        targetTab: 'tasks',
        targetDate
      });
      toast('Copied ' + count + ' shift' + (count === 1 ? '' : 's') + ' from ' + fmtDay(prevDate));
    })
    .catch(() => toast('Could not copy roster. Try again.'));
}
function renderSupRoster() {
  const wrap = $('#sup-roster');
  if (!wrap) return;
  const d = state.rosterDate, T = state.today, tmr = shift(T, 1), minD = shift(T, -6);
  const activeUsers = sortedUsers().filter(u => u.active !== false);

  let openC = 0, closeC = 0, fullC = 0, offC = 0;
  const amCov = { floor: 0, cashier: 0, bar: 0 };
  const pmCov = { floor: 0, cashier: 0, bar: 0 };
  for (const u of activeUsers) {
    const r = rosterFor(d, u.uid);
    if (!r || r.shift === 'off') { offC++; continue; }
    if (r.shift === 'opening') { openC++; if (amCov[r.role1] != null) amCov[r.role1]++; }
    else if (r.shift === 'closing') { closeC++; if (pmCov[r.role1] != null) pmCov[r.role1]++; }
    else if (r.shift === 'full') {
      fullC++;
      if (amCov[r.role1] != null) amCov[r.role1]++;
      if (pmCov[r.role2] != null) pmCov[r.role2]++;
    }
  }
  const missingAm = ROLES.filter(r => !amCov[r.id]).map(r => r.label);
  const missingPm = ROLES.filter(r => !pmCov[r.id]).map(r => r.label);

  const kids = [
    el('div', {},
      el('h2', { text: 'Nightly roster' }),
      el('p', { class: 'sub', text: 'Assign each staff member\u2019s shift and role. Full day splits into Morning (7am\u20133pm) and Closing (3pm\u201312am).' })
    ),
    el('div', { class: 'datenav' },
      el('button', { type: 'button', class: 'btn ghost sq', 'aria-label': 'Previous day', disabled: d <= minD, onclick: () => { state.rosterDate = shift(d, -1); renderSupRoster(); } }, '\u2039'),
      el('div', { class: 'dlabel' },
        el('strong', { text: fmtDay(d) }),
        el('span', { class: 'sub', text: d === T ? 'Today' : d === tmr ? 'Tomorrow' : (d < T ? 'Past day' : 'Upcoming') })
      ),
      el('button', { type: 'button', class: 'btn ghost sq', 'aria-label': 'Next day', onclick: () => { state.rosterDate = shift(d, 1); renderSupRoster(); } }, '\u203a')
    ),
    el('div', { class: 'formbtns' },
      el('button', { type: 'button', class: 'btn sm' + (d === T ? '' : ' ghost'), onclick: () => { state.rosterDate = T; renderSupRoster(); } }, 'Today'),
      el('button', { type: 'button', class: 'btn sm' + (d === tmr ? '' : ' ghost'), onclick: () => { state.rosterDate = tmr; renderSupRoster(); } }, 'Tomorrow'),
      el('button', { type: 'button', class: 'btn sm ghost', onclick: () => copyPrevRoster(d) }, 'Copy prev day')
    ),
    el('div', { class: 'roster-summary' },
      el('p', { text: 'Opening: ' + openC + ' \u00b7 Closing: ' + closeC + ' \u00b7 Full day: ' + fullC + ' \u00b7 Off: ' + offC }),
      (activeUsers.length && (missingAm.length || missingPm.length))
        ? el('p', { class: 'hint', style: 'margin-top:4px', text: [missingAm.length ? 'AM uncovered: ' + missingAm.join(', ') : '', missingPm.length ? 'PM uncovered: ' + missingPm.join(', ') : ''].filter(Boolean).join(' \u00b7 ') })
        : null
    )
  ];

  if (!activeUsers.length) {
    kids.push(el('div', { class: 'empty' },
      el('p', { text: 'No active staff accounts yet. Go to Staff tab to add your team first.' }),
      el('button', { type: 'button', class: 'btn', text: 'Open Staff accounts', onclick: () => setSupTab('staff') })
    ));
  } else {
    for (const u of activeUsers) {
      const r = rosterFor(d, u.uid) || { shift: 'off', role1: 'floor', role2: 'bar' };
      const curShift = r.shift || 'off';
      const curRole1 = r.role1 || 'floor';
      const curRole2 = r.role2 || (curRole1 === 'floor' ? 'cashier' : 'floor');

      const shiftSel = el('select', {
        'aria-label': 'Shift for ' + (u.name || u.username),
        onchange: e => {
          const ns = e.target.value; e.target.blur();
          saveRosterEntry(d, u, ns, ns === 'off' ? '' : curRole1, ns === 'full' ? curRole2 : '');
        }
      }, SHIFTS.map(s => el('option', { value: s.id, selected: curShift === s.id, text: s.label })));

      let roleControls = null;
      if (curShift === 'opening' || curShift === 'closing') {
        const r1Sel = el('select', {
          'aria-label': 'Role for ' + (u.name || u.username),
          onchange: e => { const nr = e.target.value; e.target.blur(); saveRosterEntry(d, u, curShift, nr, ''); }
        }, ROLES.map(ro => el('option', { value: ro.id, selected: curRole1 === ro.id, text: ro.label })));
        roleControls = el('div', { class: 'roster-controls is-single' },
          el('label', { class: 'f' }, 'Assigned role', r1Sel)
        );
      } else if (curShift === 'full') {
        const r1Sel = el('select', {
          'aria-label': 'Morning role for ' + (u.name || u.username),
          onchange: e => { const nr = e.target.value; e.target.blur(); saveRosterEntry(d, u, 'full', nr, curRole2); }
        }, ROLES.map(ro => el('option', { value: ro.id, selected: curRole1 === ro.id, text: ro.label })));
        const r2Sel = el('select', {
          'aria-label': '3pm role for ' + (u.name || u.username),
          onchange: e => { const nr = e.target.value; e.target.blur(); saveRosterEntry(d, u, 'full', curRole1, nr); }
        }, ROLES.map(ro => el('option', { value: ro.id, selected: curRole2 === ro.id, text: ro.label })));
        roleControls = el('div', { class: 'roster-controls' },
          el('label', { class: 'f' }, 'Morning (7am\u20133pm)', r1Sel),
          el('label', { class: 'f' }, 'Closing (3pm\u201312am)', r2Sel)
        );
      }

      kids.push(el('div', { class: 'roster-row' + (curShift === 'off' ? ' is-off' : '') },
        el('div', { class: 'roster-top' },
          el('div', { class: 'roster-who' },
            el('strong', { text: u.name || u.username || 'Staff' }),
            u.username ? el('span', { class: 'sub', text: '@' + u.username }) : null,
            u.role === 'supervisor' ? el('span', { class: 'staff-badge is-sup', text: 'Supervisor' }) : null
          ),
          el('span', { class: 'shift-pill' + (curShift === 'off' ? ' is-off' : ''), text: shiftObj(curShift).short })
        ),
        el('label', { class: 'f' }, 'Shift', shiftSel),
        roleControls
      ));
    }
  }
  wrap.replaceChildren(...kids);
}
function renderSupStaff() {
  const wrap = $('#staff-list');
  if (!wrap) return;
  const users = sortedUsers();
  if (!users.length) {
    wrap.replaceChildren(el('p', { class: 'sub', text: state.fresh.users ? 'No accounts listed yet.' : 'Loading staff accounts\u2026' }));
    return;
  }
  wrap.replaceChildren(...users.map(u => {
    const isMe = u.uid === state.uid;
    const isActive = u.active !== false;
    const isSup = u.role === 'supervisor';
    const actions = [];
    actions.push(el('button', {
      type: 'button', class: 'link', text: 'Rename',
      onclick: () => {
        const next = window.prompt('Display name for @' + (u.username || u.email), u.name || '');
        if (!next || !next.trim()) return;
        db.collection('users').doc(u.uid).update({ name: next.trim().slice(0, 30) })
          .then(() => { if (isMe) { state.name = next.trim().slice(0, 30); renderNav(); } toast('Name updated'); })
          .catch(() => toast('Could not rename account.'));
      }
    }));
    if (!isMe) {
      actions.push(el('button', {
        type: 'button', class: 'link', text: isSup ? 'Make staff' : 'Make supervisor',
        onclick: () => {
          db.collection('users').doc(u.uid).update({ role: isSup ? 'staff' : 'supervisor' })
            .then(() => toast('Updated role for ' + (u.name || u.username)))
            .catch(() => toast('Could not update role.'));
        }
      }));
      actions.push(armed(isActive ? 'Disable' : 'Enable', isActive ? 'Tap to disable' : 'Tap to enable', () => {
        db.collection('users').doc(u.uid).update({ active: !isActive })
          .then(() => toast((u.name || u.username) + (isActive ? ' disabled' : ' re-enabled')))
          .catch(() => toast('Could not update status.'));
      }, isActive ? 'link danger' : 'link restock'));
    }

    return el('div', { class: 'staff-row' + (!isActive ? ' is-disabled' : '') },
      el('div', { class: 'staff-top' },
        el('div', { class: 'staff-who' },
          el('strong', { text: u.name || u.username || 'Unnamed' }),
          isMe ? el('span', { class: 'proof-pill is-ok', text: 'You' }) : null,
          el('span', { class: 'staff-badge' + (isSup ? ' is-sup' : ''), text: isSup ? 'Supervisor' : 'Staff' }),
          !isActive ? el('span', { class: 'staff-badge is-off', text: 'Disabled' }) : null
        )
      ),
      el('p', { class: 'sub', text: 'Login: ' + (u.username ? '@' + u.username : u.email || '') }),
      el('div', { class: 'staff-actions' }, actions)
    );
  }), el('p', { class: 'sub', text: 'Tip: To reset a forgotten password or permanently delete an Auth login, open Firebase Console \u2192 Authentication \u2192 Users.' }));
}

function supTaskEntry(docDate, t, partialMode) {
  const x = state.doneMap.get(docDate + '_' + t.id) || {};
  const photos = getDonePhotos(x);
  const req = taskReqPhotos(t);
  let badge;
  if (partialMode) {
    badge = el('span', { class: 'proof-pill is-miss', text: photos.length + '/' + req + ' photos' });
  } else if (req > 0) {
    badge = el('span', { class: 'proof-pill is-ok', text: req === 1 ? 'Proof 1/1' : 'Proof ' + photos.length + '/' + req });
  } else if (photos.length > 0) {
    badge = el('span', { class: 'proof-pill is-ok', text: photos.length + (photos.length === 1 ? ' photo' : ' photos') });
  } else {
    badge = el('span', { class: 'proof-pill is-lock', text: 'No photo needed' });
  }

  return el('li', { class: 'sup-entry ' + (partialMode ? 'is-partial' : 'is-done') },
    el('div', { class: 'sup-entry-top' },
      el('span', { class: 'sup-entry-title', text: t.title }),
      badge
    ),
    el('div', { class: 'sup-entry-meta' },
      el('span', { text: (x.byName || 'Someone') + (x.at ? ' \u00b7 ' + fmtAt(x.at) : '') + ' \u00b7 ' + t.slot })
    ),
    photos.length ? buildThumbStrip(docDate, t, photos, false, 'sup-thumbs') : null
  );
}

function renderSup() {
  if (!state.isAdmin) return;
  const subBtns = document.querySelectorAll('#sup-subtabs .seg-btn');
  subBtns.forEach(b => b.setAttribute('aria-selected', String(b.dataset.sup === state.supTab)));
  for (const key of ['overview', 'roster', 'staff', 'tasks']) {
    const pane = $('#sup-pane-' + key);
    if (pane) pane.hidden = state.supTab !== key;
  }

  if (state.supTab === 'roster') { renderSupRoster(); return; }
  if (state.supTab === 'staff') { renderSupStaff(); return; }

  const d = state.supDate, T = state.today, minD = shift(T, -6), kids = [];
  kids.push(el('div', { class: 'datenav' },
    el('button', { type: 'button', class: 'btn ghost sq', 'aria-label': 'Previous day', disabled: d <= minD, onclick: () => { state.supDate = shift(d, -1); renderAll(); } }, '\u2039'),
    el('div', { class: 'dlabel' }, el('strong', { text: fmtDay(d) }), el('span', { class: 'sub', text: d === T ? 'Today' : 'Past day' })),
    el('button', { type: 'button', class: 'btn ghost sq', 'aria-label': 'Next day', disabled: d >= T, onclick: () => { state.supDate = shift(d, 1); renderAll(); } }, '\u203a')));

  for (const r of ROLES) {
    const ts = tasksFor(r.id), p = progress(r.id, d);
    const fin = ts.filter(t => isTaskDone(d, t));
    const partial = ts.filter(t => isTaskPartial(d, t));
    const open = ts.filter(t => !isTaskDone(d, t) && !isTaskPartial(d, t));
    const parts = [
      el('div', { class: 'head' },
        el('span', { class: 'dot', 'aria-hidden': 'true' }),
        el('strong', { text: r.label }),
        el('span', { class: 'cnt', text: p.total ? p.done + '/' + p.total + (partial.length ? ' (' + partial.length + ' partial)' : '') : 'No tasks' })
      ),
      p.total ? el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.round((p.done / p.total) * 100) + '%' })) : null
    ];

    if (!p.total) {
      parts.push(el('p', { class: 'sub', text: 'No tasks set for this role.' }));
    } else if (!open.length && !partial.length) {
      parts.push(el('p', { class: 'ok', text: 'All tasks done' }));
    }

    if (partial.length) {
      parts.push(el('div', {},
        el('p', { class: 'sub', style: 'color:var(--warn);font-weight:600', text: 'In progress \u2014 missing photos (' + partial.length + ')' }),
        el('ul', { class: 'sup-list' }, partial.map(t => supTaskEntry(d, t, true)))
      ));
    }
    if (fin.length) {
      parts.push(el('div', {},
        el('p', { class: 'sub', style: 'font-weight:600', text: 'Completed (' + fin.length + ')' }),
        el('ul', { class: 'sup-list' }, fin.map(t => supTaskEntry(d, t, false)))
      ));
    }
    if (open.length) {
      parts.push(el('div', {},
        el('p', { class: 'sub', text: 'Still to do (' + open.length + ')' }),
        el('ul', { class: 'plain' }, open.map(t => {
          const req = taskReqPhotos(t);
          return el('li', {},
            t.title, ' ',
            el('span', { class: 'meta', text: '\u00b7 ' + t.slot + (req > 0 ? ' \u00b7 ' + req + (req === 1 ? ' pic' : ' pics') : '') })
          );
        }))
      ));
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

  const presets = $('#tk-presets');
  if (presets) {
    if (!state.tasks.length && state.fresh.tasks) {
      presets.replaceChildren(el('button', { type: 'button', class: 'btn', text: 'Load Bayang checklist (30 tasks)', onclick: () => loadBayangChecklist(false) }));
    } else {
      presets.replaceChildren(armed('Replace with Bayang checklist (30 tasks)', 'Tap again to replace all tasks', () => loadBayangChecklist(true), 'btn ghost sm'));
    }
  }

  const lk = [];
  for (const r of ROLES) {
    const ts = tasksFor(r.id);
    lk.push(el('h3', { class: 'slot r-' + r.id, text: r.label + ' (' + ts.length + ')' }));
    if (!ts.length) { lk.push(el('p', { class: 'sub', text: 'No tasks yet.' })); continue; }
    lk.push(el('div', {}, ts.map(t => {
      const req = taskReqPhotos(t);
      const picSel = el('select', {
        class: 'trow-pics',
        'aria-label': 'Photos required for ' + t.title,
        onchange: e => {
          const val = Number(e.target.value) || 0;
          e.target.blur();
          db.collection('tasks').doc(t.id).update({ photosRequired: val })
            .then(() => toast('Set to ' + val + (val === 1 ? ' photo' : ' photos')))
            .catch(() => { toast('Could not update photo requirement.'); renderAll(); });
        }
      }, Array.from({ length: MAX_TASK_PHOTOS + 1 }, (_, i) =>
        el('option', { value: i, selected: req === i, text: i === 0 ? '0 pics' : i === 1 ? '1 pic' : i + ' pics' })
      ));
      return el('div', { class: 'trow' },
        el('span', { class: 't', text: t.title }),
        el('div', { class: 'trow-actions' },
          el('span', { class: 'tag', text: t.slot }),
          picSel,
          armed('Remove', 'Tap again', () => { db.collection('tasks').doc(t.id).delete().catch(() => toast('Could not remove that task. Try again.')); })
        )
      );
    })));
  }
  $('#sup-tasklist').replaceChildren(...lk);
}

/* ---------- menu, inbox, forms & events ---------- */
$('#menu-btn').addEventListener('click', () => setDrawer(!state.navOpen));
$('#nav-close').addEventListener('click', () => setDrawer(false));
$('#nav-backdrop').addEventListener('click', () => setDrawer(false));
$('#inbox-btn').addEventListener('click', () => setInbox(!state.inboxOpen));
$('#inbox-close').addEventListener('click', () => setInbox(false));
$('#inbox-backdrop').addEventListener('click', () => setInbox(false));
$('#inbox-read-all').addEventListener('click', markAllNotifsRead);
$('#inbox-post-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!state.isAdmin) return;
  const inp = $('#inbox-post-input');
  const text = inp.value.trim();
  if (!text) return;
  const btn = $('#inbox-post-btn');
  btn.disabled = true;
  try {
    await pushNotif({
      type: 'note',
      title: 'Note from ' + (state.name || 'Supervisor'),
      message: text
    });
    inp.value = '';
    toast('Note sent to team inbox');
  } catch (err) {
    toast('Could not send note.');
  } finally {
    btn.disabled = false;
  }
});

$('#quick-dash').addEventListener('click', () => setTab('dash'));
for (const t of ['dash', 'tasks', 'book', 'stock', 'breaks', 'sup']) {
  $('#nav-' + t).addEventListener('click', () => setTab(t));
}
document.querySelectorAll('#sup-subtabs .seg-btn').forEach(btn => {
  btn.addEventListener('click', () => setSupTab(btn.dataset.sup));
});

$('#staff-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#sf-err'); err.textContent = '';
  const name = $('#sf-name').value.trim();
  const rawUser = $('#sf-user').value.trim();
  const username = cleanUsername(rawUser);
  const pw = $('#sf-pw').value;
  const role = $('#sf-role').value === 'supervisor' ? 'supervisor' : 'staff';

  if (!name) { err.textContent = 'Enter a display name.'; return; }
  if (!username || username.length < 3) { err.textContent = 'Username must be at least 3 letters/numbers (no spaces).'; return; }
  if (state.users.some(u => cleanUsername(u.username) === username)) { err.textContent = 'That username is already used.'; return; }
  if (!pw || pw.length < 6) { err.textContent = 'Password must be at least 6 characters.'; return; }

  const email = userToEmail(username);
  const btn = $('#sf-submit');
  btn.disabled = true;
  let secApp = null;
  try {
    secApp = firebase.initializeApp(CFG.firebase, 'staff-creator-' + Date.now());
    const secAuth = secApp.auth();
    const cred = await secAuth.createUserWithEmailAndPassword(email, pw);
    const newUid = cred.user.uid;
    await db.collection('users').doc(newUid).set({
      uid: newUid,
      name: name.slice(0, 30),
      username,
      email,
      role,
      active: true,
      createdAt: new Date().toISOString()
    });
    await secAuth.signOut();
    $('#sf-name').value = '';
    $('#sf-user').value = '';
    $('#sf-pw').value = '';
    $('#sf-role').value = 'staff';
    toast('Account created for ' + name + ' (@' + username + ')');
  } catch (ex) {
    const code = ex && ex.code;
    if (code === 'auth/email-already-in-use') err.textContent = 'That username/email already exists in Firebase Authentication.';
    else if (code === 'auth/weak-password') err.textContent = 'Password is too weak (use at least 6 characters).';
    else if (code === 'auth/network-request-failed') err.textContent = 'No connection. Check your internet and try again.';
    else err.textContent = 'Error: ' + (code || (ex && ex.message) || ex);
  } finally {
    if (secApp) { try { await secApp.delete(); } catch (e2) {} }
    btn.disabled = false;
  }
});

$('#bk-form').addEventListener('submit', e => {
  e.preventDefault();
  const err = $('#bk-err'); err.textContent = '';
  const time = $('#bk-time').value, pax = parseInt($('#bk-pax').value, 10);
  const table = $('#bk-table').value.trim(), note = $('#bk-note').value.trim();
  if (!time) { err.textContent = 'Enter the booking time.'; return; }
  if (!(pax >= 1 && pax <= 99)) { err.textContent = 'Enter how many people (1 to 99).'; return; }
  const bDate = state.bookDate;
  const isEdit = !!state.editingId;
  const col = db.collection('bookings');
  const p = isEdit
    ? col.doc(state.editingId).update({ time, pax, table, note })
    : col.add({ date: bDate, time, pax, table, note, status: 'booked', byUid: state.uid, byName: state.name, at: new Date().toISOString() });
  p.then(() => {
    if (!isEdit) {
      pushNotif({
        type: 'booking',
        title: 'New booking: ' + fmtDay(bDate) + ' ' + fmtTime(time),
        message: pax + ' pax' + (table ? ' \u00b7 Table ' + table : '') + (note ? ' \u00b7 ' + note : ''),
        targetTab: 'book',
        targetDate: bDate
      });
    }
  }).catch(() => toast('Could not save the booking. Check your connection and try again.'));
  toast(isEdit ? 'Booking updated' : 'Booking added');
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
  const isEdit = !!state.editingStockId;
  const payload = { name, station, status, note, byUid: state.uid, byName: state.name, at: new Date().toISOString() };
  const col = db.collection('stock86');
  const p = isEdit ? col.doc(state.editingStockId).update(payload) : col.add(payload);
  p.then(() => {
    if (!isEdit) {
      pushNotif({
        type: 'stock',
        title: name + (status === 'out' ? ' is 86 / Out' : ' is running low'),
        message: stationObj(station).label + (note ? ' \u00b7 ' + note : ''),
        targetTab: 'stock'
      });
    }
  }).catch(() => toast('Could not save that item. Check Firestore rules and your connection.'));
  toast(isEdit ? 'Item updated' : name + (status === 'out' ? ' marked 86' : ' marked Low'));
  state.editingStockId = null; state.stFormOpen = false; clearStockForm(); renderAll();
});

$('#tk-role').replaceChildren(...ROLES.map(r => el('option', { value: r.id, text: r.label })));
$('#tk-slot').replaceChildren(...SLOTS.map(s => el('option', { value: s, text: s })));
$('#tk-photos').replaceChildren(...Array.from({ length: MAX_TASK_PHOTOS + 1 }, (_, i) =>
  el('option', { value: i, selected: i === 1, text: i === 0 ? '0 \u2014 No photo needed' : i === 1 ? '1 photo' : i + ' photos' })
));
$('#tk-form').addEventListener('submit', e => {
  e.preventDefault();
  const err = $('#tk-err'); err.textContent = '';
  const title = $('#tk-title').value.trim();
  const photosRequired = Number($('#tk-photos').value) || 0;
  if (!title) { err.textContent = 'Write the task first.'; return; }
  db.collection('tasks').add({
    role: $('#tk-role').value,
    slot: $('#tk-slot').value,
    title,
    photosRequired,
    order: Date.now()
  }).catch(() => { err.textContent = 'Could not add the task. Only supervisors can change the task list.'; });
  $('#tk-title').value = '';
  toast('Task added');
});
$('#clear-old').addEventListener('click', async () => {
  const msg = $('#clear-msg'), btn = $('#clear-old'), cutoff = shift(state.today, -30);
  btn.disabled = true; msg.textContent = 'Clearing\u2026';
  let n = 0;
  try {
    for (const c of ['done', 'proofs', 'breaks', 'breakProofs', 'bookings', 'rosters', 'notifications']) {
      for (let round = 0; round < 6; round++) {
        const snap = await db.collection(c).where('date', '<', cutoff).limit(400).get();
        if (!snap.size) break;
        const batch = db.batch();
        snap.docs.forEach(d => { batch.delete(d.ref); n++; });
        await batch.commit();
        if (snap.size < 400) break;
      }
    }
    msg.textContent = n ? 'Cleared ' + n + ' old records.' : 'Nothing older than 30 days to clear.';
  } catch (e) {
    msg.textContent = 'Something went wrong after clearing ' + n + ' records. Run it again to continue.';
  } finally { btn.disabled = false; }
});

/* ---------- photo viewer & camera events ---------- */
$('#pm-close').addEventListener('click', closePhoto);
$('#photo-modal').addEventListener('click', e => { if (e.target === e.currentTarget) closePhoto(); });
$('#pm-prev').addEventListener('click', () => {
  if (!activePhoto || activePhoto.type !== 'task') return;
  activePhoto.index = Math.max(0, (activePhoto.index || 0) - 1);
  renderPhotoViewer();
});
$('#pm-next').addEventListener('click', () => {
  if (!activePhoto || activePhoto.type !== 'task') return;
  const maxIdx = Math.max(0, getDonePhotos(state.doneMap.get(activePhoto.docId)).length - 1);
  activePhoto.index = Math.min(maxIdx, (activePhoto.index || 0) + 1);
  renderPhotoViewer();
});
$('#pm-add').addEventListener('click', () => {
  if (!activePhoto || activePhoto.type !== 'task') return;
  const { task, date, index } = activePhoto;
  $('#photo-modal').hidden = true;
  openTaskCam(task, date, { mode: 'add', reopenViewer: { task, date, index } });
});
$('#pm-replace').addEventListener('click', () => {
  if (!activePhoto || activePhoto.type !== 'task') return;
  const { task, date, index } = activePhoto;
  $('#photo-modal').hidden = true;
  openTaskCam(task, date, { mode: 'replace', replaceIndex: index, reopenViewer: { task, date, index } });
});
$('#pm-remove').addEventListener('click', async () => {
  if (!activePhoto || activePhoto.type !== 'task') return;
  const { docId, task: t, index } = activePhoto;
  const d = state.doneMap.get(docId);
  if (d && !canEditDone(d)) { toast('Only the owner or supervisor can remove this photo.'); return; }
  const photos = getDonePhotos(d);
  if (!photos.length || index < 0 || index >= photos.length) return;
  const req = taskReqPhotos(t);
  const willUncomplete = req > 0 && (photos.length - 1) < req;
  const msg = willUncomplete
    ? 'Remove this photo? The task will drop to ' + (photos.length - 1) + '/' + req + ' and no longer count as done.'
    : 'Remove photo ' + (index + 1) + ' of ' + photos.length + '?';
  if (!window.confirm(msg)) return;

  try {
    const target = photos[index];
    const pid = proofDocId(docId, target);
    const remaining = photos.filter((_, i) => i !== index);
    const batch = db.batch();
    batch.delete(db.collection('proofs').doc(pid));
    if (!remaining.length) {
      if (req > 0) batch.delete(db.collection('done').doc(docId));
      else batch.update(db.collection('done').doc(docId), { photos: [], hasPhoto: false });
    } else {
      batch.update(db.collection('done').doc(docId), {
        photos: remaining,
        hasPhoto: true,
        completed: req === 0 ? true : (remaining.length >= req)
      });
    }
    await batch.commit();
    proofCache.delete(pid);
    if (!remaining.length) {
      if (req > 0) state.doneMap.delete(docId);
      else state.doneMap.set(docId, Object.assign({}, d, { photos: [], hasPhoto: false }));
      closePhoto();
    } else {
      state.doneMap.set(docId, Object.assign({}, d, {
        photos: remaining,
        hasPhoto: true,
        completed: req === 0 ? true : (remaining.length >= req)
      }));
      activePhoto.index = Math.min(index, remaining.length - 1);
      renderPhotoViewer();
    }
    toast('Photo removed');
    renderAll();
  } catch (e) {
    toast('Could not remove photo. Check your permissions and connection.');
  }
});

$('#cam-close').addEventListener('click', closeCam);
$('#cam-modal').addEventListener('click', e => { if (e.target === e.currentTarget) closeCam(); });
$('#cam-snap').addEventListener('click', captureCamFrame);
$('#cam-retake').addEventListener('click', showLiveFeedOrStart);
$('#cam-use').addEventListener('click', confirmCamPhoto);

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (camContext) closeCam();
  else if (activePhoto) closePhoto();
  else if (state.inboxOpen) setInbox(false);
  else if (state.navOpen) setDrawer(false);
});

/* ---------- live data ---------- */
function allFresh() {
  return state.fresh.tasks && state.fresh.done && state.fresh.bookings && state.fresh.stock86 && state.fresh.breaks && state.fresh.users && state.fresh.rosters && state.fresh.notifications;
}
function mark(k, snap) {
  if (!snap.metadata.fromCache) state.fresh[k] = true;
  if (allFresh()) {
    clearTimeout(slowTimer); clearNotice('slow'); clearNotice('data');
    hideSplash();
  }
}
function unsubscribe() { unsubs.forEach(f => f()); unsubs = []; clearTimeout(slowTimer); }
function subscribe() {
  unsubscribe();
  state.fresh = { tasks: false, done: false, bookings: false, stock86: false, breaks: false, users: false, rosters: false, notifications: false };
  slowTimer = setTimeout(() => {
    if (!allFresh()) {
      setNotice('slow', 'Still waiting for the latest data. What you see may be out of date.');
    }
  }, 10000);
  const err = () => setNotice('data', 'Could not load the shared data. Check your connection, Firestore rules, or sign out and in again.');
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
  unsubs.push(db.collection('notifications').where('date', '>=', shift(state.today, -6)).onSnapshot(snap => {
    state.notifications = snap.docs.map(d => Object.assign({ id: d.id }, d.data())); mark('notifications', snap); renderAll();
  }, () => {
    // Do not block the whole app if notifications rules haven't been published yet
    state.fresh.notifications = true;
    renderAll();
  }));
  unsubs.push(db.collection('users').onSnapshot(snap => {
    state.users = snap.docs.map(d => Object.assign({ uid: d.id }, d.data()));
    const me = state.users.find(u => u.uid === state.uid);
    if (me) {
      if (me.active === false && !isConfigAdminEmail(state.user && state.user.email)) {
        toast('Your account has been disabled.');
        auth.signOut();
        return;
      }
      state.profile = me;
      state.name = me.name || state.name;
      state.username = me.username || state.username;
      state.isAdmin = me.role === 'supervisor' || isConfigAdminEmail(state.user && state.user.email);
    }
    mark('users', snap); renderAll();
  }, err));
  unsubs.push(db.collection('rosters').where('date', '>=', shift(state.today, -6)).onSnapshot(snap => {
    state.rosters = new Map(snap.docs.map(d => [d.id, d.data()])); mark('rosters', snap); renderAll();
  }, err));
}
function checkDay() {
  if (!state.user) return;
  const n = ymd(new Date());
  if (n === state.today) {
    syncAssignedRole(true);
    return;
  }
  const old = state.today;
  if (state.supDate === old) state.supDate = n;
  if (state.rosterDate === old) state.rosterDate = n;
  if (state.bookDate === old) state.bookDate = n;
  if (state.breakDate === old) state.breakDate = n;
  state.manualRolePick = false;
  state.lastAutoSlot = '';
  state.showAllRoles = false;
  state.today = n;
  subscribe(); renderAll();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    checkDay();
    if (camContext && !camCaptured) showLiveFeedOrStart();
  }
});
window.addEventListener('focus', checkDay);
setInterval(() => {
  if (!state.user || document.hidden) return;
  checkDay();
  renderNav();
  renderDash();
  if (state.tab === 'tasks') renderTasks();
  if (state.tab === 'breaks') renderBreaks();
  if (state.inboxOpen) renderInbox();
}, 30000);

/* ---------- sign in ---------- */
function showLogin(msg) {
  setDrawer(false);
  setInbox(false);
  $('#app').hidden = true; $('#login').hidden = false;
  $('#lg-user').value = store.get('cafe-last-user') || '';
  $('#lg-err').textContent = msg || '';
}
function showApp() {
  $('#login').hidden = true; $('#app').hidden = false;
  state.today = ymd(new Date());
  state.tab = 'dash';
  state.manualRolePick = false;
  state.lastAutoSlot = '';
  state.showAllRoles = false;
  renderAll(); subscribe();
}
function loginError(code) {
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-login-credentials'].includes(code)) return 'Username or password is incorrect.';
  if (code === 'auth/invalid-email') return 'Enter a valid username or email.';
  if (code === 'auth/network-request-failed') return 'No connection. Check your internet and try again.';
  if (code === 'auth/too-many-requests') return 'Too many tries. Wait a few minutes and try again.';
  if (code === 'auth/operation-not-allowed') return 'Email and password sign-in is switched off in Firebase.';
  return 'Could not sign in. Try again.';
}
$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#lg-err'); err.textContent = '';
  const rawUser = $('#lg-user').value.trim();
  const pw = $('#lg-pw').value;
  if (!rawUser) { err.textContent = 'Enter your username or email.'; return; }
  if (!pw) { err.textContent = 'Enter your password.'; return; }
  const email = userToEmail(rawUser);
  if (!email) { err.textContent = 'Enter a valid username or email.'; return; }
  const btn = $('#lg-btn'); btn.disabled = true;
  try {
    store.set('cafe-last-user', rawUser);
    await auth.signInWithEmailAndPassword(email, pw);
    $('#lg-pw').value = '';
  } catch (ex) {
    err.textContent = loginError(ex && ex.code);
  } finally { btn.disabled = false; }
});
$('#signout').addEventListener('click', () => { setDrawer(false); setInbox(false); auth.signOut(); });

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
  const cafeTitle = CFG.cafeName || 'Bayang Crew';
  if ($('#login-title')) $('#login-title').textContent = cafeTitle;
  if ($('#splash-title')) $('#splash-title').textContent = cafeTitle;
  const fb = CFG.firebase || {};
  if (!window.firebase || !fb.apiKey || /^PASTE/.test(fb.apiKey)) {
    showLogin('');
    $('#setup-msg').hidden = false;
    $('#login-form').hidden = true;
    hideSplash();
    return;
  }
  setSplashStatus('Checking account\u2026');
  firebase.initializeApp(fb);
  auth = firebase.auth();
  db = firebase.firestore();
  db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
  auth.onAuthStateChanged(async user => {
    if (signingInCheck) return;
    if (!user) {
      unsubscribe();
      state.user = null; state.uid = ''; state.name = ''; state.username = ''; state.isAdmin = false; state.profile = null;
      state.tasks = []; state.bookings = []; state.doneMap = new Map(); state.stock86 = []; state.breaks = []; state.notifications = [];
      state.users = []; state.rosters = new Map();
      proofCache.clear(); closePhoto(); closeCam();
      showLogin('');
      hideSplash();
      return;
    }
    signingInCheck = true;
    try {
      setSplashStatus('Loading shift board\u2026');
      const cfgAdmin = isConfigAdminEmail(user.email);
      const userRef = db.collection('users').doc(user.uid);
      let snap = await userRef.get();
      if (!snap.exists) {
        if (cfgAdmin) {
          const fallbackName = store.get('cafe-name') || 'Supervisor';
          const fallbackUser = cleanUsername((user.email || '').split('@')[0]) || 'supervisor';
          const profile = {
            uid: user.uid,
            name: fallbackName,
            username: fallbackUser,
            email: (user.email || '').toLowerCase(),
            role: 'supervisor',
            active: true,
            createdAt: new Date().toISOString()
          };
          await userRef.set(profile);
          state.profile = profile;
        } else {
          await auth.signOut();
          showLogin('Account profile not found. Ask your supervisor to create your account in Supervisor \u2192 Staff.');
          hideSplash();
          return;
        }
      } else {
        state.profile = Object.assign({ uid: user.uid }, snap.data());
        if (state.profile.active === false && !cfgAdmin) {
          await auth.signOut();
          showLogin('This account has been disabled. Contact your supervisor.');
          hideSplash();
          return;
        }
      }
      state.user = user;
      state.uid = user.uid;
      state.name = state.profile.name || state.profile.username || (cfgAdmin ? 'Supervisor' : 'Staff');
      state.username = state.profile.username || cleanUsername((user.email || '').split('@')[0]);
      state.isAdmin = state.profile.role === 'supervisor' || cfgAdmin;
      store.set('cafe-name', state.name);
      showApp();
      // Reveal dashboard quickly even if offline/slow cache sync takes longer
      setTimeout(hideSplash, 1100);
    } catch (e) {
      await auth.signOut().catch(() => {});
      showLogin('Could not load your account profile. Make sure updated Firestore rules are published.');
      hideSplash();
    } finally {
      signingInCheck = false;
    }
  });
}
init();
})();
