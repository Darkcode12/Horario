/* ══════════════════════════════════════════════════════
   HORARIO PWA — app.js
   ══════════════════════════════════════════════════════ */
'use strict';

/* ─────────────────── CONSTANTS ─────────────────── */
const PRESET_COLORS = [
  '#6c63ff','#ff6584','#43e97b','#f7971e','#00c6fb',
  '#f953c6','#96fbc4','#f5af19','#4facfe','#fa709a'
];

const DOW_NAMES = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
const DOW_FULL  = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];

/* ─────────────────── DATE HELPERS (America/Tijuana) ─────────────────── */

function nowBC() {
  // Use Intl to get the correct local time in Tijuana/Baja California,
  // which observes US Pacific DST (UTC-8 winter, UTC-7 summer).
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Tijuana',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = type => parts.find(p => p.type === type).value;
  // Build a plain object with the local BC time components
  return {
    year:    parseInt(get('year')),
    month:   parseInt(get('month')),
    day:     parseInt(get('day')),
    hours:   parseInt(get('hour')),
    minutes: parseInt(get('minute')),
    seconds: parseInt(get('second')),
    // JS day-of-week via a Date constructed in BC local time
    dow: (new Date(`${get('year')}-${get('month')}-${get('day')}T00:00:00`).getDay() + 6) % 7,
  };
}

function today() {
  const t = nowBC();
  return `${t.year}-${String(t.month).padStart(2,'0')}-${String(t.day).padStart(2,'0')}`;
}

function todayDow() {
  return nowBC().dow;
}

function dateToYMD(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function ymdToDate(ymd) {
  const [y,m,d] = ymd.split('-').map(Number);
  return new Date(y, m-1, d);
}
function addDays(ymd, n) {
  const d = ymdToDate(ymd);
  d.setDate(d.getDate() + n);
  return dateToYMD(d);
}

function fmt12(hhmm) {
  let [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2,'0')} ${ampm}`;
}

function timeToMinutes(hhmm) {
  const [h,m] = hhmm.split(':').map(Number);
  return h*60 + m;
}

function nowHHMM() {
  const t = nowBC();
  return `${String(t.hours).padStart(2,'0')}:${String(t.minutes).padStart(2,'0')}`;
}

function minutesToHHMM(min) {
  return `${String(Math.floor(min/60)).padStart(2,'0')}:${String(min%60).padStart(2,'0')}`;
}

/* ─────────────────── STATE ─────────────────── */
let state = {
  view: 'week',
  anchorDow: todayDow(),  // 0-6 (lunes=0), used in day view
  classes: [],
  settings: {
    theme: 'dark',
    accent: '#6c63ff',
    rangeStart: '07:00',
    rangeEnd: '21:00',
    appName: 'Horario',
  },
  editingId: null,
};

/* ─────────────────── INDEXED DB ─────────────────── */
let db;
const DB_NAME = 'horarioDB';
const DB_VER  = 1;

function openDB() {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = e => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains('classes'))
        d.createObjectStore('classes', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('settings'))
        d.createObjectStore('settings', { keyPath: 'key' });
    };
    req.onsuccess = e => { db = e.target.result; res(db); };
    req.onerror   = e => rej(e);
  });
}

async function loadFromDB() {
  const classes  = await getAllFromStore('classes');
  const settingsRows = await getAllFromStore('settings');
  state.classes  = classes;
  settingsRows.forEach(r => { state.settings[r.key] = r.value; });
}

function getAllFromStore(storeName) {
  return new Promise((res, rej) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => res(req.result);
    req.onerror   = () => rej(req.error);
  });
}

function saveClass(cls) {
  return new Promise((res, rej) => {
    const tx = db.transaction('classes', 'readwrite');
    tx.objectStore('classes').put(cls);
    tx.oncomplete = res; tx.onerror = rej;
  });
}

function deleteClass(id) {
  return new Promise((res, rej) => {
    const tx = db.transaction('classes', 'readwrite');
    tx.objectStore('classes').delete(id);
    tx.oncomplete = res; tx.onerror = rej;
  });
}

function saveSetting(key, value) {
  state.settings[key] = value;
  return new Promise((res, rej) => {
    const tx = db.transaction('settings', 'readwrite');
    tx.objectStore('settings').put({ key, value });
    tx.oncomplete = res; tx.onerror = rej;
  });
}

/* ─────────────────── THEMING ─────────────────── */
function applyTheme(theme) {
  document.body.className = `theme-${theme}`;
  const meta = document.getElementById('theme-meta');
  meta.content = theme === 'dark' ? '#0f0f12' : '#f4f4f8';
}

function applyAccent(color) {
  document.documentElement.style.setProperty('--accent', color);
  // Compute glow
  const r = parseInt(color.slice(1,3),16);
  const g = parseInt(color.slice(3,5),16);
  const b = parseInt(color.slice(5,7),16);
  document.documentElement.style.setProperty('--accent-glow', `rgba(${r},${g},${b},.35)`);
}

/* ─────────────────── SCHEDULE RENDERING ─────────────────── */

// In week view: always show all 7 days (0-6, Mon-Sun) — schedule is recurring.
// In day view: state.anchorDow (0-6) is the selected day.
function getVisibleDows() {
  if (state.view === 'week') return [0,1,2,3,4,5,6];
  return [state.anchorDow];
}

function buildDateNav() {
  const labelsEl   = document.getElementById('date-labels');
  const prevBtn    = document.getElementById('prev-btn');
  const nextBtn    = document.getElementById('next-btn');
  const todayBtn   = document.getElementById('today-btn');
  labelsEl.innerHTML = '';

  const todayDowVal = todayDow();

  if (state.view === 'week') {
    // Hide navigation arrows and today btn — week is always the full fixed week
    prevBtn.style.visibility  = 'hidden';
    nextBtn.style.visibility  = 'hidden';
    todayBtn.style.visibility = 'hidden';

    DOW_NAMES.forEach((name, dow) => {
      const el = document.createElement('div');
      el.className = 'date-label';
      if (dow === todayDowVal) el.classList.add('today');
      el.innerHTML = `<span class="dl-dow">${name}</span>`;
      // clicking a day in week view switches to day view for that day
      el.addEventListener('click', () => {
        state.view     = 'day';
        state.anchorDow = dow;
        document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
        document.querySelector('.nav-item[data-view="day"]').classList.add('active');
        renderAll();
      });
      labelsEl.appendChild(el);
    });

  } else {
    // Day view: show all 7 days as tabs, highlight selected
    prevBtn.style.visibility  = 'visible';
    nextBtn.style.visibility  = 'visible';
    todayBtn.style.visibility = 'visible';

    DOW_NAMES.forEach((name, dow) => {
      const el = document.createElement('div');
      el.className = 'date-label';
      if (dow === todayDowVal)    el.classList.add('today');
      if (dow === state.anchorDow) el.classList.add('selected');
      el.innerHTML = `<span class="dl-dow">${name}</span>`;
      el.addEventListener('click', () => {
        state.anchorDow = dow;
        renderAll();
      });
      labelsEl.appendChild(el);
    });
  }
}

let scheduleHeight = 0;

function buildSchedule() {
  const dows = getVisibleDows();
  const { rangeStart, rangeEnd } = state.settings;
  const startMin = timeToMinutes(rangeStart);
  const endMin   = timeToMinutes(rangeEnd);
  const totalMin = endMin - startMin;

  const PX_PER_MIN = 3.2;
  scheduleHeight   = totalMin * PX_PER_MIN;

  const timeCol      = document.getElementById('time-col');
  const daysGrid     = document.getElementById('days-grid');
  timeCol.innerHTML  = '';
  daysGrid.innerHTML = '';

  // Time labels inner container
  const timeInner = document.createElement('div');
  timeInner.className = 'time-col-inner';
  timeInner.style.height = scheduleHeight + 'px';
  timeCol.appendChild(timeInner);

  for (let m = 0; m <= totalMin; m += 60) {
    const hhmm = minutesToHHMM(startMin + m);
    const label = document.createElement('div');
    label.className = 'time-slot-label';
    label.style.top = (m * PX_PER_MIN) + 'px';
    label.textContent = fmt12(hhmm);
    timeInner.appendChild(label);
  }

  const todayDowVal = todayDow();
  const nowMin      = timeToMinutes(nowHHMM());

  dows.forEach(dow => {
    const dayCol = document.createElement('div');
    dayCol.className = 'day-col';
    dayCol.style.minHeight = scheduleHeight + 'px';

    // Hour/half-hour lines
    for (let m = 0; m <= totalMin; m += 30) {
      const line = document.createElement('div');
      line.className = 'hour-line' + (m % 60 !== 0 ? ' half' : '');
      line.style.top = (m * PX_PER_MIN) + 'px';
      dayCol.appendChild(line);
    }

    // Now line — only on today's column
    if (dow === todayDowVal && nowMin >= startMin && nowMin <= endMin) {
      const nowLine = document.createElement('div');
      nowLine.className = 'now-line';
      nowLine.style.top = ((nowMin - startMin) * PX_PER_MIN) + 'px';
      nowLine.id = 'now-line-dow' + dow;
      dayCol.appendChild(nowLine);
    }

    // Classes for this dow
    const dayClasses = state.classes.filter(c => c.days.includes(dow));
    if (dayClasses.length === 0 && state.view === 'day') {
      const es = document.createElement('div');
      es.className = 'empty-state';
      es.innerHTML = `<span class="es-icon">📭</span><p>Sin clases para este día</p>`;
      dayCol.appendChild(es);
    }

    dayClasses.forEach(cls => {
      const csMin = timeToMinutes(cls.start);
      const ceMin = timeToMinutes(cls.end);
      if (ceMin <= startMin || csMin >= endMin) return;

      const clampedStart = Math.max(csMin, startMin);
      const clampedEnd   = Math.min(ceMin, endMin);
      const top    = (clampedStart - startMin) * PX_PER_MIN;
      const height = Math.max((clampedEnd - clampedStart) * PX_PER_MIN - 2, 24);

      // Highlight if this is today's column AND time is now within class
      const isCurrent = dow === todayDowVal && nowMin >= csMin && nowMin < ceMin;

      const card = document.createElement('div');
      card.className = 'class-card' + (isCurrent ? ' is-current' : '');
      card.style.cssText = `top:${top}px; height:${height}px; background:${cls.color}dd;`;
      card.innerHTML = `
        <div class="card-time">${fmt12(cls.start)} – ${fmt12(cls.end)}</div>
        <div class="card-subject">${escHtml(cls.subject)}</div>
        <div class="card-room">${escHtml(cls.room)}</div>
      `;
      card.addEventListener('click', () => openDetail(cls));
      dayCol.appendChild(card);
    });

    daysGrid.appendChild(dayCol);
  });

  // Sync scroll
  daysGrid.addEventListener('scroll', () => {
    timeInner.style.transform = `translateY(-${daysGrid.scrollTop}px)`;
  }, { passive: true });

  requestAnimationFrame(() => scrollToStart(startMin, PX_PER_MIN));
}

function scrollToStart(startMin, PXperMin) {
  const nowMin = timeToMinutes(nowHHMM());
  const grid   = document.getElementById('days-grid');
  const targetMin = Math.max(nowMin - 60, startMin);
  grid.scrollTop = Math.max((targetMin - startMin) * PXperMin - 40, 0);
}

function renderAll() {
  buildDateNav();
  buildSchedule();
}

/* ─────────────────── NOW LINE AUTO-UPDATE ─────────────────── */
setInterval(() => {
  const { rangeStart, rangeEnd } = state.settings;
  const startMin    = timeToMinutes(rangeStart);
  const endMin      = timeToMinutes(rangeEnd);
  const PX_PER_MIN  = 3.2;
  const nowMin      = timeToMinutes(nowHHMM());
  const todayDowVal = todayDow();

  const nowLine = document.getElementById('now-line-dow' + todayDowVal);
  if (nowLine && nowMin >= startMin && nowMin <= endMin) {
    nowLine.style.top = ((nowMin - startMin) * PX_PER_MIN) + 'px';
  }
}, 30000);

/* ─────────────────── FORM MODAL ─────────────────── */
function openAddModal(prefillDow) {
  state.editingId = null;
  document.getElementById('modal-title').textContent = 'Nueva clase';
  document.getElementById('delete-btn').classList.add('hidden');
  document.getElementById('f-subject').value = '';
  document.getElementById('f-start').value   = '08:00';
  document.getElementById('f-end').value     = '09:30';
  document.getElementById('f-room').value    = '';
  document.getElementById('f-desc').value    = '';
  document.getElementById('f-color').value   = PRESET_COLORS[0];
  selectPresetColor(PRESET_COLORS[0]);

  document.querySelectorAll('.day-tag').forEach(btn => {
    const d = parseInt(btn.dataset.day);
    if (prefillDow !== undefined) {
      btn.classList.toggle('selected', d === prefillDow);
    } else {
      btn.classList.remove('selected');
    }
  });

  document.getElementById('class-modal').classList.remove('hidden');
  document.getElementById('f-subject').focus();
}

function openEditModal(cls) {
  state.editingId = cls.id;
  document.getElementById('modal-title').textContent = 'Editar clase';
  document.getElementById('delete-btn').classList.remove('hidden');
  document.getElementById('f-subject').value = cls.subject;
  document.getElementById('f-start').value   = cls.start;
  document.getElementById('f-end').value     = cls.end;
  document.getElementById('f-room').value    = cls.room;
  document.getElementById('f-desc').value    = cls.desc || '';
  document.getElementById('f-color').value   = cls.color;
  selectPresetColor(cls.color);

  document.querySelectorAll('.day-tag').forEach(btn => {
    btn.classList.toggle('selected', cls.days.includes(parseInt(btn.dataset.day)));
  });

  document.getElementById('class-modal').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('class-modal').classList.add('hidden');
}

async function saveClassFromForm() {
  const subject = document.getElementById('f-subject').value.trim();
  const start   = document.getElementById('f-start').value;
  const end     = document.getElementById('f-end').value;
  const room    = document.getElementById('f-room').value.trim();
  const desc    = document.getElementById('f-desc').value.trim();
  const color   = document.getElementById('f-color').value;
  const days    = [...document.querySelectorAll('.day-tag.selected')].map(b => parseInt(b.dataset.day));

  if (!subject || !start || !end || !room || days.length === 0) {
    shake(document.querySelector('.modal-box'));
    return;
  }
  if (timeToMinutes(end) <= timeToMinutes(start)) {
    shake(document.getElementById('f-end'));
    return;
  }

  const cls = {
    id: state.editingId || crypto.randomUUID(),
    subject, start, end, room, desc, color, days
  };

  await saveClass(cls);
  if (state.editingId) {
    state.classes = state.classes.map(c => c.id === cls.id ? cls : c);
  } else {
    state.classes.push(cls);
  }
  closeModal();
  renderAll();
}

async function deleteCurrentClass() {
  if (!state.editingId) return;
  if (!confirm('¿Eliminar esta clase?')) return;
  await deleteClass(state.editingId);
  state.classes = state.classes.filter(c => c.id !== state.editingId);
  closeModal();
  renderAll();
}

/* ─────────────────── DETAIL MODAL ─────────────────── */
let detailCurrentCls = null;

function openDetail(cls) {
  detailCurrentCls = cls;
  document.getElementById('detail-color-bar').style.background = cls.color;
  document.getElementById('detail-subject').textContent = cls.subject;
  document.getElementById('detail-time').textContent = `${fmt12(cls.start)} – ${fmt12(cls.end)}`;
  document.getElementById('detail-room').textContent  = cls.room;
  const descRow = document.getElementById('detail-desc-row');
  if (cls.desc) {
    document.getElementById('detail-desc').textContent = cls.desc;
    descRow.style.display = 'flex';
  } else {
    descRow.style.display = 'none';
  }
  document.getElementById('detail-modal').classList.remove('hidden');
}

/* ─────────────────── PRESET COLORS UI ─────────────────── */
function buildPresetColors() {
  const container = document.getElementById('preset-colors');
  PRESET_COLORS.forEach(c => {
    const dot = document.createElement('div');
    dot.className = 'color-dot';
    dot.style.background = c;
    dot.dataset.color = c;
    dot.addEventListener('click', () => {
      document.getElementById('f-color').value = c;
      selectPresetColor(c);
    });
    container.appendChild(dot);
  });
}

function selectPresetColor(color) {
  document.querySelectorAll('.color-dot').forEach(dot => {
    dot.classList.toggle('selected', dot.dataset.color === color);
  });
}

/* ─────────────────── SIDEBAR ─────────────────── */
function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-overlay').classList.add('show');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('show');
}

/* ─────────────────── EXPORT / IMPORT ─────────────────── */
function exportBackup() {
  const data = { classes: state.classes, settings: state.settings };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = `horario-backup-${today()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function importBackup(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!Array.isArray(data.classes)) throw new Error('Formato inválido');

    // Clear existing
    const tx = db.transaction(['classes','settings'], 'readwrite');
    await clearStore(tx, 'classes');
    await clearStore(tx, 'settings');
    await tx.done?.catch(()=>{});

    for (const cls of data.classes) await saveClass(cls);
    if (data.settings) {
      for (const [key, value] of Object.entries(data.settings)) {
        await saveSetting(key, value);
      }
    }

    state.classes  = data.classes;
    state.settings = { ...state.settings, ...(data.settings || {}) };
    applyTheme(state.settings.theme);
    applyAccent(state.settings.accent);
    document.getElementById('app-name-input').value  = state.settings.appName || 'Horario';
    document.getElementById('header-title').textContent = state.settings.appName || 'Horario';
    document.getElementById('accent-color-input').value = state.settings.accent || '#6c63ff';
    document.getElementById('range-start').value = state.settings.rangeStart || '07:00';
    document.getElementById('range-end').value   = state.settings.rangeEnd   || '21:00';
    renderAll();
    alert('Backup importado correctamente.');
  } catch(e) {
    alert('Error al importar: ' + e.message);
  }
}

function clearStore(tx, storeName) {
  return new Promise((res, rej) => {
    const req = tx.objectStore(storeName).clear();
    req.onsuccess = res; req.onerror = rej;
  });
}

/* ─────────────────── UTILS ─────────────────── */
function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function shake(el) {
  el.style.animation = 'none';
  el.offsetHeight; // reflow
  el.style.animation = 'shake .3s ease';
  const style = document.createElement('style');
  if (!document.getElementById('shake-style')) {
    style.id = 'shake-style';
    style.textContent = `@keyframes shake { 0%,100%{transform:translateX(0)} 25%{transform:translateX(-6px)} 75%{transform:translateX(6px)} }`;
    document.head.appendChild(style);
  }
  setTimeout(() => el.style.animation = '', 400);
}

/* ─────────────────── BOOT ─────────────────── */
async function boot() {
  await openDB();
  await loadFromDB();

  // Apply saved settings
  applyTheme(state.settings.theme || 'dark');
  applyAccent(state.settings.accent || '#6c63ff');

  const savedName = state.settings.appName || 'Horario';
  document.getElementById('app-name-input').value     = savedName;
  document.getElementById('header-title').textContent = savedName;
  document.getElementById('splash-name').textContent  = savedName;
  document.getElementById('accent-color-input').value = state.settings.accent || '#6c63ff';
  document.getElementById('range-start').value = state.settings.rangeStart || '07:00';
  document.getElementById('range-end').value   = state.settings.rangeEnd   || '21:00';

  // Theme toggle buttons
  const isDark = (state.settings.theme || 'dark') === 'dark';
  document.getElementById('theme-dark-btn').classList.toggle('active', isDark);
  document.getElementById('theme-light-btn').classList.toggle('active', !isDark);

  buildPresetColors();
  renderAll();

  // Hide splash
  setTimeout(() => {
    document.getElementById('splash').classList.add('hidden');
  }, 800);

  attachEvents();
}

function attachEvents() {
  // Sidebar
  document.getElementById('menu-btn').addEventListener('click', openSidebar);
  document.getElementById('sidebar-close').addEventListener('click', closeSidebar);
  document.getElementById('sidebar-overlay').addEventListener('click', closeSidebar);

  // View toggle
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      if (state.view === 'day') state.anchorDow = todayDow();
      closeSidebar();
      renderAll();
    });
  });

  // Day navigation (prev/next cycle through days of the week, wrapping around)
  document.getElementById('prev-btn').addEventListener('click', () => {
    state.anchorDow = (state.anchorDow + 6) % 7;
    renderAll();
  });
  document.getElementById('next-btn').addEventListener('click', () => {
    state.anchorDow = (state.anchorDow + 1) % 7;
    renderAll();
  });
  document.getElementById('today-btn').addEventListener('click', () => {
    state.anchorDow = todayDow();
    renderAll();
  });

  // Add class
  document.getElementById('add-btn').addEventListener('click', () => {
    const dow = state.view === 'day' ? state.anchorDow : undefined;
    openAddModal(dow);
  });

  // Form modal
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('cancel-btn').addEventListener('click', closeModal);
  document.getElementById('save-btn').addEventListener('click', saveClassFromForm);
  document.getElementById('delete-btn').addEventListener('click', deleteCurrentClass);

  document.querySelectorAll('.day-tag').forEach(btn => {
    btn.addEventListener('click', () => btn.classList.toggle('selected'));
  });

  document.getElementById('f-color').addEventListener('input', e => {
    selectPresetColor(e.target.value);
  });

  // Detail modal
  document.getElementById('detail-close').addEventListener('click', () => {
    document.getElementById('detail-modal').classList.add('hidden');
  });
  document.getElementById('detail-edit-btn').addEventListener('click', () => {
    document.getElementById('detail-modal').classList.add('hidden');
    if (detailCurrentCls) openEditModal(detailCurrentCls);
  });

  // Close modals on overlay click
  document.getElementById('class-modal').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.getElementById('detail-modal').addEventListener('click', e => {
    if (e.target === e.currentTarget) document.getElementById('detail-modal').classList.add('hidden');
  });

  // Theme
  document.getElementById('theme-dark-btn').addEventListener('click', async () => {
    await saveSetting('theme', 'dark');
    applyTheme('dark');
    document.getElementById('theme-dark-btn').classList.add('active');
    document.getElementById('theme-light-btn').classList.remove('active');
  });
  document.getElementById('theme-light-btn').addEventListener('click', async () => {
    await saveSetting('theme', 'light');
    applyTheme('light');
    document.getElementById('theme-light-btn').classList.add('active');
    document.getElementById('theme-dark-btn').classList.remove('active');
  });

  // Accent color
  document.getElementById('accent-color-input').addEventListener('input', async e => {
    await saveSetting('accent', e.target.value);
    applyAccent(e.target.value);
  });

  // Time range
  document.getElementById('range-start').addEventListener('change', async e => {
    await saveSetting('rangeStart', e.target.value);
    renderAll();
  });
  document.getElementById('range-end').addEventListener('change', async e => {
    await saveSetting('rangeEnd', e.target.value);
    renderAll();
  });

  // App name
  document.getElementById('app-name-input').addEventListener('input', async e => {
    const name = e.target.value || 'Horario';
    document.getElementById('header-title').textContent = name;
    document.title = name;
    await saveSetting('appName', name);
  });

  // Export / Import
  document.getElementById('export-btn').addEventListener('click', exportBackup);
  document.getElementById('import-btn').addEventListener('click', () => {
    document.getElementById('import-file').click();
  });
  document.getElementById('import-file').addEventListener('change', e => {
    if (e.target.files[0]) importBackup(e.target.files[0]);
    e.target.value = '';
  });

  // Keyboard close
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      document.getElementById('class-modal').classList.add('hidden');
      document.getElementById('detail-modal').classList.add('hidden');
      closeSidebar();
    }
  });

  // Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW:', err));
  }
}

boot();
