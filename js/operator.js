// ---------- Екрани ролі "Оператор" ----------
// Використовує спільні reportDetailsHtml(), REPORT_SELECT_FIELDS з responsible.js
// (той самий файл вже завантажений у сторінку) для показу розгорнутих деталей звіту.

const HOURS_EPSILON = 0.05; // допустима похибка при порівнянні мотогодин

// ---------- Головне меню оператора ----------

function renderOperatorHome(user) {
  app.innerHTML = `
    ${topbarHtml('Головне меню', roleSubtitle(user))}
    <div class="wrap" style="padding-top:14px">
      <div id="returned-banner-wrap"></div>
      <div id="drafts-banner-wrap"></div>
    </div>
    <div class="menu-list">
      <button class="menu-btn" id="btn-new-report">
        <span class="emoji">🚜</span>
        <span>
          Внести дані
          <span class="sub">Подати звіт за сьогодні</span>
        </span>
      </button>
      <button class="menu-btn" id="btn-my-reports">
        <span class="emoji">📋</span>
        <span>
          Мої записи
          <span class="sub">Історія поданих звітів</span>
        </span>
      </button>
      <button class="menu-btn" id="btn-my-hours">
        <span class="emoji">🕒</span>
        <span>
          Мої години
          <span class="sub">Підтверджені години за місяць і відомість у Telegram</span>
        </span>
      </button>
    </div>
  `;
  document.getElementById('btn-new-report').addEventListener('click', () => renderOperatorForm(user));
  document.getElementById('btn-my-reports').addEventListener('click', () => renderMyReports(user));
  document.getElementById('btn-my-hours').addEventListener('click', () => renderMyHours(user));

  loadReturnedBanner(user);
  loadDraftsBanner(user);
}

// ---------- Банер звітів, повернених на коригування (з 2026-11-05) ----------
// Щоб оператор виправляв повернений звіт, а не подавав новий (так з'являлись
// дублі: REP-328 повернено → подано REP-334 з тими самими даними).
async function loadReturnedBanner(user) {
  const wrap = document.getElementById('returned-banner-wrap');
  if (!wrap) return;

  let rows;
  try {
    rows = await supaGet(
      'daily_reports',
      `operator_id=eq.${user.id}&status=eq.Повернено на коригування&select=id,work_date,equipment(name),objects(name,short_name)&order=work_date.asc`
    );
  } catch (e) {
    wrap.innerHTML = '';   // індикатор не критичний
    return;
  }
  if (!rows || rows.length === 0) {
    wrap.innerHTML = '';
    return;
  }

  wrap.innerHTML = `
    <div class="discrepancy-box" style="margin:0 0 14px">
      <div class="flag">🔧 ПОВЕРНЕНО НА КОРИГУВАННЯ (${rows.length})</div>
      ${rows.map(r => `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;gap:8px">
          <span>${formatDateUA(r.work_date)} · ${escHtml(r.equipment?.name || '—')} · ${escHtml(r.objects?.short_name || r.objects?.name || '—')}</span>
          <button class="btn-confirm" style="padding:6px 10px;flex:0 0 auto" data-fix-id="${r.id}">Виправити</button>
        </div>
      `).join('')}
      <div class="hint-inline" style="margin-top:8px">Виправ цей звіт і надішли повторно — новий звіт за цей день не подавай.</div>
    </div>
  `;

  wrap.querySelectorAll('[data-fix-id]').forEach(btn => {
    btn.addEventListener('click', () => openReportForFix(user, btn.dataset.fixId, btn));
  });
}

// Відкрити свій повернений звіт у формі для виправлення
async function openReportForFix(user, reportId, btn) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Завантаження...';
  try {
    const rows = await supaGet('daily_reports', `id=eq.${reportId}&select=*`);
    if (rows && rows.length > 0) {
      renderOperatorForm(user, rows[0]);
      return;
    }
    alert('Звіт не знайдено.');
  } catch (e) {
    alert('Помилка завантаження: ' + e.message);
  }
  btn.disabled = false;
  btn.textContent = label;
}

// ---------- Банер незавершених чернеток на головному екрані оператора ----------
async function loadDraftsBanner(user) {
  const wrap = document.getElementById('drafts-banner-wrap');
  if (!wrap) return;

  let drafts;
  try {
    drafts = await supaGet(
      'daily_reports',
      `operator_id=eq.${user.id}&status=eq.Чернетка&select=id,work_date,equipment_id,equipment(name)&order=work_date.desc`
    );
  } catch (e) {
    wrap.innerHTML = '';   // індикатор не критичний — тихо пропускаємо помилку, але без застарілих кнопок
    return;
  }

  // (з 2026-10-22) Видалили останню чернетку — прибрати банер, інакше на
  // екрані лишалась кнопка "Видалення..." і здавалось, що все зависло
  if (!drafts || drafts.length === 0) {
    wrap.innerHTML = '';
    return;
  }

  wrap.innerHTML = `
    <div class="discrepancy-box" style="margin:0 0 14px">
      <div class="flag">📝 НЕЗАВЕРШЕНІ ЧЕРНЕТКИ (${drafts.length})</div>
      ${drafts.map(d => `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;gap:8px">
          <span>${formatDateUA(d.work_date)} · ${escHtml(d.equipment?.name || '—')}</span>
          <span style="display:flex;gap:6px">
            <button class="btn-confirm" style="padding:6px 10px" data-continue-id="${d.id}">Продовжити</button>
            <button class="btn-reject" style="padding:6px 10px" data-delete-id="${d.id}">Видалити</button>
          </span>
        </div>
      `).join('')}
    </div>
  `;

  wrap.querySelectorAll('[data-continue-id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Завантаження...';
      try {
        const rows = await supaGet('daily_reports', `id=eq.${btn.dataset.continueId}&select=*`);
        if (rows && rows.length > 0) {
          renderOperatorForm(user, rows[0]);
        } else {
          alert('Чернетку не знайдено.');
          btn.disabled = false;
          btn.textContent = 'Продовжити';
        }
      } catch (e) {
        alert('Помилка завантаження: ' + e.message);
        btn.disabled = false;
        btn.textContent = 'Продовжити';
      }
    });
  });

  wrap.querySelectorAll('[data-delete-id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Видалити цю чернетку без збереження?')) return;
      btn.disabled = true;
      btn.textContent = 'Видалення...';
      try {
        await supaDelete('daily_reports', `id=eq.${btn.dataset.deleteId}`);
        loadDraftsBanner(user);
      } catch (e) {
        alert('Помилка видалення: ' + e.message);
        btn.disabled = false;
        btn.textContent = 'Видалити';
      }
    });
  });
}

// ---------- Мої записи: історія звітів оператора (розгорнуті картки) ----------

async function renderMyReports(user) {
  app.innerHTML = `
    ${topbarHtml('Мої записи', roleSubtitle(user))}
    <div class="wrap" style="padding-top:14px">
      <div class="back-link" id="back-to-menu" style="margin:0 0 14px">← Назад до меню</div>
      <div id="reports-list" class="msg">Завантаження...</div>
    </div>
  `;
  document.getElementById('back-to-menu').addEventListener('click', () => renderOperatorHome(user));

  let reports;
  try {
    reports = await supaGet(
      'daily_reports',
      `operator_id=eq.${user.id}&status=neq.Чернетка&select=${REPORT_SELECT_FIELDS}&order=work_date.desc`
    );
  } catch (e) {
    document.getElementById('reports-list').textContent = 'Помилка завантаження: ' + e.message;
    return;
  }

  const listEl = document.getElementById('reports-list');

  if (!reports || reports.length === 0) {
    listEl.textContent = 'Звітів ще немає.';
    return;
  }

  // Для звітів, повернутих на коригування, підтягуємо причину відхилення
  // (вона зберігається окремо, в таблиці approvals, а не в самому звіті).
  const correctionIds = reports.filter(r => r.status === 'Повернено на коригування').map(r => r.id);
  const rejectionComments = await fetchLatestRejectionComments(correctionIds);
  // Виправлення адміністратора: лише змінені поля "було → стало" (2026-10-02)
  const adminEdits = await fetchAdminEdits(reports.map(r => r.id));

  listEl.className = '';
  listEl.innerHTML = reports.map(r => `
    <div class="report-card">
      <div class="top-row">
        <span class="date">${formatDateUA(r.work_date)}</span>
        <span class="status-chip ${statusChipClass(r.status)}">${escHtml(r.status)}</span>
      </div>
      ${reportDetailsHtml(r)}
      ${adminEditsHtml(adminEdits[r.id])}
      ${r.status === 'Повернено на коригування'
        ? `<div class="discrepancy-box" style="margin-top:10px">
             <div class="flag">⚠ ПРИЧИНА ПОВЕРНЕННЯ НА КОРИГУВАННЯ</div>
             ${rejectionComments[r.id] ? escHtml(rejectionComments[r.id]) : 'Причину не вказано.'}
           </div>
           <button class="btn-confirm" style="margin-top:10px" data-edit-id="${r.id}">Редагувати</button>`
        : ''}
    </div>
  `).join('');

  listEl.querySelectorAll('[data-edit-id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Завантаження...';
      try {
        const rows = await supaGet('daily_reports', `id=eq.${btn.dataset.editId}&select=*`);
        if (rows && rows.length > 0) {
          renderOperatorForm(user, rows[0]);
        } else {
          alert('Не вдалося знайти звіт.');
          btn.disabled = false;
          btn.textContent = 'Редагувати';
        }
      } catch (e) {
        alert('Помилка завантаження: ' + e.message);
        btn.disabled = false;
        btn.textContent = 'Редагувати';
      }
    });
  });
}

// ---------- Виправлення адміністратора в "Мої записи" (2026-10-02) ----------
// Кожна правка звіту зберігає в report_edit_log повний стан ДО правки
// (old_data). Стан ПІСЛЯ правки — це old_data наступного запису журналу
// (хто б його не зробив) або поточний звіт, якщо правка остання.
// Показуємо лише правки, зроблені НЕ оператором цього звіту (тобто
// адміністратором), і лише поля, які справді змінились. Повідомлень у
// Telegram немає. Той самий блок бачить адміністратор і обліковець у
// "Непідтверджених" і "Усіх закритих звітах" (admin.js).

const EDIT_DIFF_FIELDS = [
  ['work_date', 'Дата', 'date'],
  ['equipment_id', 'Техніка', 'equipment'],
  ['object_id', "Об'єкт", 'object'],
  ['customer_name', 'Замовник', 'text'],
  ['start_hours', 'Мотогодини, початок', 'num'],
  ['end_hours', 'Мотогодини, кінець', 'num'],
  ['start_hours_note', 'Причина розбіжності мотогодин', 'text'],
  ['moto_over_reason', 'Чому мотогодин більше за час роботи', 'text'],
  ['is_second_operator', 'Другий оператор', 'bool'],
  ['start_km', 'Спідометр, початок', 'num'],
  ['end_km', 'Спідометр, кінець', 'num'],
  ['start_time', 'Початок роботи', 'time'],
  ['end_time', 'Кінець роботи', 'time'],
  ['lunch_hours', 'Обід, год', 'num0'],
  ['total_person_hours', 'Людиногодини', 'num'],
  ['commute_hours', 'Дорога на роботу, год', 'num0'],
  ['commute_route', 'Маршрут дороги на роботу', 'text'],
  ['travel_hours', 'Перебазування, год', 'num0'],
  ['travel_route', 'Маршрут перебазування', 'text'],
  ['transported_people', 'Перевезення людей', 'bool'],
  ['transport_hours', 'Перевезення людей, год', 'num0'],
  ['transport_route', 'Маршрут перевезення', 'text'],
  ['downtime_hours', 'Простій, год', 'num0'],
  ['downtime_reason', 'Причина простою', 'text'],
  ['fueling_liters', 'Заправка, л', 'num0'],
  ['fueling_source', 'Звідки заправка', 'text'],
  ['has_breakdown', 'Поломка', 'bool'],
  ['breakdown_description', 'Опис поломки', 'text'],
  ['repair_hours', 'Ремонт, год', 'num0'],
  ['operator_note', 'Примітка', 'text']
];

// Значення для порівняння: однакові за змістом значення дають однаковий рядок
// (2348 і "2348.0", "08:00:00" і "08:00", null і "" — без зміни; для годин
// додаткових розділів null = 0).
function editNormValue(v, type) {
  if (type === 'num' || type === 'num0') {
    if (v === null || v === undefined || v === '') return type === 'num0' ? '0' : '';
    const n = Number(v);
    return isNaN(n) ? String(v) : String(Math.round(n * 100) / 100);
  }
  if (type === 'time') return v ? String(v).slice(0, 5) : '';
  if (type === 'bool') return v ? 'так' : 'ні';
  return v === null || v === undefined ? '' : String(v).trim();
}

function editShowValue(norm, type, names) {
  if (type === 'equipment' || type === 'object') return norm ? (names[norm] || norm) : '—';
  if (type === 'date') return norm ? formatDateUA(norm) : '—';
  if (type === 'num' || type === 'num0') return norm === '' ? '—' : norm.replace('.', ',');
  return norm === '' ? '—' : norm;
}

// reportIds — id звітів (null = усі правки в журналі, для довгих списків адміна).
// Повертає { report_id: [ { at, editor, changes: [{label, fromText, toText}] }, ... ] }
async function fetchAdminEdits(reportIds) {
  if (reportIds && reportIds.length === 0) return {};
  let logs, current;
  try {
    logs = await supaGet('report_edit_log',
      reportIds ? `report_id=in.(${reportIds.join(',')})&select=*` : 'select=*');
    if (!logs || logs.length === 0) return {};
    const editedIds = Array.from(new Set(logs.map(l => l.report_id)));
    current = await supaGet('daily_reports', `id=in.(${editedIds.join(',')})&select=*`);
  } catch (e) {
    return {}; // допоміжна інформація — без неї записи показуються як звичайно
  }

  const num = id => parseInt(String(id).replace(/\D/g, ''), 10) || 0;
  const byReport = {};
  logs.forEach(l => { (byReport[l.report_id] = byReport[l.report_id] || []).push(l); });
  const currentById = {};
  (current || []).forEach(r => { currentById[r.id] = r; });

  const result = {};
  const eqIds = new Set();
  const objIds = new Set();
  Object.keys(byReport).forEach(reportId => {
    const list = byReport[reportId].sort((a, b) => num(a.id) - num(b.id));
    list.forEach((log, i) => {
      const cur = currentById[reportId];
      if (!cur) return; // звіт видалено
      if (!log.edited_by || log.edited_by === cur.operator_id) return; // власні правки оператора не показуємо
      const before = log.old_data || {};
      const after = i + 1 < list.length ? (list[i + 1].old_data || {}) : cur;
      const changes = [];
      EDIT_DIFF_FIELDS.forEach(([field, label, type]) => {
        const t = type === 'equipment' || type === 'object' || type === 'date' ? 'text' : type;
        const a = editNormValue(before[field], t);
        const b = editNormValue(after[field], t);
        if (a !== b) {
          changes.push({ field, label, type, from: a, to: b });
          if (type === 'equipment') { if (a) eqIds.add(a); if (b) eqIds.add(b); }
          if (type === 'object') { if (a) objIds.add(a); if (b) objIds.add(b); }
        }
      });
      if (changes.length) {
        (result[reportId] = result[reportId] || []).push({
          at: log.edited_at || log.created_at || null,
          editorId: log.edited_by,
          changes
        });
      }
    });
  });

  // Назви техніки й об'єктів замість кодів
  const names = {};
  const editorIds = new Set();
  Object.values(result).forEach(edits => edits.forEach(ed => editorIds.add(ed.editorId)));
  try {
    if (editorIds.size) (await supaGet('users', `id=in.(${Array.from(editorIds).join(',')})&select=id,full_name`) || []).forEach(u => { names['user:' + u.id] = u.full_name; });
    if (eqIds.size) (await supaGet('equipment', `id=in.(${Array.from(eqIds).join(',')})&select=id,name`) || []).forEach(e => { names[e.id] = e.name; });
    if (objIds.size) (await supaGet('objects', `id=in.(${Array.from(objIds).join(',')})&select=id,name`) || []).forEach(o => { names[o.id] = o.name; });
  } catch (e) { /* лишаємо коди */ }
  Object.values(result).forEach(edits => edits.forEach(ed => {
    ed.editor = names['user:' + ed.editorId] || '';
    ed.changes.forEach(c => {
      c.fromText = editShowValue(c.from, c.type, names);
      c.toText = editShowValue(c.to, c.type, names);
    });
  }));
  return result;
}

function adminEditsHtml(edits) {
  if (!edits || edits.length === 0) return '';
  return edits.map(ed => `
    <div style="margin-top:10px;padding:10px 12px;background:#FFF6CC;border:1px solid var(--line);border-left:4px solid var(--brand-yellow);border-radius:4px">
      <div style="font-family:'Oswald',sans-serif;font-weight:600;font-size:12.5px;letter-spacing:0.03em">
        ✏️ ВИПРАВЛЕНО АДМІНІСТРАТОРОМ${ed.editor ? ` (${escHtml(ed.editor)})` : ''}${ed.at ? ` · ${formatDateTimeUA(ed.at)}` : ''}
      </div>
      ${ed.changes.map(c => `
        <div class="detail-row" style="margin-top:4px">
          <span class="label">${escHtml(c.label)}:</span>
          <span style="text-decoration:line-through;color:var(--ink-soft)">${escHtml(c.fromText)}</span>
          → <b>${escHtml(c.toText)}</b>
        </div>
      `).join('')}
    </div>
  `).join('');
}

// Повертає мапу { report_id: останній коментар відхилення } для переданого
// списку id звітів (запит в таблицю approvals, result = "Відхилено").
async function fetchLatestRejectionComments(reportIds) {
  if (!reportIds || reportIds.length === 0) return {};
  try {
    const rows = await supaGet(
      'approvals',
      `report_id=in.(${reportIds.join(',')})&result=eq.Відхилено&select=report_id,comment,confirmed_at&order=confirmed_at.desc`
    );
    const map = {};
    (rows || []).forEach(row => {
      if (!map[row.report_id]) map[row.report_id] = row.comment; // перший запис по кожному id — найновіший (сортовано desc)
    });
    return map;
  } catch (e) {
    return {};
  }
}

// ---------- Мої години: підтверджені людиногодини за період + відомість у Telegram ----------
// Рядок = один звіт "Фінально підтверджено" (два об'єкти за день = два рядки).
// Внизу — "Разом" (лише підтверджені). Окремим блоком — "Ще не зараховано"
// (очікують відповідального / повернені на коригування), у "Разом" не входять.
// Чернетки не показуються.
// Кнопка "Надіслати в Telegram": .xlsx → Storage "exports" → рядок у
// export_files → Database Webhook → Make → файл у чат з ботом.
// Той самий екран використовує адміністратор ("Години оператора" в admin.js):
// renderHoursScreen({ viewer, subject, onBack }) — viewer (хто дивиться)
// отримує файл у бот, subject — чиї години (export_files.subject_user_id).
// Використовує спільні з admin.js: isoDateLocal, fmtNum, loadExcelJsLib,
// xlNewSheet / xlTable / xlFinishSheet / xlSectionTitle, XLSX_MIME
// (admin.js підключений на сторінці для всіх ролей).

const HOURS_CONFIRMED_STATUS = 'Фінально підтверджено';
const HOURS_PENDING_STATUSES = ['Очікує відповідального', 'Повернено на коригування'];

let hoursLoadSeq = 0;

function escHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

// Періоди: "this" — з 1-го числа поточного місяця по сьогодні;
// "prev" — увесь минулий місяць
function monthPeriod(kind) {
  const today = new Date();
  if (kind === 'prev') {
    const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const last = new Date(today.getFullYear(), today.getMonth(), 0);
    return { from: isoDateLocal(first), to: isoDateLocal(last) };
  }
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  return { from: isoDateLocal(first), to: isoDateLocal(today) };
}

function sumField(rows, key) {
  return rows.reduce((acc, r) => acc + (Number(r[key]) || 0), 0);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// Ремонт, що оплачується окремо: лише понад 0,5 год (так само, як він
// віднімається від роботи у формі). Короткий ремонт уже входить у роботу.
function paidRepairHours(r) {
  const v = Number(r.repair_hours) || 0;
  return v > 0.5 ? v : 0;
}

// Усього годин за звіт (з 2026-10-03): робота на об'єкті + дорога на роботу
// + перебазування + перевезення людей + ремонт (> 0,5). Простій — лише для
// інформації, не додається.
function reportTotalHours(r) {
  return round2(
    (Number(r.total_person_hours) || 0) +
    (Number(r.commute_hours) || 0) +
    (Number(r.travel_hours) || 0) +
    (Number(r.transport_hours) || 0) +
    paidRepairHours(r)
  );
}

function sumBy(rows, fn) {
  return rows.reduce((acc, r) => acc + (Number(fn(r)) || 0), 0);
}

function renderMyHours(user) {
  renderHoursScreen({ viewer: user, subject: user, onBack: () => renderOperatorHome(user) });
}

async function renderHoursScreen({ viewer, subject, onBack }) {
  const isOwn = viewer.id === subject.id;
  const title = isOwn ? 'Мої години' : 'Години оператора';
  const subtitle = isOwn ? roleSubtitle(viewer) : `${escHtml(subject.role || 'Оператор')}: ${escHtml(subject.full_name)}`;
  app.innerHTML = `
    ${topbarHtml(title, subtitle)}
    <div class="wrap" style="padding-top:14px">
      <div class="back-link" id="back-to-menu" style="margin:0 0 4px">← ${isOwn ? 'Назад до меню' : 'Назад до списку'}</div>
      <div class="section" style="padding-bottom:12px">
        <div style="display:flex;gap:6px">
          <button type="button" class="btn-reject" style="padding:8px 4px" data-mh-quick="this">Цей місяць</button>
          <button type="button" class="btn-reject" style="padding:8px 4px" data-mh-quick="prev">Минулий місяць</button>
        </div>
        <div class="row2" style="margin-top:8px">
          <div>
            <label>З</label>
            <input type="date" id="mh-from">
          </div>
          <div>
            <label>По</label>
            <input type="date" id="mh-to">
          </div>
        </div>
      </div>
      <div id="mh-result" class="msg">Завантаження...</div>
    </div>
  `;
  document.getElementById('back-to-menu').addEventListener('click', onBack);

  const fromEl = document.getElementById('mh-from');
  const toEl = document.getElementById('mh-to');

  const show = (from, to) => {
    fromEl.value = from;
    toEl.value = to;
    loadMyHours(viewer, subject, from, to);
  };

  document.querySelectorAll('[data-mh-quick]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = monthPeriod(btn.getAttribute('data-mh-quick'));
      show(p.from, p.to);
    });
  });

  const onDateChange = () => {
    if (!fromEl.value || !toEl.value) return;
    if (fromEl.value > toEl.value) {
      document.getElementById('mh-result').className = 'msg';
      document.getElementById('mh-result').textContent = 'Дата "з" не може бути пізнішою за "по".';
      return;
    }
    loadMyHours(viewer, subject, fromEl.value, toEl.value);
  };
  fromEl.addEventListener('change', onDateChange);
  toEl.addEventListener('change', onDateChange);

  const p = monthPeriod('this');
  show(p.from, p.to);
}

async function loadMyHours(viewer, subject, from, to) {
  const seq = ++hoursLoadSeq;
  const resultEl = document.getElementById('mh-result');
  if (!resultEl) return;
  resultEl.className = 'msg';
  resultEl.textContent = 'Завантаження...';

  let reports;
  try {
    reports = await supaGet(
      'daily_reports',
      `operator_id=eq.${subject.id}&work_date=gte.${from}&work_date=lte.${to}&status=neq.Чернетка` +
      `&select=id,work_date,status,start_time,total_person_hours,commute_hours,travel_hours,transport_hours,repair_hours,downtime_hours,equipment(name),objects(name)` +
      `&order=work_date.asc,start_time.asc`
    );
  } catch (e) {
    if (seq !== hoursLoadSeq) return;
    resultEl.textContent = 'Помилка завантаження: ' + e.message;
    return;
  }
  if (seq !== hoursLoadSeq) return; // користувач уже вибрав інший період

  const confirmed = (reports || []).filter(r => r.status === HOURS_CONFIRMED_STATUS);
  const pending = (reports || []).filter(r => HOURS_PENDING_STATUSES.includes(r.status));

  const totals = {
    person: round2(sumField(confirmed, 'total_person_hours')),
    commute: round2(sumField(confirmed, 'commute_hours')),
    travel: round2(sumField(confirmed, 'travel_hours')),
    transport: round2(sumField(confirmed, 'transport_hours')),
    repair: round2(sumBy(confirmed, paidRepairHours)),
    downtime: round2(sumField(confirmed, 'downtime_hours')),
    total: round2(sumBy(confirmed, reportTotalHours)),
    days: new Set(confirmed.map(r => r.work_date)).size,
    pendingPerson: round2(sumField(pending, 'total_person_hours')),
    pendingTotal: round2(sumBy(pending, reportTotalHours))
  };

  resultEl.className = '';

  if (confirmed.length === 0 && pending.length === 0) {
    resultEl.innerHTML = `<div class="msg" style="padding:30px 10px">За цей період звітів немає.</div>`;
    return;
  }

  const cell = 'padding:5px 2px;border-bottom:1px solid var(--line);vertical-align:top';
  const num = cell + ';text-align:right;font-family:\'Space Mono\',monospace;white-space:nowrap;font-size:10.5px';
  const totalCol = ';font-weight:700;background:rgba(245,196,0,0.18)';
  const softCol = ';color:var(--ink-soft)';
  const head = 'padding:5px 2px;border-bottom:2px solid var(--asphalt);font-family:Oswald,sans-serif;font-weight:600;font-size:9.5px;letter-spacing:-0.2px;text-transform:uppercase;text-align:left';
  const headNum = head + ';text-align:right';
  const hv = v => Number(v) ? fmtNum(v) : '';

  const rowHtml = (r, withStatus) => `
    <tr>
      <td style="${cell};white-space:nowrap">${formatDateUA(r.work_date).slice(0, 5)}</td>
      <td style="${cell}">
        ${escHtml(r.objects?.name || '—')}
        <div style="font-size:11px;color:var(--ink-soft)">${escHtml(r.equipment?.name || '')}</div>
        ${withStatus ? `<span class="status-chip ${statusChipClass(r.status)}" style="font-family:'Space Mono',monospace;font-size:9px;padding:1px 5px;border-radius:3px;display:inline-block;margin-top:3px">${escHtml(r.status)}</span>` : ''}
      </td>
      <td style="${num}">${fmtNum(r.total_person_hours)}</td>
      <td style="${num}">${hv(r.commute_hours)}</td>
      <td style="${num}">${hv(r.travel_hours)}</td>
      <td style="${num}">${hv(r.transport_hours)}</td>
      <td style="${num}">${hv(paidRepairHours(r))}</td>
      <td style="${num}${totalCol}">${fmtNum(reportTotalHours(r))}</td>
      <td style="${num}${softCol}">${hv(r.downtime_hours)}</td>
    </tr>
  `;

  const tableHead = `
    <tr>
      <th style="${head}">Дата</th>
      <th style="${head}">Об'єкт / техніка</th>
      <th style="${headNum}">Роб.</th>
      <th style="${headNum}">Дор.</th>
      <th style="${headNum}">Переб.</th>
      <th style="${headNum}">Перев.</th>
      <th style="${headNum}">Рем.</th>
      <th style="${headNum}${totalCol}">Усього</th>
      <th style="${headNum}${softCol}">Прост.</th>
    </tr>
  `;

  const confirmedHtml = confirmed.length === 0
    ? `<div class="hint-inline" style="margin:8px 0 0">Підтверджених звітів за цей період ще немає.</div>`
    : `
      <div style="overflow-x:auto;-webkit-overflow-scrolling:touch">
      <table style="width:100%;border-collapse:collapse;font-size:12px;background:#fff">
        <thead>${tableHead}</thead>
        <tbody>${confirmed.map(r => rowHtml(r, false)).join('')}</tbody>
        <tfoot>
          <tr style="font-weight:700">
            <td style="${cell};border-top:2px solid var(--asphalt)" colspan="2">
              РАЗОМ
              <div style="font-size:11px;font-weight:400;color:var(--ink-soft)">Робочих днів: ${totals.days}</div>
            </td>
            <td style="${num};border-top:2px solid var(--asphalt)">${fmtNum(totals.person)}</td>
            <td style="${num};border-top:2px solid var(--asphalt)">${hv(totals.commute)}</td>
            <td style="${num};border-top:2px solid var(--asphalt)">${hv(totals.travel)}</td>
            <td style="${num};border-top:2px solid var(--asphalt)">${hv(totals.transport)}</td>
            <td style="${num};border-top:2px solid var(--asphalt)">${hv(totals.repair)}</td>
            <td style="${num};border-top:2px solid var(--asphalt)${totalCol}">${fmtNum(totals.total)}</td>
            <td style="${num};border-top:2px solid var(--asphalt)${softCol}">${hv(totals.downtime)}</td>
          </tr>
        </tfoot>
      </table>
      </div>
    `;

  const pendingHtml = pending.length === 0 ? '' : `
    <div class="discrepancy-box" style="margin-top:16px">
      <div class="flag">⏳ ЩЕ НЕ ЗАРАХОВАНО (${pending.length}) · усього ${fmtNum(totals.pendingTotal)} год</div>
      <div class="hint-inline" style="margin:0 0 6px">Ці звіти ще не підтверджені — у "Разом" не входять.</div>
      <div style="overflow-x:auto;-webkit-overflow-scrolling:touch">
      <table style="width:100%;border-collapse:collapse;font-size:12px;background:#fff">
        <thead>${tableHead}</thead>
        <tbody>${pending.map(r => rowHtml(r, true)).join('')}</tbody>
      </table>
      </div>
    </div>
  `;

  resultEl.innerHTML = `
    <div class="report-card" style="border-left-color:var(--brand-yellow)">
      <div class="top-row">
        <span class="date">${formatDateUA(from)} – ${formatDateUA(to)}</span>
      </div>
      <div class="hours">Усього годин: <b>${fmtNum(totals.total)}</b></div>
      <div class="detail-row"><span class="label">Робочих днів:</span> ${totals.days}</div>
      <div class="detail-row"><span class="label">Робота на об'єкті:</span> ${fmtNum(totals.person)} год</div>
      ${totals.commute ? `<div class="detail-row"><span class="label">Дорога на роботу і назад:</span> ${fmtNum(totals.commute)} год</div>` : ''}
      ${totals.travel ? `<div class="detail-row"><span class="label">Перебазування:</span> ${fmtNum(totals.travel)} год</div>` : ''}
      ${totals.transport ? `<div class="detail-row"><span class="label">Перевезення людей:</span> ${fmtNum(totals.transport)} год</div>` : ''}
      ${totals.repair ? `<div class="detail-row"><span class="label">Ремонт:</span> ${fmtNum(totals.repair)} год</div>` : ''}
      ${totals.downtime ? `<div class="detail-row" style="color:var(--ink-soft)"><span class="label">Простій (для інформації, в «Усього» не входить):</span> ${fmtNum(totals.downtime)} год</div>` : ''}
      <div class="hint-inline" style="margin:6px 0 0">Усього = робота + дорога + перебазування + перевезення людей + ремонт (понад 0,5 год).</div>
    </div>
    ${confirmedHtml}
    ${pendingHtml}
    <button type="button" class="btn-add-top" id="mh-send-btn" style="margin-top:18px">📥 Надіслати в Telegram</button>
    <div class="hint-inline" id="mh-send-hint" style="text-align:center;margin-bottom:10px">
      ${viewer.id === subject.id
        ? 'Файл Excel прийде в чат з ботом — там зберігається історія ваших відомостей.'
        : 'Файл Excel прийде вам (не оператору) у чат з ботом.'}
    </div>
  `;

  const sendBtn = document.getElementById('mh-send-btn');
  sendBtn.addEventListener('click', () => sendHoursToTelegram(sendBtn, viewer, subject, from, to, confirmed, pending, totals));
}

// ---------- Відомість годин: Excel → Storage → export_files → бот ----------

// Випадковий UUID (для папки файлу у сховищі; формат перевіряє база)
function exportUuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Відомість годин (оформлена, ExcelJS; спільні xlNewSheet / xlTable /
// xlFinishSheet з admin.js): аркуш "Години" — підтверджені звіти з рядком
// "РАЗОМ" і кількістю робочих днів; нижче окремою таблицею — "Ще не
// зараховано" (у "РАЗОМ" не входить).
function buildHoursWorkbook(ExcelJS, user, from, to, confirmed, pending, totals) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'НАБ ТехОблік';
  wb.created = new Date();

  const baseColumns = [
    { header: 'Дата', width: 12, type: 'date', get: r => r.work_date },
    { header: "Об'єкт", width: 38, type: 'long', get: r => r.objects?.name || '' },
    { header: 'Техніка', width: 26, type: 'name', get: r => r.equipment?.name || '' },
    { header: "Робота на об'єкті, год", width: 13, type: 'hours', get: r => r.total_person_hours, total: true },
    { header: 'Дорога на роботу, год', width: 14, type: 'hours', get: r => r.commute_hours, total: true },
    { header: 'Перебазування, год', width: 15, type: 'hours', get: r => r.travel_hours, total: true },
    { header: 'Перевезення людей, год', width: 15, type: 'hours', get: r => r.transport_hours, total: true },
    { header: 'Ремонт (понад 0,5), год', width: 13, type: 'hours', get: r => paidRepairHours(r), total: true },
    { header: 'УСЬОГО, год', width: 12, type: 'hours', get: r => reportTotalHours(r), total: true, fillOf: () => 'FFFFF2B3' },
    { header: 'Простій (інфо, не входить в усього), год', width: 16, type: 'hours', get: r => r.downtime_hours, total: true }
  ];
  const pendingColumns = baseColumns.concat([
    { header: 'Статус', width: 23, type: 'status', get: r => r.status }
  ]);

  const { ws, nextRow } = xlNewSheet(wb, 'Години', {
    title: `Відомість годин: ${user.full_name}`,
    subtitle: `Період: ${formatDateUA(from)} – ${formatDateUA(to)}`,
    note: 'лише звіти "Фінально підтверджено"'
  });
  ws.columns = pendingColumns.map(c => ({ width: c.width }));

  const t = xlTable(ws, nextRow, {
    columns: baseColumns,
    rows: confirmed,
    totalsLabel: 'РАЗОМ',
    emptyText: 'Підтверджених звітів за цей період немає'
  });

  // Робочих днів — під рядком "РАЗОМ"
  let row = t.nextRow;
  if (confirmed.length > 0) {
    const cellLabel = ws.getCell(row, 1);
    cellLabel.value = 'Робочих днів';
    const cellValue = ws.getCell(row, 4);
    cellValue.value = totals.days;
    cellValue.numFmt = '0';
    [cellLabel, cellValue].forEach(c => {
      c.font = { name: 'Calibri', size: 10, bold: true };
      c.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    row += 1;
  }

  xlFinishSheet(ws, {
    headerRow: t.headerRow,
    lastDataRow: confirmed.length ? t.lastDataRow : t.headerRow,
    colCount: baseColumns.length,
    filter: false
  });

  if (pending.length > 0) {
    row += 1;
    xlSectionTitle(ws, row, `Ще не зараховано (${pending.length}) — у "РАЗОМ" не входить`);
    xlTable(ws, row + 1, {
      columns: pendingColumns,
      rows: pending,
      totalsLabel: 'РАЗОМ'
    });
  }

  return wb;
}

function hoursCaption(user, from, to, pending, totals) {
  const lines = [
    `🕒 Відомість годин: ${user.full_name}`,
    `📅 ${formatDateUA(from)} – ${formatDateUA(to)}`,
    `✅ Усього годин: ${fmtNum(totals.total)} · робочих днів: ${totals.days}`,
    `🏗️ Робота на об'єкті: ${fmtNum(totals.person)} год`
  ];
  if (totals.commute) lines.push(`🚐 Дорога на роботу і назад: ${fmtNum(totals.commute)} год`);
  if (totals.travel) lines.push(`🚛 Перебазування: ${fmtNum(totals.travel)} год`);
  if (totals.transport) lines.push(`🚌 Перевезення людей: ${fmtNum(totals.transport)} год`);
  if (totals.repair) lines.push(`🔧 Ремонт: ${fmtNum(totals.repair)} год`);
  if (totals.downtime) lines.push(`⏸ Простій (інфо, в усього не входить): ${fmtNum(totals.downtime)} год`);
  if (pending.length > 0) {
    lines.push(`⏳ Ще не зараховано: ${pending.length} звіт(и), усього ${fmtNum(totals.pendingTotal)} год`);
  }
  return lines.join('\n');
}

async function sendHoursToTelegram(btn, viewer, subject, from, to, confirmed, pending, totals) {
  const original = btn.textContent;
  const hint = document.getElementById('mh-send-hint');
  btn.disabled = true;
  btn.textContent = 'Формування файлу...';

  try {
    const ExcelJS = await loadExcelJsLib();
    const wb = buildHoursWorkbook(ExcelJS, subject, from, to, confirmed, pending, totals);
    const buffer = await wb.xlsx.writeBuffer();

    const fileName = `Hodyny_${subject.id}_${from}_${to}.xlsx`;
    const path = `${exportUuid()}/${fileName}`;

    btn.textContent = 'Надсилання...';

    await supaStorageUpload('exports', path, new Blob([buffer], { type: XLSX_MIME }), XLSX_MIME);

    await supaInsert('export_files', {
      user_id: viewer.id,             // хто вивантажує — йому бот надішле файл
      subject_user_id: subject.id,    // чиї години
      export_type: 'Години оператора',
      period_from: from,
      period_to: to,
      file_path: path,
      file_name: fileName,
      caption: hoursCaption(subject, from, to, pending, totals)
    });

    btn.textContent = '✅ Надіслано в чат з ботом';
    if (hint) hint.textContent = 'Файл прийде в чат з ботом за кілька секунд. Щоб побачити його — закрийте Mini App.';
    setTimeout(() => { btn.textContent = original; btn.disabled = false; }, 4000);
  } catch (e) {
    alert('Не вдалося надіслати відомість: ' + e.message);
    btn.textContent = original;
    btn.disabled = false;
  }
}

// ---------- Екран оператора: форма щоденного звіту ----------
// existingReport: якщо передано — форма працює в режимі редагування вже
// поданого (і відхиленого) звіту, замість створення нового (визначає isEdit).
// draftOverride: якщо передано — форма підставляє значення з нього (чернетка,
// з якою оператор повернувся з екрана попереднього перегляду через "Редагувати"),
// не впливає на isEdit/режим збереження.

// adminCtx: { admin, onDone } — режим адміністратора (admin.js, "Редагувати"
// в "Непідтверджених" / "Усіх закритих звітах"): user = оператор звіту;
// доступна вся активна техніка й усі об'єкти; без перевірки розбіжності
// мотогодин; при збереженні статус звіту НЕ змінюється (підтверджений
// лишається підтвердженим), знімок старих даних — у report_edit_log
// (edited_by = адмін); сповіщень немає (Make реагує лише на зміну статусу).
async function renderOperatorForm(user, existingReport = null, draftOverride = null, existingDraftId = null, adminCtx = null) {
  const isDraftContinuation = existingReport !== null && existingReport.status === 'Чернетка';
  const isEdit = existingReport !== null && !isDraftContinuation;
  const prefill = draftOverride || existingReport;
  // currentDraftId відстежує рядок-чернетку в daily_reports протягом усієї
  // роботи з формою (навіть якщо форма відкрита як "нова" — чернетка могла
  // з'явитись сама, через автозбереження, ще до явного "Продовжити").
  let currentDraftId = isDraftContinuation ? existingReport.id : existingDraftId;
  let autosaveTimer = null;
  // Черга збережень чернетки: наступне збереження стартує лише після
  // завершення попереднього (інакше два паралельні збереження могли б
  // створити ДВА рядки-чернетки). Перед переходом на екран перевірки форма
  // чекає завершення черги — щоб currentDraftId був уже відомий і звіт
  // подавався тим самим рядком, а не новим (причина дублів, 24.09).
  let draftSaveChain = Promise.resolve();
  // Є зміни у формі, які ще не потрапили в збереження (таймер 2,5 с ще не
  // спрацював). Потрібно, щоб "Назад до меню" і згортання Telegram
  // зберігали чернетку одразу, а не губили останні введені поля (25.09:
  // губились заправка і "звідки заправились").
  let hasUnsavedChanges = false;
  let reportFormEl = null;   // саме ця форма (а не будь-яка з id report-form)

  let myEquipment, objects;
  let travelObjects = [];   // (з 2026-10-22) об'єкти для маршруту перебазування

  try {
    if (adminCtx) {
      // Адмін може виправити й техніку: вся активна + техніка самого звіту
      const eqFields = 'id,name,confirmed_hours,tracks_moto_hours,confirmed_km,tracks_odometer,allows_two_operators';
      const allEq = await supaGet('equipment', `select=${eqFields},status&order=name.asc`);
      myEquipment = (allEq || [])
        .filter(e => e.status === 'Активна' || (existingReport && e.id === existingReport.equipment_id))
        .map(e => ({ equipment_id: e.id, equipment: e }));
      // Об'єкти — так само: лише активні + об'єкт самого звіту, навіть якщо
      // його вже деактивовано чи закрито (з 2026-10-12; раніше показувались усі)
      const allObj = await supaGet('objects', `select=id,name,short_name,is_base,customer_id,customers(name),status&order=name.asc`);
      travelObjects = (allObj || []).filter(o => o.status === 'Активний');
      objects = (allObj || [])
        .filter(o => o.status === 'Активний' || (existingReport && o.id === existingReport.object_id))
        .map(o => (o.status === 'Активний'
          ? o
          : { ...o, name: `${o.name} — ${String(o.status || 'неактивний').toLowerCase()}` }));
    } else {
      myEquipment = await supaGet(
        'user_equipment',
        `user_id=eq.${user.id}&status=eq.Активна&select=equipment_id,equipment(id,name,confirmed_hours,tracks_moto_hours,confirmed_km,tracks_odometer,allows_two_operators)`
      );
      objects = await supaGet('objects', `status=eq.Активний&select=id,name,short_name,is_base,customer_id,customers(name)`);
      travelObjects = objects || [];
    }
    // Точки маршруту зі звіту/чернетки, яких уже немає серед активних
    // (об'єкт закрили) — підтягуємо окремо, щоб не загубити
    const missingTravelIds = ((prefill && prefill.travel_object_ids) || [])
      .filter(id => id && !travelObjects.some(o => o.id === id));
    if (missingTravelIds.length) {
      const extra = await supaGet('objects', `id=in.(${Array.from(new Set(missingTravelIds)).join(',')})&select=id,name,short_name,is_base,status`);
      travelObjects = travelObjects.concat(extra || []);
    }
  } catch (e) {
    renderMessage('Помилка завантаження довідників: ' + e.message);
    return;
  }

  if (!myEquipment || myEquipment.length === 0) {
    renderMessage('За тобою не закріплено жодної техніки. Зверніться до адміністратора.');
    return;
  }

  const confirmedHoursMap = {};
  const tracksMotoHoursMap = {};
  const confirmedKmMap = {};
  const tracksOdometerMap = {};
  const twoOperatorsMap = {};
  myEquipment.forEach(ue => {
    confirmedHoursMap[ue.equipment.id] = ue.equipment.confirmed_hours;
    tracksMotoHoursMap[ue.equipment.id] = ue.equipment.tracks_moto_hours !== false;
    confirmedKmMap[ue.equipment.id] = ue.equipment.confirmed_km;
    tracksOdometerMap[ue.equipment.id] = ue.equipment.tracks_odometer === true;
    twoOperatorsMap[ue.equipment.id] = ue.equipment.allows_two_operators === true;
  });

  // (з 2026-10-14) "Основний + другий оператор" (укладач, фреза): галочка
  // "Я другий оператор" діє лише на техніці з allows_two_operators. Тоді, як і
  // при "Робота на базі", мотогодини й спідометр не вказуються (їх веде
  // основний оператор), години рахуються повністю. Обидві галочки можна
  // поставити разом.
  const isSecondOperator = () =>
    twoOperatorsMap[document.getElementById('equipment_id').value] === true &&
    document.getElementById('is_second_operator').checked;
  // Мотогодини / спідометр не вказуються: робота на базі або другий оператор
  const motoOff = () => document.getElementById('on_base_only').checked || isSecondOperator();

  // Якщо це редагування раніше відхиленого звіту — підтягуємо причину коригування,
  // щоб оператор одразу бачив, що саме треба виправити.
  let rejectionComment = null;
  if (isEdit && !adminCtx) {
    const comments = await fetchLatestRejectionComments([existingReport.id]);
    rejectionComment = comments[existingReport.id] || null;
  }

  const today = new Date().toISOString().split('T')[0];

  // Блок "Що ще було за зміну?": які розділи відкрити одразу (є дані
  // в чернетці / звіті, що редагується). Старі звіти без кнопок-позначок —
  // розділ відкривається, якщо в ньому є години або текст.
  const hasVal = v => v !== null && v !== undefined && v !== '' && Number(v) !== 0;
  const hasText = v => v !== null && v !== undefined && String(v).trim() !== '';
  const extraOn = {
    commute: !!prefill && (hasVal(prefill.commute_hours) || hasText(prefill.commute_route)),
    travel: !!prefill && (hasVal(prefill.travel_hours) || hasText(prefill.travel_route)),
    transport: !!prefill && !!prefill.transported_people,
    downtime: !!prefill && (hasVal(prefill.downtime_hours) || hasText(prefill.downtime_reason))
  };

  const equipmentOptions = myEquipment
    .map(ue => `<option value="${ue.equipment.id}"${prefill && prefill.equipment_id === ue.equipment.id ? ' selected' : ''}>${escHtml(ue.equipment.name)}</option>`)
    .join('');
  const objectOptions = objects
    .map(o => `<option value="${o.id}"${prefill && prefill.object_id === o.id ? ' selected' : ''}>${escHtml(o.name)}</option>`)
    .join('');

  // ---------- Перебазування: точки маршруту (з 2026-10-22) ----------
  // Кожна точка — об'єкт зі списку (бази з позначкою "Місце виїзду" —
  // першими). У звіт іде travel_object_ids (ID по порядку, для 1С) і текст
  // travel_route з коротких назв "Автобаза → Кричка-Росільна" — його далі
  // читають картки, Excel, Make і "Де техніка". Старі звіти з маршрутом,
  // вписаним вручну, лишаються як були, доки точки не оберуть зі списку.
  const travelLabel = o => (o.short_name && o.short_name.trim()) || o.name;
  const travelObjMap = {};
  travelObjects.forEach(o => { travelObjMap[o.id] = o; });
  const travelSorted = travelObjects.slice().sort((a, b) =>
    (a.is_base === b.is_base ? 0 : (a.is_base ? -1 : 1)) ||
    travelLabel(a).localeCompare(travelLabel(b), 'uk'));
  const travelDefaultBase = (travelSorted.find(o => o.is_base && o.status !== 'Закритий' && o.status !== 'Неактивний') || {}).id || '';
  const TRAVEL_MAX_POINTS = 4;   // звідки + до 2 проміжних + куди
  const travelLegacyRoute = (prefill && !(prefill.travel_object_ids || []).length && hasText(prefill.travel_route))
    ? String(prefill.travel_route).trim() : null;
  let travelPoints = (prefill && (prefill.travel_object_ids || []).length)
    ? prefill.travel_object_ids.slice()
    : (travelLegacyRoute ? ['', ''] : []);
  while (travelPoints.length === 1) travelPoints.push('');

  app.innerHTML = `
    ${topbarHtml(
      adminCtx ? `Редагування ${existingReport.id} (адмін)` : (isEdit ? 'Редагування звіту' : (isDraftContinuation ? 'Продовження чернетки' : 'Внести дані')),
      adminCtx ? `Оператор: ${escHtml(user.full_name)} · статус: ${escHtml(existingReport.status)}` : roleSubtitle(user)
    )}
    <div class="wrap">
    <div class="back-link" id="back-to-menu-form" style="margin:14px 0 0">← ${adminCtx ? 'Назад без збереження' : 'Назад до меню'}</div>
    ${adminCtx ? `<div class="hint-inline" style="margin-top:8px">Режим адміністратора: статус звіту не зміниться, оператор і відповідальний сповіщень не отримають. Старі дані збережуться в журналі коригувань.</div>` : ''}
    <div class="hint-inline" id="draft-save-status" style="margin-top:6px"></div>
    ${isDraftContinuation ? `<button type="button" id="delete-draft-btn" style="margin:4px 0 10px;background:none;border:1px solid var(--danger);color:var(--danger);padding:8px 14px;border-radius:4px;cursor:pointer">🗑 Видалити чернетку</button>` : ''}
    ${isEdit && !adminCtx ? `
      <div class="discrepancy-box" style="margin-top:14px">
        <div class="flag">⚠ ПРИЧИНА ПОВЕРНЕННЯ НА КОРИГУВАННЯ</div>
        ${rejectionComment || 'Причину не вказано.'}
      </div>
    ` : ''}
    <form id="report-form">

      <div class="section">
        <div class="section-title"><span class="n">1</span><span class="icon">🚜</span>Техніка та об'єкт</div>

        <label>Дата роботи</label>
        <input type="date" id="work_date" value="${prefill ? prefill.work_date : today}" required>

        <label>Техніка</label>
        <select id="equipment_id" required>${equipmentOptions}</select>

        <label>Об'єкт</label>
        <select id="object_id" required>${objectOptions}</select>

        <label>Замовник</label>
        <input type="text" id="customer_name" placeholder="Визначається автоматично, можна поправити">

        <label>Відповідальний за об'єкт</label>
        <select id="responsible_id" required></select>

        <div class="checkbox-row">
          <input type="checkbox" id="on_base_only"${prefill && !isDraftContinuation && prefill.start_hours == null && prefill.start_km == null && !prefill.is_second_operator ? ' checked' : ''}>
          <label for="on_base_only">Робота на базі / ремонт (тільки людиногодини)</label>
        </div>
        <div class="hint-inline">Познач, якщо сьогодні технікою не працювали по факту (стояла на базі, в ремонті тощо) — мотогодини й спідометр не вказуються, рахуються лише відпрацьовані години. Деталі вкажи в примітці.</div>

        <div id="second-operator-block" class="hidden">
          <div class="checkbox-row">
            <input type="checkbox" id="is_second_operator"${prefill && prefill.is_second_operator ? ' checked' : ''}>
            <label for="is_second_operator">👥 Я другий оператор (мотогодини веде інший)</label>
          </div>
          <div class="hint-inline">Познач, якщо сьогодні на цій техніці працювали вдвох і мотогодини вносить інший оператор. Мотогодини й спідометр тоді не вказуєш, години рахуються повністю. Хто з вас основний — домовтесь самі.</div>
        </div>
      </div>

      <div class="section">
        <div class="section-title"><span class="n">2</span><span class="icon">⏱️</span>Мотогодини</div>
        <div class="hint-inline hidden" id="moto-hours-disabled-note">Ця техніка не рахує мотогодини — поле недоступне.</div>

        <div class="row2">
          <div>
            <label>Початок</label>
            <input type="number" step="0.1" class="numeric" id="start_hours" required>
            <div class="hint-inline" id="start-hours-hint"></div>
          </div>
          <div>
            <label>Кінець</label>
            <input type="number" step="0.1" class="numeric" id="end_hours" value="${prefill ? prefill.end_hours : ''}" required>
            <div class="hint-inline" id="end-hours-hint"></div>
          </div>
        </div>

        <div class="discrepancy-box hidden" id="discrepancy-box">
          <div class="flag">⚠ ЗНАЧЕННЯ ВІДРІЗНЯЄТЬСЯ ВІД ОЧІКУВАНОГО</div>
          <label style="margin-top:0">Причина розбіжності</label>
          <textarea id="start_hours_note" placeholder="Наприклад: лічильник скинуто, попередній запис невірний тощо">${prefill && prefill.start_hours_note ? escHtml(prefill.start_hours_note) : ''}</textarea>
        </div>

        <!-- (з 2026-12-05) мотогодин більше, ніж часу роботи — лише з причиною -->
        <div class="discrepancy-box hidden" id="moto-over-box">
          <div class="flag">⚠ МОТОГОДИН БІЛЬШЕ, НІЖ ЧАСУ РОБОТИ</div>
          <div id="moto-over-text" style="font-size:13px;margin-bottom:6px"></div>
          <label style="margin-top:0">Чому мотогодин більше?</label>
          <textarea id="moto_over_reason" placeholder="Наприклад: паралельно з іншою технікою, холостий хід — проблема з акумулятором">${prefill && prefill.moto_over_reason ? escHtml(prefill.moto_over_reason) : ''}</textarea>
        </div>
      </div>

      <div class="section hidden" id="odometer-section">
        <div class="section-title"><span class="n">3</span><span class="icon">🛣️</span>Показники спідометра</div>

        <div class="row2">
          <div>
            <label>Початок, км</label>
            <input type="number" step="0.1" class="numeric" id="start_km">
            <div class="hint-inline" id="start-km-hint"></div>
          </div>
          <div>
            <label>Кінець, км</label>
            <input type="number" step="0.1" class="numeric" id="end_km" value="${prefill ? prefill.end_km : ''}">
            <div class="hint-inline" id="end-km-hint"></div>
          </div>
        </div>
      </div>

      <div class="section">
        <div class="section-title"><span class="n">4</span><span class="icon">🕐</span>Час роботи</div>

        <div class="row2">
          <div>
            <label>Початок</label>
            <input type="text" inputmode="numeric" id="start_time" placeholder="ГГ:ХВ" maxlength="5" value="${timeInputValue(prefill && prefill.start_time)}" required>
          </div>
          <div>
            <label>Кінець</label>
            <input type="text" inputmode="numeric" id="end_time" placeholder="ГГ:ХВ" maxlength="5" value="${timeInputValue(prefill && prefill.end_time)}" required>
          </div>
        </div>
        <div class="hint-inline">Вводь час вручну у форматі ГГ:ХВ, наприклад 07:45</div>
        <div class="hint-inline"><b>Тільки робота на об'єкті:</b> коли почав і коли закінчив на об'єкті. Дорогу, перебазування і перевезення людей сюди не включай — їх вкажи окремо нижче.</div>
        <label>Обід, год</label>
        <input type="number" step="0.1" id="lunch_hours" value="${prefill ? prefill.lunch_hours : '0'}">
      </div>

      <div class="section">
        <div class="section-title"><span class="n">5</span><span class="icon">➕</span>Що ще було за зміну?</div>
        <div class="hint-inline" style="margin-top:0">Натисни, якщо було, — відкриються поля. Якщо нічого з цього не було, просто пропусти.</div>

        <!-- Стан кнопок зберігається в прихованих галочках (їх читають автозбереження і перевірка) -->
        <input type="checkbox" id="has_commute" class="hidden"${extraOn.commute ? ' checked' : ''}>
        <input type="checkbox" id="has_travel" class="hidden"${extraOn.travel ? ' checked' : ''}>
        <input type="checkbox" id="transported_people" class="hidden"${extraOn.transport ? ' checked' : ''}>
        <input type="checkbox" id="has_downtime" class="hidden"${extraOn.downtime ? ' checked' : ''}>

        <div class="extra-chips">
          <button type="button" class="extra-chip" data-extra="has_commute">🚐 Дорога на роботу</button>
          <button type="button" class="extra-chip" data-extra="has_travel">🚗 Перебазування</button>
          <button type="button" class="extra-chip" data-extra="transported_people">🚌 Перевезення людей</button>
          <button type="button" class="extra-chip" data-extra="has_downtime">⏸ Простій</button>
        </div>

        <div class="extra-block hidden" id="commute-block">
          <div class="extra-title">🚐 Дорога на роботу і назад</div>
          <label>Маршрут</label>
          <input type="text" id="commute_route" placeholder="Звідки → куди, напр. Надвірна → Пасічна" value="${prefill && prefill.commute_route ? escHtml(prefill.commute_route) : ''}">
          <label>Години (туди й назад разом)</label>
          <input type="number" step="0.1" id="commute_hours" value="${prefill && prefill.commute_hours ? prefill.commute_hours : ''}">
          <div class="hint-inline">Години дороги рахуються окремо від роботи на об'єкті.</div>
        </div>

        <div class="extra-block hidden" id="travel-block">
          <div class="extra-title">🚗 Перебазування техніки</div>
          <div id="travel-points"></div>
          <div class="travel-actions">
            <button type="button" class="travel-btn" id="travel-add-point">+ Проміжна точка</button>
            <button type="button" class="travel-btn" id="travel-swap">⇅ Поміняти</button>
          </div>
          <div class="travel-route-preview hidden" id="travel-route-preview"></div>
          ${travelLegacyRoute ? `<div class="hint-inline" id="travel-legacy-hint">Раніше вписано вручну: «${escHtml(travelLegacyRoute)}». Обери точки зі списку або залиш як є.</div>` : ''}
          <div class="hint-inline">Обери зі списку, звідки й куди перевезли техніку. Немає потрібного місця — попроси відповідального додати об'єкт. За маршрутом адміністратор бачить, де зараз техніка.</div>
          <label>Години (якщо їхав разом із технікою)</label>
          <input type="number" step="0.1" id="travel_hours" value="${prefill && prefill.travel_hours ? prefill.travel_hours : ''}">
          <div class="hint-inline">Техніку забрав трал без тебе — години не вказуй, лише маршрут. Якщо їхав разом із технікою — вкажи години, вони рахуються окремо від роботи на об'єкті.</div>
        </div>

        <div class="extra-block hidden" id="transport-block">
          <div class="extra-title">🚌 Перевезення людей (автобус)</div>
          <label>Маршрут</label>
          <input type="text" id="transport_route" placeholder="Звідки → куди" value="${prefill && prefill.transport_route ? escHtml(prefill.transport_route) : ''}">
          <label>Години</label>
          <input type="number" step="0.1" id="transport_hours" value="${prefill && prefill.transport_hours ? prefill.transport_hours : ''}">
          <div class="hint-inline">Години перевезення рахуються окремо від роботи на об'єкті.</div>
        </div>

        <div class="extra-block hidden" id="downtime-block">
          <div class="extra-title">⏸ Простій</div>
          <label>Години</label>
          <input type="number" step="0.1" id="downtime_hours" value="${prefill && prefill.downtime_hours ? prefill.downtime_hours : ''}">
          <label>Причина</label>
          <input type="text" id="downtime_reason" value="${prefill && prefill.downtime_reason ? escHtml(prefill.downtime_reason) : ''}">
          <div class="hint-inline">Простій записується для інформації — від годин нічого не віднімається.</div>
        </div>
      </div>

      <div class="section">
        <div class="section-title"><span class="n">6</span><span class="icon">⛽</span>Заправка та поломки</div>
        <label>Заправка, л</label>
        <input type="number" step="0.1" id="fueling_liters" value="${prefill ? (prefill.fueling_liters || 0) : '0'}">
        <label>Звідки заправились</label>
        <input type="text" id="fueling_source" placeholder="Наша заправна станція / з іншої техніки / каністри тощо" value="${prefill && prefill.fueling_source ? escHtml(prefill.fueling_source) : ''}">
        <div class="hint-inline hidden" id="second-operator-fuel-hint">👥 Заправку вносить хтось один з вас — не дублюй, якщо її вже вказав інший оператор.</div>

        <div class="checkbox-row">
          <input type="checkbox" id="has_breakdown"${prefill && prefill.has_breakdown ? ' checked' : ''}>
          <label for="has_breakdown">Була поломка</label>
        </div>

        <div id="repair-block" class="${prefill && prefill.has_breakdown ? '' : 'hidden'}">
          <label>Опис поломки</label>
          <textarea id="breakdown_description" placeholder="Що сталось, який вузол/компонент">${prefill && prefill.breakdown_description ? escHtml(prefill.breakdown_description) : ''}</textarea>
          <label>Ремонт, год</label>
          <input type="number" step="0.1" id="repair_hours" value="${prefill ? (prefill.repair_hours || 0) : '0'}">
          <div class="hint-inline">Ремонт понад 0,5 год віднімається від роботи на об'єкті й рахується окремо.</div>
        </div>
      </div>

      <div class="section">
        <div class="section-title"><span class="n">7</span><span class="icon">📝</span>Примітка</div>
        <textarea id="operator_note" placeholder="Довільний коментар до звіту">${prefill && prefill.operator_note ? escHtml(prefill.operator_note) : ''}</textarea>
      </div>

      <button type="submit" id="submit-btn">Перевірити звіт</button>
      <div class="error-text hidden" id="error-box"></div>

    </form>
    </div>
  `;

  document.getElementById('back-to-menu-form').addEventListener('click', async (e) => {
    if (adminCtx) {
      clearTimeout(autosaveTimer);
      adminCtx.onDone();
      return;
    }
    if (!isEdit) {
      // Спершу дописати чернетку (не довше 5 с, щоб не зависнути без мережі)
      const backEl = e.currentTarget;
      if (backEl.dataset.busy) return;
      backEl.dataset.busy = '1';
      backEl.textContent = 'Збереження чернетки...';
      await Promise.race([flushDraft(), new Promise(r => setTimeout(r, 5000))]);
    }
    clearTimeout(autosaveTimer);
    renderOperatorHome(user);
  });

  document.getElementById('has_breakdown').addEventListener('change', (e) => {
    document.getElementById('repair-block').classList.toggle('hidden', !e.target.checked);
  });

  // Кнопки "Що ще було за зміну?": натискання перемикає приховану галочку
  // й показує/ховає розділ. Введені значення при вимкненні не стираються
  // з полів (якщо натиснув випадково — натисни ще раз), але у звіт і
  // чернетку потрапляють лише увімкнені розділи.
  const EXTRA_BLOCKS = {
    has_commute: 'commute-block',
    has_travel: 'travel-block',
    transported_people: 'transport-block',
    has_downtime: 'downtime-block'
  };
  function syncExtraBlocks() {
    document.querySelectorAll('#report-form .extra-chip').forEach(chip => {
      const on = document.getElementById(chip.dataset.extra).checked;
      chip.classList.toggle('on', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
      document.getElementById(EXTRA_BLOCKS[chip.dataset.extra]).classList.toggle('hidden', !on);
    });
  }
  document.querySelectorAll('#report-form .extra-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const box = document.getElementById(chip.dataset.extra);
      box.checked = !box.checked;
      syncExtraBlocks();
      box.dispatchEvent(new Event('change', { bubbles: true })); // → автозбереження
      if (box.checked) {
        const firstInput = document.querySelector(`#${EXTRA_BLOCKS[chip.dataset.extra]}`).querySelector('select, input');
        if (firstInput) firstInput.focus();
      }
    });
  });
  syncExtraBlocks();

  // ---------- Перебазування: вибір точок маршруту ----------
  const travelPointsEl = document.getElementById('travel-points');

  function travelOptionsHtml(selectedId) {
    const opt = o => `<option value="${o.id}"${o.id === selectedId ? ' selected' : ''}>${escHtml(travelLabel(o))}${o.status && o.status !== 'Активний' ? ' — ' + escHtml(String(o.status).toLowerCase()) : ''}</option>`;
    const bases = travelSorted.filter(o => o.is_base);
    const others = travelSorted.filter(o => !o.is_base);
    return `<option value="">— обери —</option>` +
      (bases.length ? `<optgroup label="Місця виїзду">${bases.map(opt).join('')}</optgroup>` : '') +
      (others.length ? `<optgroup label="Об'єкти">${others.map(opt).join('')}</optgroup>` : '');
  }

  // Текст маршруту з обраних точок: "Автобаза → Кричка-Росільна → Автобаза"
  function travelRouteText(ids) {
    return ids.filter(Boolean).map(id => travelObjMap[id] ? travelLabel(travelObjMap[id]) : id).join(' → ');
  }

  function renderTravelPoints() {
    const last = travelPoints.length - 1;
    travelPointsEl.innerHTML = travelPoints.map((id, i) => `
      ${i > 0 ? '<div class="travel-arrow">↓</div>' : ''}
      <div class="travel-point-label">${i === 0 ? 'Звідки' : (i === last ? 'Куди' : 'Через')}</div>
      <div class="travel-point-row">
        <select data-travel-idx="${i}">${travelOptionsHtml(id)}</select>
        ${i > 0 && i < last ? `<button type="button" class="travel-remove" data-travel-remove="${i}" aria-label="Прибрати точку">✕</button>` : ''}
      </div>
    `).join('');
    document.getElementById('travel-add-point').classList.toggle('hidden', travelPoints.length >= TRAVEL_MAX_POINTS);
    const preview = document.getElementById('travel-route-preview');
    const chosen = travelPoints.filter(Boolean);
    preview.textContent = chosen.length >= 2 ? travelRouteText(travelPoints) : '';
    preview.classList.toggle('hidden', chosen.length < 2);
  }

  // Зміна точок кнопками — сповістити форму, щоб спрацювало автозбереження
  function travelChanged() {
    renderTravelPoints();
    travelPointsEl.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Увімкнули "Перебазування" вперше — "Звідки" = база, "Куди" = об'єкт звіту
  function ensureDefaultTravelPoints() {
    if (travelPoints.length) return;
    const objectId = document.getElementById('object_id').value;
    const to = travelObjMap[objectId] && objectId !== travelDefaultBase ? objectId : '';
    travelPoints = [travelDefaultBase, to];
  }

  travelPointsEl.addEventListener('change', (e) => {
    const idx = e.target.dataset && e.target.dataset.travelIdx;
    if (idx === undefined) return;
    travelPoints[Number(idx)] = e.target.value;
    renderTravelPoints();
  });
  travelPointsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-travel-remove]');
    if (!btn) return;
    travelPoints.splice(Number(btn.dataset.travelRemove), 1);
    travelChanged();
  });
  document.getElementById('travel-add-point').addEventListener('click', () => {
    if (travelPoints.length >= TRAVEL_MAX_POINTS) return;
    travelPoints.splice(travelPoints.length - 1, 0, '');
    travelChanged();
  });
  document.getElementById('travel-swap').addEventListener('click', () => {
    travelPoints.reverse();
    travelChanged();
  });
  document.getElementById('has_travel').addEventListener('change', (e) => {
    if (e.target.checked) {
      ensureDefaultTravelPoints();
      renderTravelPoints();
    }
  });
  if (document.getElementById('has_travel').checked) ensureDefaultTravelPoints();
  renderTravelPoints();

  // Результат для звіту: { ids, route } або { error }. Порожні точки при
  // старому маршруті, вписаному вручну, — лишаємо той текст.
  function travelResult() {
    if (travelPoints.every(id => !id) && travelLegacyRoute) return { ids: null, route: travelLegacyRoute };
    if (travelPoints.length < 2 || travelPoints.some(id => !id)) {
      return { error: 'Обери всі точки маршруту перебазування зі списку (зайву проміжну точку прибери ✕) або вимкни кнопку «Перебазування».' };
    }
    for (let i = 1; i < travelPoints.length; i++) {
      if (travelPoints[i] === travelPoints[i - 1]) {
        return { error: 'Дві сусідні точки маршруту перебазування однакові — перевір «Звідки» і «Куди».' };
      }
    }
    return { ids: travelPoints.slice(), route: travelRouteText(travelPoints) };
  }

  // Підказка і автопідстановка початкових мотогодин при виборі техніки
  function applySuggestedStartHours() {
    const equipmentId = document.getElementById('equipment_id').value;
    const confirmed = confirmedHoursMap[equipmentId];
    const startInput = document.getElementById('start_hours');
    const hint = document.getElementById('start-hours-hint');

    startInput.dataset.suggested = confirmed;
    startInput.value = confirmed;
    hint.innerHTML = `Підтверджене значення техніки: <b>${confirmed}</b>`;
    checkDiscrepancy();
  }

  // Вмикає/вимикає поля мотогодин залежно від того, чи техніка їх взагалі
  // рахує (tracks_moto_hours). Для техніки без мотогодин (наприклад,
  // водовозки без справного спідометра) поля стають неактивними й
  // необов'язковими, замість того щоб змушувати оператора вводити фіктивні дані.
  function applyMotoHoursAvailability() {
    const equipmentId = document.getElementById('equipment_id').value;
    const tracksMotoHours = !motoOff() && tracksMotoHoursMap[equipmentId] !== false;

    const startInput = document.getElementById('start_hours');
    const endInput = document.getElementById('end_hours');
    const startHint = document.getElementById('start-hours-hint');
    const endHint = document.getElementById('end-hours-hint');
    const disabledNote = document.getElementById('moto-hours-disabled-note');
    const box = document.getElementById('discrepancy-box');

    if (tracksMotoHours) {
      startInput.disabled = false;
      endInput.disabled = false;
      startInput.required = true;
      endInput.required = true;
      disabledNote.classList.add('hidden');
      applySuggestedStartHours();
    } else {
      startInput.disabled = true;
      endInput.disabled = true;
      startInput.required = false;
      endInput.required = false;
      startInput.value = '';
      endInput.value = '';
      delete startInput.dataset.suggested;
      startHint.textContent = '';
      endHint.textContent = '';
      box.classList.add('hidden');
      disabledNote.textContent = isSecondOperator()
        ? '👥 Ти другий оператор — мотогодини й спідометр вносить основний оператор.'
        : (document.getElementById('on_base_only').checked
          ? 'Робота на базі / ремонт — мотогодини не вказуються.'
          : 'Ця техніка не рахує мотогодини — поле недоступне.');
      disabledNote.classList.remove('hidden');
    }
  }

  // Галочка "Я другий оператор" — лише для техніки з позначкою
  // "Може працювати з двома операторами"; підказка біля заправки — коли
  // галочку поставлено
  function applySecondOperatorAvailability() {
    const allowed = twoOperatorsMap[document.getElementById('equipment_id').value] === true;
    document.getElementById('second-operator-block').classList.toggle('hidden', !allowed);
    document.getElementById('second-operator-fuel-hint').classList.toggle('hidden', !isSecondOperator());
  }

  function checkDiscrepancy() {
    const startInput = document.getElementById('start_hours');
    if (startInput.disabled) return;
    const suggested = parseFloat(startInput.dataset.suggested);
    const current = parseFloat(startInput.value);
    const box = document.getElementById('discrepancy-box');
    // Адмін виправляє вже поданий звіт — розбіжність з поточними м/г техніки
    // тут очікувана, причина не вимагається
    const isDifferent = !adminCtx && !isNaN(current) && !isNaN(suggested) && Math.abs(current - suggested) > HOURS_EPSILON;
    box.classList.toggle('hidden', !isDifferent);
  }

  // Вмикає/вимикає блок "Показники спідометра" залежно від tracks_odometer
  // обраної техніки. На відміну від мотогодин, тут немає розбіжностей —
  // просто підставляємо підтверджене значення як початок.
  function applyOdometerAvailability() {
    const equipmentId = document.getElementById('equipment_id').value;
    const tracksOdometer = !motoOff() && tracksOdometerMap[equipmentId] === true;

    const section = document.getElementById('odometer-section');
    const startInput = document.getElementById('start_km');
    const endInput = document.getElementById('end_km');
    const startHint = document.getElementById('start-km-hint');
    const endHint = document.getElementById('end-km-hint');

    if (tracksOdometer) {
      section.classList.remove('hidden');
      startInput.required = true;
      endInput.required = true;
      const confirmed = confirmedKmMap[equipmentId];
      startInput.dataset.suggested = confirmed;
      startInput.value = confirmed;
      startHint.innerHTML = `Підтверджене значення техніки: <b>${confirmed}</b>`;
    } else {
      section.classList.add('hidden');
      startInput.required = false;
      endInput.required = false;
      startInput.value = '';
      endInput.value = '';
      delete startInput.dataset.suggested;
      startHint.textContent = '';
      endHint.textContent = '';
    }
  }

  function checkEndKm() {
    const startInput = document.getElementById('start_km');
    if (!tracksOdometerMap[document.getElementById('equipment_id').value]) return;
    const start = parseFloat(startInput.value);
    const end = parseFloat(document.getElementById('end_km').value);
    const hint = document.getElementById('end-km-hint');
    if (!isNaN(start) && !isNaN(end) && end < start) {
      hint.innerHTML = `<span style="color: var(--danger)">⚠ Менше за початкові (${start})</span>`;
    } else {
      hint.textContent = '';
    }
  }
  document.getElementById('end_km').addEventListener('input', checkEndKm);

  document.getElementById('equipment_id').addEventListener('change', () => {
    applySecondOperatorAvailability();
    applyMotoHoursAvailability();
    applyOdometerAvailability();
  });
  document.getElementById('on_base_only').addEventListener('change', () => {
    applyMotoHoursAvailability();
    applyOdometerAvailability();
  });
  document.getElementById('is_second_operator').addEventListener('change', () => {
    applySecondOperatorAvailability();
    applyMotoHoursAvailability();
    applyOdometerAvailability();
  });
  document.getElementById('start_hours').addEventListener('input', () => { checkDiscrepancy(); checkEndHours(); });

  applySecondOperatorAvailability();
  applyMotoHoursAvailability();
  applyOdometerAvailability();

  // Якщо є чернетка (редагування або повернення з перегляду) — підставляємо
  // реальне значення, яке оператор вводив раніше (могло відрізнятись від
  // підтвердженого техніки). Лише для техніки, яка рахує мотогодини, і якщо
  // це не був звіт "тільки людиногодини" чи звіт другого оператора.
  if (prefill && !motoOff() && tracksMotoHoursMap[document.getElementById('equipment_id').value] !== false) {
    document.getElementById('start_hours').value = prefill.start_hours;
    checkDiscrepancy();
  }
  if (prefill && !motoOff() && tracksOdometerMap[document.getElementById('equipment_id').value] === true) {
    document.getElementById('start_km').value = prefill.start_km;
    checkEndKm();
  }

  function checkEndHours() {
    const startInput = document.getElementById('start_hours');
    if (startInput.disabled) return;
    const start = parseFloat(startInput.value);
    const end = parseFloat(document.getElementById('end_hours').value);
    const hint = document.getElementById('end-hours-hint');
    if (!isNaN(start) && !isNaN(end) && end < start) {
      hint.innerHTML = `<span style="color: var(--danger)">⚠ Менше за початкові (${start})</span>`;
    } else {
      hint.textContent = '';
    }
  }
  document.getElementById('end_hours').addEventListener('input', checkEndHours);
  checkEndHours();

  // (з 2026-12-05) Мотогодини більші за час роботи (+ перебазування) — показати
  // поле причини. Без причини звіт не подасться (і в базі теж).
  function motoOverInfo() {
    const startInput = document.getElementById('start_hours');
    if (startInput.disabled) return null;
    const moto = parseFloat(document.getElementById('end_hours').value) - parseFloat(startInput.value);
    const st = document.getElementById('start_time').value.trim();
    const en = document.getElementById('end_time').value.trim();
    const re = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (isNaN(moto) || !re.test(st) || !re.test(en)) return null;
    let diff = (Number(en.slice(0, 2)) + Number(en.slice(3)) / 60) - (Number(st.slice(0, 2)) + Number(st.slice(3)) / 60);
    if (diff < 0) diff += 24;
    const travel = document.getElementById('has_travel').checked ? (parseFloat(document.getElementById('travel_hours').value) || 0) : 0;
    const allowed = round2(diff + travel);
    return { moto: round2(moto), diff: round2(diff), travel, over: round2(moto) > allowed + 0.001 };
  }
  function checkMotoOver() {
    const info = motoOverInfo();
    const box = document.getElementById('moto-over-box');
    const on = !!(info && info.over);
    box.classList.toggle('hidden', !on);
    if (on) {
      document.getElementById('moto-over-text').textContent =
        `Мотогодин ${hoursUA(info.moto)}, а час роботи ${hoursUA(info.diff)} год` +
        (info.travel ? ` + перебазування ${hoursUA(info.travel)} год` : '') +
        '. Якщо так і було (паралельна робота, холостий хід) — напиши чому. Інакше перевір мотогодини або час.';
    }
  }
  ['start_hours', 'end_hours', 'start_time', 'end_time', 'travel_hours'].forEach(id =>
    document.getElementById(id).addEventListener('input', checkMotoOver));
  document.getElementById('has_travel').addEventListener('change', checkMotoOver);
  checkMotoOver();

  // Автоформатування ручного вводу часу (ГГ:ХВ) — користувач вводить лише цифри,
  // двокрапка підставляється автоматично.
  function attachTimeAutoFormat(inputEl) {
    inputEl.addEventListener('input', () => {
      let digits = inputEl.value.replace(/\D/g, '').slice(0, 4);
      if (digits.length >= 3) {
        inputEl.value = digits.slice(0, 2) + ':' + digits.slice(2);
      } else {
        inputEl.value = digits;
      }
    });
  }
  attachTimeAutoFormat(document.getElementById('start_time'));
  attachTimeAutoFormat(document.getElementById('end_time'));

  // Автовизначення замовника і списку відповідальних при виборі об'єкта
  function applySuggestedCustomer() {
    const objectId = document.getElementById('object_id').value;
    const selectedObject = objects.find(o => o.id === objectId);
    document.getElementById('customer_name').value = selectedObject?.customers?.name || '';
  }

  async function updateResponsibleOptions() {
    const objectId = document.getElementById('object_id').value;
    const respSelect = document.getElementById('responsible_id');
    respSelect.innerHTML = '<option value="">Завантаження...</option>';
    try {
      const links = await supaGet(
        'object_responsible',
        `object_id=eq.${objectId}&status=eq.Активний&select=user_id,users(full_name,role)`
      );
      if (links && links.length > 0) {
        respSelect.innerHTML = links
          .map(l => `<option value="${l.user_id}">${escHtml(l.users.full_name)} (${escHtml(l.users.role)})</option>`)
          .join('');
        if (prefill && prefill.responsible_id && links.some(l => l.user_id === prefill.responsible_id)) {
          respSelect.value = prefill.responsible_id;
        }
      } else {
        respSelect.innerHTML = '<option value="">Не призначено</option>';
      }
    } catch (e) {
      respSelect.innerHTML = '<option value="">Помилка визначення</option>';
    }
  }

  document.getElementById('object_id').addEventListener('change', () => {
    applySuggestedCustomer();
    updateResponsibleOptions();
  });

  // Початкове заповнення при відкритті форми: якщо є чернетка — зберігаємо
  // раніше введений замовник (якщо оператор його правив вручну), інакше — з об'єкта.
  if (prefill && prefill.customer_name) {
    document.getElementById('customer_name').value = prefill.customer_name;
  } else {
    applySuggestedCustomer();
  }
  await updateResponsibleOptions();

  // ---------- Автозбереження чернетки ----------
  // Періодично (з паузою після останньої дії оператора) зберігає поточний
  // стан форми в daily_reports зі статусом "Чернетка" — без валідації, щоб
  // оператор міг заповнити частину даних, вийти, і повернутись пізніше.
  // Реальна відправка (валідація, статус "Очікує відповідального") лишається
  // виключно в обробнику submit нижче.

  function setDraftStatus(text) {
    const el = document.getElementById('draft-save-status');
    if (el) el.textContent = text;
  }

  function saveDraft() {
    hasUnsavedChanges = false;   // значення полів читаються в момент запису — нові зміни знову поставлять прапорець
    const run = draftSaveChain.then(saveDraftNow);
    draftSaveChain = run.catch(() => {});
    return run;
  }

  // Зберегти негайно, якщо є незбережені зміни; інакше — дочекатись
  // збереження, що вже виконується.
  function flushDraft() {
    clearTimeout(autosaveTimer);
    if (hasUnsavedChanges) return saveDraft();
    return draftSaveChain;
  }

  async function saveDraftNow() {
    if (!reportFormEl || !reportFormEl.isConnected) return; // форму вже закрито/замінено іншим екраном
    const equipmentId = document.getElementById('equipment_id').value;
    const objectId = document.getElementById('object_id').value;
    if (!equipmentId || !objectId) return; // ще нема з чим зберігати чернетку

    const num = (id) => {
      const v = parseFloat(document.getElementById(id)?.value);
      return isNaN(v) ? null : v;
    };

    const tracksMotoHours = !motoOff() && tracksMotoHoursMap[equipmentId] !== false;
    const tracksOdometer = !motoOff() && tracksOdometerMap[equipmentId] === true;
    const hasBreakdown = document.getElementById('has_breakdown').checked;
    const transportedPeople = document.getElementById('transported_people').checked;
    const hasCommute = document.getElementById('has_commute').checked;
    const hasTravel = document.getElementById('has_travel').checked;
    const hasDowntime = document.getElementById('has_downtime').checked;
    const txt = (id) => document.getElementById(id).value.trim() || null;

    const draftPayload = {
      work_date: document.getElementById('work_date').value || today,
      operator_id: user.id,
      equipment_id: equipmentId,
      object_id: objectId,
      customer_name: document.getElementById('customer_name').value.trim() || null,
      responsible_id: document.getElementById('responsible_id').value || null,
      start_hours: tracksMotoHours ? num('start_hours') : null,
      end_hours: tracksMotoHours ? num('end_hours') : null,
      start_hours_note: document.getElementById('start_hours_note')?.value.trim() || null,
      moto_over_reason: document.getElementById('moto_over_reason')?.value.trim() || null,
      is_second_operator: isSecondOperator(),
      start_km: tracksOdometer ? num('start_km') : null,
      end_km: tracksOdometer ? num('end_km') : null,
      start_time: draftTimeValue(document.getElementById('start_time').value),
      end_time: draftTimeValue(document.getElementById('end_time').value),
      lunch_hours: num('lunch_hours') || 0,
      commute_hours: hasCommute ? (num('commute_hours') || 0) : 0,
      commute_route: hasCommute ? txt('commute_route') : null,
      travel_hours: hasTravel ? (num('travel_hours') || 0) : 0,
      // У чернетку — те, що вже обрано (без перевірки повноти)
      travel_object_ids: hasTravel && travelPoints.some(Boolean) ? travelPoints.filter(Boolean) : null,
      travel_route: hasTravel ? (travelPoints.some(Boolean) ? travelRouteText(travelPoints) : travelLegacyRoute) : null,
      transported_people: transportedPeople,
      transport_route: transportedPeople ? txt('transport_route') : null,
      transport_hours: transportedPeople ? num('transport_hours') : null,
      downtime_hours: hasDowntime ? (num('downtime_hours') || 0) : 0,
      downtime_reason: hasDowntime ? txt('downtime_reason') : null,
      fueling_liters: num('fueling_liters') || 0,
      fueling_source: document.getElementById('fueling_source').value || null,
      has_breakdown: hasBreakdown,
      breakdown_description: hasBreakdown ? (document.getElementById('breakdown_description').value.trim() || null) : null,
      repair_hours: hasBreakdown ? (num('repair_hours') || 0) : 0,
      operator_note: document.getElementById('operator_note').value || null,
      status: 'Чернетка'
    };

    try {
      setDraftStatus('Збереження чернетки...');
      if (currentDraftId) {
        await supaUpdate('daily_reports', `id=eq.${currentDraftId}`, draftPayload);
      } else {
        currentDraftId = await supaRpc('next_id', { p_prefix: 'REP' });
        draftPayload.id = currentDraftId;
        draftPayload.submitted_at = null;
        await supaInsert('daily_reports', draftPayload);
      }
      const now = new Date();
      setDraftStatus(`Чернетку збережено о ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
    } catch (e) {
      setDraftStatus(draftSaveErrorText(e));
    }
  }

  function scheduleAutosave() {
    hasUnsavedChanges = true;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(saveDraft, 2500);
  }

  // Автозбереження вимкнене для редагування вже поданого (і відхиленого)
  // звіту — це не чернетка, а реальний звіт, що чекає повторної відправки
  // через звичайний флоу коригування, без проміжного статусу "Чернетка".
  if (!isEdit) {
    reportFormEl = document.getElementById('report-form');
    reportFormEl.addEventListener('input', scheduleAutosave);
    reportFormEl.addEventListener('change', scheduleAutosave);

    // Згорнули Telegram / закрили Mini App — зберегти одразу, не чекаючи 2,5 с.
    // Коли форму вже замінено іншим екраном, обробники прибирають себе самі.
    const onHide = () => {
      if (!reportFormEl.isConnected) {
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('pagehide', onHide);
        return;
      }
      flushDraft();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onHide();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onHide);
  }

  const deleteDraftBtn = document.getElementById('delete-draft-btn');
  if (deleteDraftBtn) {
    deleteDraftBtn.addEventListener('click', async () => {
      if (!confirm('Видалити цю чернетку без збереження?')) return;
      deleteDraftBtn.disabled = true;
      deleteDraftBtn.textContent = 'Видалення...';
      try {
        await supaDelete('daily_reports', `id=eq.${currentDraftId}`);
        renderOperatorHome(user);
      } catch (e) {
        alert('Помилка видалення: ' + e.message);
        deleteDraftBtn.disabled = false;
        deleteDraftBtn.textContent = '🗑 Видалити чернетку';
      }
    });
  }

  // Відправка форми — валідація і перехід на екран перевірки звіту
  // (запис у базу відбувається пізніше, з екрана перегляду).
  document.getElementById('report-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearTimeout(autosaveTimer);
    const submitBtn = document.getElementById('submit-btn');
    const errorBox = document.getElementById('error-box');
    errorBox.classList.add('hidden');

    try {
      const responsibleId = document.getElementById('responsible_id').value;
      if (!responsibleId) {
        throw new Error('Оберіть відповідального за цей об\'єкт.');
      }

      const equipmentId = document.getElementById('equipment_id').value;
      const tracksMotoHours = !motoOff() && tracksMotoHoursMap[equipmentId] !== false;

      let startHoursVal = null;
      let endHoursVal = null;
      let startHoursNote = null;

      if (tracksMotoHours) {
        const discrepancyVisible = !document.getElementById('discrepancy-box').classList.contains('hidden');
        const noteVal = document.getElementById('start_hours_note').value.trim();
        if (discrepancyVisible && !noteVal) {
          throw new Error('Вкажи причину розбіжності мотогодин перед відправкою.');
        }

        startHoursVal = parseFloat(document.getElementById('start_hours').value);
        endHoursVal = parseFloat(document.getElementById('end_hours').value);
        if (endHoursVal < startHoursVal) {
          throw new Error('Кінцеві мотогодини не можуть бути меншими за початкові.');
        }
        startHoursNote = discrepancyVisible ? noteVal : null;
      }

      const tracksOdometer = !motoOff() && tracksOdometerMap[equipmentId] === true;
      let startKmVal = null;
      let endKmVal = null;

      if (tracksOdometer) {
        startKmVal = parseFloat(document.getElementById('start_km').value);
        endKmVal = parseFloat(document.getElementById('end_km').value);
        if (isNaN(startKmVal) || isNaN(endKmVal)) {
          throw new Error('Вкажи показники спідометра (початок і кінець).');
        }
        if (endKmVal < startKmVal) {
          throw new Error('Кінцеві кілометри не можуть бути меншими за початкові.');
        }
      }

      const hasBreakdown = document.getElementById('has_breakdown').checked;
      const breakdownDescription = document.getElementById('breakdown_description').value.trim();
      if (hasBreakdown && !breakdownDescription) {
        throw new Error('Опиши, що сталось при поломці.');
      }

      const transportedPeople = document.getElementById('transported_people').checked;
      const transportRoute = document.getElementById('transport_route').value.trim();
      const transportHours = parseFloat(document.getElementById('transport_hours').value) || 0;
      if (transportedPeople && (!transportRoute || transportHours <= 0)) {
        throw new Error('Вкажи маршрут і години перевезення людей.');
      }

      // Розділи "Що ще було за зміну?": якщо кнопку натиснуто — поля обов'язкові
      const hasCommute = document.getElementById('has_commute').checked;
      const commuteRoute = document.getElementById('commute_route').value.trim();
      const commuteHours = hasCommute ? (parseFloat(document.getElementById('commute_hours').value) || 0) : 0;
      if (hasCommute && (!commuteRoute || commuteHours <= 0)) {
        throw new Error('Вкажи маршрут і години дороги на роботу (або вимкни кнопку «Дорога на роботу»).');
      }
      // Перебазування: маршрут обов'язковий, години — лише якщо оператор їхав
      // разом із технікою (трал без оператора = 0 год, 2026-10-02)
      const hasTravel = document.getElementById('has_travel').checked;
      const travel = hasTravel ? travelResult() : { ids: null, route: null };
      if (travel.error) {
        throw new Error(travel.error);
      }
      if (hasTravel && (parseFloat(document.getElementById('travel_hours').value) || 0) < 0) {
        throw new Error('Години перебазування не можуть бути від\'ємними.');
      }
      const hasDowntime = document.getElementById('has_downtime').checked;
      const downtimeHours = hasDowntime ? (parseFloat(document.getElementById('downtime_hours').value) || 0) : 0;
      const downtimeReason = document.getElementById('downtime_reason').value.trim();
      if (hasDowntime && (downtimeHours <= 0 || !downtimeReason)) {
        throw new Error('Вкажи години і причину простою (або вимкни кнопку «Простій»).');
      }

      const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
      const startTime = document.getElementById('start_time').value.trim();
      const endTime = document.getElementById('end_time').value.trim();
      if (!timePattern.test(startTime) || !timePattern.test(endTime)) {
        throw new Error('Вкажи час початку і кінця роботи у форматі ГГ:ХВ (наприклад, 07:45).');
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Перевірка...';
      const lunchHours = parseFloat(document.getElementById('lunch_hours').value) || 0;
      const repairHours = hasBreakdown ? (parseFloat(document.getElementById('repair_hours')?.value) || 0) : 0;
      // Ремонт понад 30 хв повністю віднімається від роботи на об'єкті
      // (він стається всередині часу на об'єкті) і рахується окремо
      const repairDeduction = repairHours > 0.5 ? repairHours : 0;
      // Схема з 2026-10-03: час роботи = лише робота на об'єкті. Дорога на
      // роботу, перебазування і перевезення людей вказуються окремо й НЕ
      // віднімаються; простій — лише для інформації.
      const travelHours = hasTravel ? (parseFloat(document.getElementById('travel_hours').value) || 0) : 0;

      const [sh, sm] = startTime.split(':').map(Number);
      const [eh, em] = endTime.split(':').map(Number);
      let diffHours = (eh + em / 60) - (sh + sm / 60);
      if (diffHours < 0) diffHours += 24;
      const totalPersonHours = Math.round((diffHours - lunchHours - repairDeduction) * 100) / 100;
      if (totalPersonHours < 0) {
        throw new Error('Обід і ремонт разом більші за час роботи на об\'єкті — перевір години.');
      }

      // (з 2026-11-05) Мотогодини не більші за час роботи у звіті (рівні —
      // можна). До часу додається перебазування: якщо техніку переганяв сам,
      // мотогодини йшли і в дорозі. (з 2026-12-05) Більше — можна, лише з
      // причиною (паралельна робота, холостий хід): moto_over_reason.
      let motoOverReason = null;
      if (tracksMotoHours && !isNaN(startHoursVal) && !isNaN(endHoursVal)) {
        const motoTotal = round2(endHoursVal - startHoursVal);
        const allowed = round2(diffHours + travelHours);
        if (motoTotal > allowed + 0.001) {
          motoOverReason = document.getElementById('moto_over_reason').value.trim();
          if (!motoOverReason) {
            checkMotoOver();
            document.getElementById('moto-over-box').scrollIntoView({ behavior: 'smooth', block: 'center' });
            throw new Error(
              `Мотогодин (${hoursUA(motoTotal)}) більше, ніж час роботи ${startTime}–${endTime} (${hoursUA(diffHours)} год)` +
              (travelHours ? ` + перебазування (${hoursUA(travelHours)} год)` : '') +
              '. Перевір мотогодини або час — або напиши причину в полі «Чому мотогодин більше?».'
            );
          }
        }
      }

      const payload = {
        work_date: document.getElementById('work_date').value,
        operator_id: user.id,
        equipment_id: equipmentId,
        object_id: document.getElementById('object_id').value,
        customer_name: document.getElementById('customer_name').value.trim() || null,
        responsible_id: responsibleId,
        start_hours: startHoursVal,
        end_hours: endHoursVal,
        start_hours_note: startHoursNote,
        moto_over_reason: motoOverReason,
        is_second_operator: isSecondOperator(),
        start_km: startKmVal,
        end_km: endKmVal,
        start_time: startTime,
        end_time: endTime,
        lunch_hours: lunchHours,
        total_person_hours: totalPersonHours,
        commute_hours: commuteHours,
        commute_route: hasCommute ? commuteRoute : null,
        travel_hours: travelHours,
        travel_route: travel.route || null,
        travel_object_ids: travel.ids,
        transported_people: transportedPeople,
        transport_route: transportedPeople ? transportRoute : null,
        transport_hours: transportedPeople ? transportHours : null,
        downtime_hours: downtimeHours,
        downtime_reason: hasDowntime ? downtimeReason : null,
        fueling_liters: parseFloat(document.getElementById('fueling_liters').value) || 0,
        fueling_source: document.getElementById('fueling_source').value || null,
        has_breakdown: hasBreakdown,
        breakdown_description: hasBreakdown ? breakdownDescription : null,
        repair_hours: repairHours,
        operator_note: document.getElementById('operator_note').value || null
      };

      const equipmentName = myEquipment.find(ue => ue.equipment.id === payload.equipment_id)?.equipment.name || '—';
      const objectName = objects.find(o => o.id === payload.object_id)?.name || '—';

      if (adminCtx) payload.start_hours_note = startHoursNote ?? existingReport.start_hours_note ?? null;

      // (з 2026-10-14) Техніка на двох операторів: якщо я вношу мотогодини,
      // а інший оператор за цю дату на цій техніці вже подав звіт з
      // мотогодинами — можливо, забули галочку "Я другий оператор".
      // Лише попередження: інколи це справді дві різні зміни.
      if (!adminCtx && twoOperatorsMap[equipmentId] && payload.start_hours !== null) {
        const others = await findOtherOperatorsMotoReports(user.id, payload, isEdit ? existingReport.id : currentDraftId);
        if (others.length) {
          const names = Array.from(new Set(others.map(r => r.users?.full_name || r.operator_id))).join(', ');
          const goOn = confirm(
            `На цій техніці за ${formatDateUA(payload.work_date)} вже є звіт ${names} з мотогодинами.\n\n` +
            `Якщо працювали разом — натисни «Скасувати» і постав галочку «👥 Я другий оператор».\n\n` +
            `Якщо це справді окрема зміна — натисни «OK».`
          );
          if (!goOn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Перевірити звіт';
            document.getElementById('is_second_operator').scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }
        }
      }

      // Дочекатись автозбереження, яке могло ще виконуватись у момент
      // натискання, — тоді currentDraftId вже містить ID створеної чернетки.
      clearTimeout(autosaveTimer);
      await draftSaveChain;
      renderReportPreview(user, payload, isEdit, existingReport, equipmentName, objectName, currentDraftId, adminCtx);
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.classList.remove('hidden');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Перевірити звіт';
    }
  });
}

// ---------- Час роботи в чернетці ----------
// Значення для поля вводу часу: "08:00:00" -> "08:00", порожнє -> "" (НЕ "—":
// formatTimeUA повертає "—" для показу в картках, а в полі вводу цей символ
// потрапляв в автозбереження, і база відхиляла весь запис чернетки — 25.09).
function timeInputValue(timeStr) {
  return timeStr ? String(timeStr).slice(0, 5) : '';
}

// У чернетку йде лише повний коректний час ГГ:ХВ; недописаний ("07:",
// "7:3") чи неправильний — пропускається (NULL), щоб одне поле не ламало
// збереження решти. Обов'язкова перевірка часу — при "Перевірити звіт".
function draftTimeValue(raw) {
  const v = String(raw || '').trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null;
}

// Текст помилки автозбереження: мережа — "перевір з'єднання", відмова
// бази — коротко її власне повідомлення (щоб було видно справжню причину).
function draftSaveErrorText(e) {
  if (e instanceof TypeError) {
    return 'Не вдалось зберегти чернетку (перевір з\'єднання).';
  }
  let detail = String(e && e.message || e || '');
  const jsonStart = detail.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const body = JSON.parse(detail.slice(jsonStart));
      detail = body.message || body.details || detail;
    } catch (_) { /* лишаємо як є */ }
  }
  return 'Не вдалось зберегти чернетку: ' + detail.slice(0, 160);
}

// ---------- Захист від дублів звітів ----------
// Ключ "той самий звіт": оператор + дата + техніка + об'єкт.

function sameReportFilter(operatorId, p) {
  return `operator_id=eq.${encodeURIComponent(operatorId)}` +
    `&work_date=eq.${encodeURIComponent(p.work_date)}` +
    `&equipment_id=eq.${encodeURIComponent(p.equipment_id)}` +
    `&object_id=eq.${encodeURIComponent(p.object_id)}`;
}

// (з 2026-11-05) Дубль, який НЕ можна подати (раніше було лише питання "Все
// одно відправити?"). Уже поданий звіт (не чернетка) цього оператора за ту
// саму дату на тій самій техніці, крім ownId, і:
//   а) той самий об'єкт, або
//   б) мотогодини перекриваються (5296→5300 і ще раз 5296→5300).
// Два звіти за день на різних об'єктах із послідовними мотогодинами
// (5296→5300, потім 5300→5304) — дозволені. Повертає звіт-перешкоду або null;
// помилка мережі → null (як і інші допоміжні перевірки, не блокує подачу).
async function findBlockingReport(operatorId, p, ownId) {
  let rows;
  try {
    let q = `operator_id=eq.${encodeURIComponent(operatorId)}` +
      `&work_date=eq.${encodeURIComponent(p.work_date)}` +
      `&equipment_id=eq.${encodeURIComponent(p.equipment_id)}` +
      `&status=neq.Чернетка&select=id,status,object_id,start_hours,end_hours,objects(name,short_name)&order=id.asc`;
    if (ownId) q += `&id=neq.${encodeURIComponent(ownId)}`;
    rows = (await supaGet('daily_reports', q)) || [];
  } catch (e) {
    return null;
  }
  const hasHours = r => r.start_hours !== null && r.start_hours !== undefined && r.end_hours !== null && r.end_hours !== undefined;
  const overlaps = r => hasHours(r) && hasHours(p) &&
    Number(p.start_hours) < Number(r.end_hours) - HOURS_EPSILON &&
    Number(p.end_hours) > Number(r.start_hours) + HOURS_EPSILON;
  return rows.find(r => r.object_id === p.object_id) || rows.find(overlaps) || null;
}

// ---------- Перетин часу і мотогодин (з 2026-11-05) ----------
// Одна людина не працює на двох машинах одночасно: час роботи звітів одного
// оператора не перетинається (допуск на стику — TIME_JOIN_TOLERANCE_MIN).
// Сума годин за день: понад DAY_WARN_HOURS — попередження, понад 24 — не можна.
// Мотогодини однієї техніки не перетинаються між різними операторами
// (крім "другого оператора" — у нього мотогодин немає).
const TIME_JOIN_TOLERANCE_MIN = 10;
const DAY_WARN_HOURS = 18;
const DAY_MAX_HOURS = 24;

function hoursUA(n) {
  return String(round2(Number(n) || 0)).replace('.', ',');
}

function timeHM(t) {
  return t ? String(t).slice(0, 5) : '';
}

// Інтервал роботи звіту в хвилинах від початку work_date; через північ — +24 год
function reportTimeInterval(r) {
  const st = timeHM(r.start_time), en = timeHM(r.end_time);
  if (!/^\d\d:\d\d$/.test(st) || !/^\d\d:\d\d$/.test(en)) return null;
  const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const day = Math.round(Date.parse(r.work_date + 'T00:00:00Z') / 86400000);
  let s = toMin(st), e = toMin(en);
  if (e < s) e += 1440;
  return { s: day * 1440 + s, e: day * 1440 + e };
}

function shiftDate(iso, days) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Мої подані звіти за день до, той самий і день після (через північ)
async function fetchMyReportsAround(operatorId, workDate, ownId) {
  let q = `operator_id=eq.${encodeURIComponent(operatorId)}` +
    `&work_date=in.(${shiftDate(workDate, -1)},${workDate},${shiftDate(workDate, 1)})` +
    `&status=neq.Чернетка&select=id,status,work_date,start_time,end_time,total_person_hours,commute_hours,travel_hours,transport_hours,repair_hours,equipment(name),objects(name,short_name)`;
  if (ownId) q += `&id=neq.${encodeURIComponent(ownId)}`;
  try {
    return (await supaGet('daily_reports', q)) || [];
  } catch (e) {
    return []; // допоміжна перевірка — не блокує (у базі те саме правило)
  }
}

// Перший звіт, з яким перетинається час роботи, або null
function findTimeOverlap(rows, p) {
  const a = reportTimeInterval(p);
  if (!a) return null;
  return rows.find(r => {
    const b = reportTimeInterval(r);
    return b && a.s < b.e - TIME_JOIN_TOLERANCE_MIN && a.e > b.s + TIME_JOIN_TOLERANCE_MIN;
  }) || null;
}

function timeOverlapText(r, p) {
  const where = r.objects?.short_name || r.objects?.name || '—';
  return `Час роботи ${timeHM(p.start_time)}–${timeHM(p.end_time)} перетинається зі звітом ${r.id} ` +
    `(${formatDateUA(r.work_date)}, ${timeHM(r.start_time)}–${timeHM(r.end_time)}, ${r.equipment?.name || '—'}, ${where}). ` +
    'Одна людина не працює на двох машинах одночасно — вкажи час, коли ти працював саме на цій техніці.';
}

// Усього годин за день (усі мої подані звіти цієї дати + новий)
function dayTotalHours(rows, p) {
  return round2(rows.filter(r => r.work_date === p.work_date)
    .reduce((sum, r) => sum + reportTotalHours(r), reportTotalHours(p)));
}

// Мотогодини цієї техніки вже вказав інший оператор (перетин), або null
async function findOtherOperatorMotoOverlap(operatorId, p, ownId) {
  if (p.start_hours === null || p.start_hours === undefined || p.end_hours === null || p.end_hours === undefined) return null;
  let q = `equipment_id=eq.${encodeURIComponent(p.equipment_id)}` +
    `&operator_id=neq.${encodeURIComponent(operatorId)}` +
    `&status=neq.Чернетка&is_second_operator=is.false` +
    `&start_hours=lt.${Number(p.end_hours) - HOURS_EPSILON}&end_hours=gt.${Number(p.start_hours) + HOURS_EPSILON}` +
    `&select=id,work_date,start_hours,end_hours,users!daily_reports_operator_id_fkey(full_name)&order=id.asc&limit=1`;
  if (ownId) q += `&id=neq.${encodeURIComponent(ownId)}`;
  try {
    const rows = (await supaGet('daily_reports', q)) || [];
    return rows[0] || null;
  } catch (e) {
    return null;
  }
}

function otherMotoText(r, p) {
  return `Мотогодини ${p.start_hours} → ${p.end_hours} на цій техніці вже вказав ${r.users?.full_name || 'інший оператор'} ` +
    `у звіті ${r.id} (${formatDateUA(r.work_date)}, ${r.start_hours} → ${r.end_hours}). Перевір мотогодини. ` +
    'Якщо працювали разом на техніці «на двох операторів» — постав галочку «Я другий оператор».';
}

// Текст для оператора: чому не можна подати і що робити
function blockingReportText(r, p) {
  const where = r.objects?.short_name || r.objects?.name || '—';
  const hours = (r.start_hours !== null && r.end_hours !== null) ? `, ${r.start_hours} → ${r.end_hours} м/г` : '';
  const head = r.object_id === p.object_id
    ? `За ${formatDateUA(p.work_date)} на цю техніку й цей об'єкт уже є звіт ${r.id} (${r.status}${hours}).`
    : `Мотогодини ${p.start_hours} → ${p.end_hours} перекриваються зі звітом ${r.id} (${where}${hours}, ${r.status}).`;
  if (r.status === 'Повернено на коригування') {
    return head + ' Не подавай новий — відкрий цей звіт і виправ його.';
  }
  return head + ' Повторно подавати не треба. Якщо в ньому помилка — попроси відповідального повернути його на коригування.';
}

// (з 2026-10-14) Подані (не чернетки) звіти ІНШИХ операторів за ту саму дату
// на тій самій техніці, де вказано мотогодини і це не "другий оператор".
// Для попередження на техніці з двома операторами (укладач, фреза).
async function findOtherOperatorsMotoReports(operatorId, p, ownId) {
  try {
    let q = `equipment_id=eq.${encodeURIComponent(p.equipment_id)}` +
      `&work_date=eq.${encodeURIComponent(p.work_date)}` +
      `&operator_id=neq.${encodeURIComponent(operatorId)}` +
      `&status=neq.Чернетка&start_hours=not.is.null&is_second_operator=is.false` +
      `&select=id,operator_id,users!daily_reports_operator_id_fkey(full_name)&order=id.asc`;
    if (ownId) q += `&id=neq.${encodeURIComponent(ownId)}`;
    return (await supaGet('daily_reports', q)) || [];
  } catch (e) {
    return []; // перевірка допоміжна — не блокує подачу
  }
}

// Найстаріша чернетка з тим самим ключем (або null).
async function findMatchingDraftId(operatorId, p) {
  try {
    const rows = await supaGet('daily_reports',
      `${sameReportFilter(operatorId, p)}&status=eq.Чернетка&select=id&order=id.asc&limit=1`);
    return rows && rows.length ? rows[0].id : null;
  } catch (e) {
    return null;
  }
}

// Видаляє чернетки з тим самим ключем, крім щойно поданого звіту.
async function deleteLeftoverDrafts(operatorId, p, keepId) {
  try {
    await supaDelete('daily_reports',
      `${sameReportFilter(operatorId, p)}&status=eq.Чернетка&id=neq.${encodeURIComponent(keepId)}`);
  } catch (e) {
    // не критично: звіт уже подано
  }
}

// ---------- Екран перевірки звіту перед відправкою ----------
// payload: дані з форми (ще не записані в базу).
// isEdit/existingReport: те саме, що і у renderOperatorForm — чи це редагування
// вже поданого звіту (визначає, робити supaUpdate чи supaInsert при підтвердженні).
// equipmentName/objectName: назви для відображення (у payload лише id).

function renderReportPreview(user, payload, isEdit, existingReport, equipmentName, objectName, draftId = null, adminCtx = null) {
  const hasDraftRow = !isEdit && draftId !== null; // рядок-чернетка вже існує в БД — потрібен UPDATE, а не новий INSERT
  const totalMotoHours = (payload.start_hours !== null && payload.end_hours !== null)
    ? Math.round((payload.end_hours - payload.start_hours) * 100) / 100
    : null;
  const totalKm = (payload.start_km !== null && payload.end_km !== null)
    ? Math.round((payload.end_km - payload.start_km) * 100) / 100
    : null;

  const displayReport = {
    ...payload,
    total_moto_hours: totalMotoHours,
    total_km: totalKm,
    users: { full_name: user.full_name },
    equipment: { name: equipmentName },
    objects: { name: objectName },
    submitted_at: new Date().toISOString()
  };

  app.innerHTML = `
    ${topbarHtml(adminCtx ? `Перевірка змін ${existingReport.id}` : 'Перевірка звіту', adminCtx ? `Оператор: ${escHtml(user.full_name)}` : roleSubtitle(user))}
    <div class="wrap" style="padding-top:14px">
      <div class="back-link" id="back-to-form-preview" style="margin:0 0 14px">← Назад до редагування</div>
      <div class="report-card">
        <div class="top-row">
          <span class="date">${formatDateUA(payload.work_date)}</span>
          <span class="status-chip status-wait">${adminCtx ? 'Ще не збережено' : 'Ще не відправлено'}</span>
        </div>
        ${reportDetailsHtml(displayReport)}
      </div>
      <div class="approval-actions">
        <button class="btn-reject" id="preview-edit-btn">Редагувати</button>
        <button class="btn-confirm" id="preview-confirm-btn">${adminCtx ? 'Зберегти зміни' : 'Підтвердити і відправити'}</button>
      </div>
      <div class="error-text hidden" id="preview-error-box"></div>
    </div>
  `;

  const goBackToForm = () => renderOperatorForm(user, existingReport, payload, draftId, adminCtx);
  document.getElementById('back-to-form-preview').addEventListener('click', goBackToForm);
  document.getElementById('preview-edit-btn').addEventListener('click', goBackToForm);

  document.getElementById('preview-confirm-btn').addEventListener('click', async () => {
    const confirmBtn = document.getElementById('preview-confirm-btn');
    const editBtn = document.getElementById('preview-edit-btn');
    const errorBox = document.getElementById('preview-error-box');
    errorBox.classList.add('hidden');

    confirmBtn.disabled = true;
    editBtn.disabled = true;
    confirmBtn.textContent = isEdit ? 'Збереження...' : 'Відправка...';

    try {
      let reportId;
      const dbPayload = { ...payload };

      if (adminCtx) {
        // Правка адміністратора: знімок у журнал, статус і дати погодження не змінюються
        reportId = existingReport.id;
        const editLogId = await supaRpc('next_id', { p_prefix: 'EDIT' });
        await supaInsert('report_edit_log', {
          id: editLogId,
          report_id: reportId,
          edited_by: adminCtx.admin.id,
          old_data: existingReport
        });
        await supaUpdate('daily_reports', `id=eq.${reportId}`, dbPayload);

        app.innerHTML = `
          <div class="wrap">
          <div class="success-box">
            <div>✅ Зміни збережено</div>
            <div class="stamp">${reportId}</div>
            <div class="status">СТАТУС: ${escHtml(existingReport.status).toUpperCase()}</div>
          </div>
          <button type="button" id="back-home-btn" style="background:var(--asphalt);color:var(--brand-yellow);width:100%;padding:14px;border:none;border-radius:4px;font-family:'Oswald',sans-serif;font-weight:600;font-size:14px;text-transform:uppercase;letter-spacing:0.03em;cursor:pointer">Назад до списку</button>
          </div>
        `;
        document.getElementById('back-home-btn').addEventListener('click', () => adminCtx.onDone());
        return;
      }

      // (з 2026-11-05) Дубль не подається: уже є звіт цього оператора за ту
      // саму дату на тій самій техніці — на тому самому об'єкті або з
      // мотогодинами, що перекриваються (див. findBlockingReport).
      const ownId = isEdit ? existingReport.id : draftId;
      const blocking = await findBlockingReport(user.id, dbPayload, ownId);
      if (blocking) {
        errorBox.innerHTML = `
          <div>⛔ ${escHtml(blockingReportText(blocking, dbPayload))}</div>
          ${blocking.status === 'Повернено на коригування'
            ? `<button type="button" class="btn-confirm" id="open-blocking-btn" style="margin-top:10px;width:100%">Відкрити ${escHtml(blocking.id)} і виправити</button>`
            : ''}
          ${hasDraftRow ? '<div style="margin-top:8px">Цю чернетку можна видалити на головному екрані.</div>' : ''}
        `;
        errorBox.classList.remove('hidden');
        const openBtn = document.getElementById('open-blocking-btn');
        if (openBtn) openBtn.addEventListener('click', () => openReportForFix(user, blocking.id, openBtn));
        confirmBtn.textContent = 'Підтвердити і відправити';
        editBtn.disabled = false;   // "Підтвердити" лишається вимкненою — подати дубль не можна
        return;
      }

      // (з 2026-11-05) Перетин часу, сума за день, мотогодини інших операторів
      const blockWith = (text) => {
        errorBox.innerHTML = `<div>⛔ ${escHtml(text)}</div>`;
        errorBox.classList.remove('hidden');
        confirmBtn.textContent = 'Підтвердити і відправити';
        editBtn.disabled = false;
      };
      const around = await fetchMyReportsAround(user.id, dbPayload.work_date, ownId);
      const timeOverlap = findTimeOverlap(around, dbPayload);
      if (timeOverlap) {
        blockWith(timeOverlapText(timeOverlap, dbPayload));
        return;
      }
      const dayTotal = dayTotalHours(around, dbPayload);
      if (dayTotal > DAY_MAX_HOURS) {
        blockWith(`За ${formatDateUA(dbPayload.work_date)} разом виходить ${hoursUA(dayTotal)} год — більше ніж ${DAY_MAX_HOURS}. Перевір години в цьому та інших звітах за цей день.`);
        return;
      }
      if (dayTotal > DAY_WARN_HOURS && !confirm(
        `За ${formatDateUA(dbPayload.work_date)} разом виходить ${hoursUA(dayTotal)} год (робота, дорога, перебазування, перевезення).\n\n` +
        'Все правильно? Натисни «OK», щоб відправити, або «Скасувати», щоб перевірити.'
      )) {
        confirmBtn.disabled = false;
        editBtn.disabled = false;
        confirmBtn.textContent = 'Підтвердити і відправити';
        return;
      }
      const otherMoto = await findOtherOperatorMotoOverlap(user.id, dbPayload, ownId);
      if (otherMoto) {
        blockWith(otherMotoText(otherMoto, dbPayload));
        return;
      }

      // Новий звіт без відомої чернетки: якщо в базі вже є чернетка з тими
      // самими датою/технікою/об'єктом (напр. автозбереження, що завершилось
      // пізніше), подаємо ЇЇ, а не створюємо ще один рядок.
      let reuseDraftId = null;
      if (!isEdit && !hasDraftRow) {
        reuseDraftId = await findMatchingDraftId(user.id, dbPayload);
      }

      if (isEdit) {
        reportId = existingReport.id;

        // Зберігаємо знімок старих даних перед перезаписом (аудиторський слід)
        const editLogId = await supaRpc('next_id', { p_prefix: 'EDIT' });
        await supaInsert('report_edit_log', {
          id: editLogId,
          report_id: reportId,
          edited_by: user.id,
          old_data: existingReport
        });

        dbPayload.status = 'Очікує відповідального';
        dbPayload.final_closed_at = null;

        await supaUpdate('daily_reports', `id=eq.${reportId}`, dbPayload);
      } else if (hasDraftRow || reuseDraftId) {
        // Чернетка (продовжена вручну або створена автозбереженням) перетворюється
        // на реально поданий звіт — той самий рядок, без запису в report_edit_log
        // (це не коригування відхиленого звіту).
        reportId = hasDraftRow ? draftId : reuseDraftId;
        dbPayload.status = 'Очікує відповідального';
        dbPayload.final_closed_at = null;
        dbPayload.submitted_at = new Date().toISOString();

        await supaUpdate('daily_reports', `id=eq.${reportId}`, dbPayload);
      } else {
        reportId = await supaRpc('next_id', { p_prefix: 'REP' });
        dbPayload.id = reportId;
        await supaInsert('daily_reports', dbPayload);
      }

      // Прибрати зайві чернетки з тими самими датою/технікою/об'єктом —
      // інакше банер "Незавершені чернетки" запропонує подати звіт ще раз.
      if (!isEdit) await deleteLeftoverDrafts(user.id, dbPayload, reportId);

      app.innerHTML = `
        <div class="wrap">
        <div class="success-box">
          <div>✅ ${isEdit ? 'Звіт оновлено і повторно відправлено' : 'Звіт успішно подано'}</div>
          <div class="stamp">${reportId}</div>
          <div class="status">СТАТУС: ОЧІКУЄ ВІДПОВІДАЛЬНОГО</div>
        </div>
        <button type="button" id="back-home-btn" style="background:var(--asphalt);color:var(--brand-yellow);width:100%;padding:14px;border:none;border-radius:4px;font-family:'Oswald',sans-serif;font-weight:600;font-size:14px;text-transform:uppercase;letter-spacing:0.03em;cursor:pointer">На головну</button>
        </div>
      `;
      document.getElementById('back-home-btn').addEventListener('click', () => renderOperatorHome(user));
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.classList.remove('hidden');
      confirmBtn.disabled = false;
      editBtn.disabled = false;
      confirmBtn.textContent = adminCtx ? 'Зберегти зміни' : 'Підтвердити і відправити';
    }
  });
}
