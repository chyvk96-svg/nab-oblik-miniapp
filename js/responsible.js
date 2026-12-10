// ---------- Екрани ролей "Відповідальний" і "Адміністратор" ----------
// Адміністратор може бути призначений відповідальним за окремі (зазвичай
// приватні) об'єкти — тоді підтвердження, історія і додавання об'єктів
// працюють для нього через ці самі функції, що й для Відповідального.

function roleSubtitle(user) {
  return `${escHtml(user.role)}: ${escHtml(user.full_name)}`;
}

function goToRoleHome(user) {
  if (user.role === 'Адміністратор') {
    renderAdminHome(user);
  } else {
    renderResponsibleHome(user);
  }
}

// ---------- Головне меню відповідального ----------

function renderResponsibleHome(user) {
  app.innerHTML = `
    ${topbarHtml('Головне меню', roleSubtitle(user))}
    <div class="menu-list">
      <button class="menu-btn" id="btn-pending">
        <span class="emoji">✅</span>
        <span>
          Мої підтвердження
          <span class="sub">Звіти, що очікують дії</span>
        </span>
        ${pendingBadgeHtml()}
      </button>
      <button class="menu-btn" id="btn-history">
        <span class="emoji">📋</span>
        <span>
          Історія
          <span class="sub">Уже опрацьовані звіти</span>
        </span>
      </button>
      <button class="menu-btn" id="btn-manage-objects">
        <span class="emoji">🗂️</span>
        <span>
          Об'єкти
          <span class="sub">Додати / редагувати / закрити-відкрити</span>
        </span>
      </button>
    </div>
  `;
  document.getElementById('btn-pending').addEventListener('click', () => renderPendingApprovals(user));
  document.getElementById('btn-history').addEventListener('click', () => renderApprovalHistory(user));
  document.getElementById('btn-manage-objects').addEventListener('click', () => renderManageObjects(user));
  loadPendingBadge(user);
}

// ---------- Лічильники на кнопках меню ----------
// Два різні кружки з кількістю звітів "Очікує відповідального":
//   червоний (pendingBadgeHtml / loadPendingBadge) — на "Мої підтвердження":
//     звіти, що чекають підтвердження САМЕ цього користувача (ті самі, що
//     відкриваються за кнопкою). Відповідальний і адміністратор.
//   темний з жовтою цифрою (companyPendingBadgeHtml / loadCompanyPendingBadge)
//     — на "Непідтверджені звіти": усі такі звіти по компанії.
//     Адміністратор і обліковець.
// Оновлюються щоразу, коли малюється головне меню. Якщо запит не вдався
// або звітів немає — кружок не показується, меню працює як звичайно.

function countBadgeHtml(id, background, color) {
  return `<span id="${id}" class="hidden" style="margin-left:auto; flex-shrink:0; min-width:28px; height:28px; padding:0 8px; border-radius:14px; background:${background}; color:${color}; font-family:'Oswald', sans-serif; font-size:15px; font-weight:600; line-height:28px; text-align:center"></span>`;
}

function pendingBadgeHtml() {
  return countBadgeHtml('pending-badge', 'var(--danger)', '#fff');
}

function companyPendingBadgeHtml() {
  return countBadgeHtml('company-pending-badge', 'var(--asphalt)', 'var(--brand-yellow)');
}

async function fillCountBadge(badgeId, query) {
  let rows;
  try {
    rows = await supaGet('daily_reports', query);
  } catch (e) {
    return;
  }
  const badge = document.getElementById(badgeId);
  if (!badge) return; // користувач уже пішов з меню
  const n = (rows || []).length;
  if (n > 0) {
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

function loadPendingBadge(user) {
  return fillCountBadge('pending-badge',
    `responsible_id=eq.${user.id}&status=eq.Очікує відповідального&select=id`);
}

function loadCompanyPendingBadge() {
  return fillCountBadge('company-pending-badge',
    'status=eq.Очікує відповідального&select=id');
}

// ---------- Додати новий об'єкт ----------

async function renderAddObject(user) {
  app.innerHTML = `
    ${topbarHtml("Додати об'єкт", roleSubtitle(user))}
    <div class="wrap" style="padding-top:14px">
      <div class="back-link" id="back-to-menu-add" style="margin:0 0 14px">← Назад до списку</div>
      <div id="add-object-body" class="msg">Завантаження...</div>
    </div>
  `;
  document.getElementById('back-to-menu-add').addEventListener('click', () => renderManageObjects(user));

  const bodyEl = document.getElementById('add-object-body');

  let respUsers, customersList;
  try {
    respUsers = await supaGet(
      'users',
      `role=in.(Відповідальний,Адміністратор)&status=eq.Активний&select=id,full_name,role&order=full_name.asc`
    );
    customersList = await supaGet(
      'customers',
      `status=eq.Активний&select=id,name&order=name.asc`
    );
  } catch (e) {
    bodyEl.textContent = 'Помилка завантаження: ' + e.message;
    return;
  }

  if (!respUsers || respUsers.length === 0) {
    bodyEl.textContent = 'Немає активних користувачів з роллю "Відповідальний" або "Адміністратор".';
    return;
  }

  bodyEl.className = '';
  bodyEl.innerHTML = `
    <form id="add-object-form">
      <div class="section">
        <div class="section-title"><span class="n">1</span><span class="icon">🏗️</span>Новий об'єкт</div>
        <label>Назва об'єкта</label>
        <input type="text" id="object_name" required placeholder="Наприклад: вул. Шевченка, 12">

        <label>Скорочена назва</label>
        <input type="text" id="object_short_name" placeholder="Необов'язково">
        <div class="hint-inline">Коротко, як кажуть на виробництві (напр. «Автобаза», «Кричка-Росільна») — так об'єкт видно в маршруті перебазування.</div>

        <div class="checkbox-row">
          <input type="checkbox" id="object_is_base">
          <label for="object_is_base">Місце виїзду техніки</label>
        </div>
        <div class="hint-inline">Автобаза, кар'єр, бетонний — звідки техніка виїжджає й куди повертається. Такі об'єкти — першими в маршруті перебазування.</div>

        <label>Код / номер об'єкта</label>
        <input type="text" id="object_code" inputmode="numeric" placeholder="Необов'язково">
        <div class="hint-inline" id="object-code-hint"></div>

        <label>Дата початку</label>
        <input type="date" id="object_start_date">

        <label>Замовник</label>
        <select id="object_customer_id" required>
          ${customersList.map(c => `<option value="${c.id}">${escHtml(c.name)}</option>`).join('')}
          <option value="__new__">+ Новий замовник...</option>
        </select>
        <input type="text" id="object_new_customer_name" class="hidden" placeholder="Назва нового замовника" style="margin-top:8px">
        <input type="text" id="object_new_customer_edrpou" class="hidden" inputmode="numeric" maxlength="12" placeholder="ЄДРПОУ нового замовника (необов'язково)" style="margin-top:8px">

        <label>Відповідальний за об'єкт</label>
        <select id="object_responsible_id" required>
          ${respUsers.map(u => `<option value="${u.id}">${escHtml(u.full_name)} (${escHtml(u.role)})</option>`).join('')}
        </select>
      </div>

      <button type="submit" id="add-object-submit-btn">Створити об'єкт</button>
      <div class="error-text hidden" id="add-object-error-box"></div>
    </form>
  `;

  const form = document.getElementById('add-object-form');
  const submitBtn = document.getElementById('add-object-submit-btn');
  const errorBox = document.getElementById('add-object-error-box');
  const customerSelect = document.getElementById('object_customer_id');
  const newCustomerInput = document.getElementById('object_new_customer_name');

  const newCustomerEdrpouInput = document.getElementById('object_new_customer_edrpou');

  customerSelect.addEventListener('change', () => {
    newCustomerInput.classList.toggle('hidden', customerSelect.value !== '__new__');
    newCustomerEdrpouInput.classList.toggle('hidden', customerSelect.value !== '__new__');
  });

  // За замовчуванням дата початку — сьогодні
  document.getElementById('object_start_date').value = new Date().toISOString().slice(0, 10);

  // (з 2026-12-10) Код / номер — наступний по порядку (можна змінити руками)
  const codeInput = document.getElementById('object_code');
  async function fillNextObjectCode() {
    const next = await nextObjectCode();
    if (next) {
      codeInput.value = next;
      document.getElementById('object-code-hint').textContent = `Підставлено наступний номер по порядку. Можна змінити.`;
    }
  }
  fillNextObjectCode();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.classList.add('hidden');

    const name = document.getElementById('object_name').value.trim();
    const shortName = document.getElementById('object_short_name').value.trim();
    const startDate = document.getElementById('object_start_date').value;
    const responsibleId = document.getElementById('object_responsible_id').value;
    const customerChoice = customerSelect.value;
    const newCustomerName = newCustomerInput.value.trim();

    if (!name) {
      errorBox.textContent = "Вкажи назву об'єкта.";
      errorBox.classList.remove('hidden');
      return;
    }
    if (customerChoice === '__new__' && !newCustomerName) {
      errorBox.textContent = "Вкажи назву нового замовника.";
      errorBox.classList.remove('hidden');
      return;
    }
    const newCustomerEdrpou = parseEdrpou(customerChoice === '__new__' ? newCustomerEdrpouInput.value : '');
    if (newCustomerEdrpou.error) {
      errorBox.textContent = newCustomerEdrpou.error;
      errorBox.classList.remove('hidden');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Створення...';

    const newCode = codeValue(codeInput.value);
    try {
      if (newCode) {
        const taken = await supaGet('objects', `code=eq.${encodeURIComponent(newCode)}&select=id`);
        if (taken && taken.length) {
          const err = new Error('objects_code_unique');
          throw err;
        }
      }

      let customerId = customerChoice;
      if (customerChoice === '__new__') {
        const dupError = await edrpouDuplicateError(newCustomerEdrpou.value, null);
        if (dupError) throw new Error(dupError + ' Обери його зі списку.');
        customerId = await supaRpc('next_id', { p_prefix: 'CST' });
        await supaInsert('customers', {
          id: customerId,
          name: newCustomerName,
          edrpou: newCustomerEdrpou.value,
          status: 'Активний'
        });
      }

      const objectId = await supaRpc('next_id', { p_prefix: 'OBJ' });
      await supaInsert('objects', {
        id: objectId,
        name: name,
        short_name: shortName || null,
        is_base: document.getElementById('object_is_base').checked,
        code: newCode,
        start_date: startDate || null,
        customer_id: customerId,
        status: 'Активний'
      });

      const assignId = await supaRpc('next_id', { p_prefix: 'ASSIGN' });
      await supaInsert('object_responsible', {
        id: assignId,
        object_id: objectId,
        user_id: responsibleId,
        status: 'Активний'
      });

      app.innerHTML = `
        <div class="wrap">
        <div class="success-box">
          <div>✅ Об'єкт успішно створено</div>
          <div class="stamp">${objectId}</div>
        </div>
        <button type="button" id="back-home-btn" style="background:var(--asphalt);color:var(--brand-yellow);width:100%;padding:14px;border:none;border-radius:4px;font-family:'Oswald',sans-serif;font-weight:600;font-size:14px;text-transform:uppercase;letter-spacing:0.03em;cursor:pointer">До списку об'єктів</button>
        </div>
      `;
      document.getElementById('back-home-btn').addEventListener('click', () => renderManageObjects(user));
    } catch (err) {
      errorBox.textContent = objectSaveErrorText(err, newCode, true);
      errorBox.classList.remove('hidden');
      submitBtn.disabled = false;
      submitBtn.textContent = "Створити об'єкт";
      if (String(err && err.message).includes('objects_code_unique')) fillNextObjectCode();
    }
  });
}

// ---------- Код / номер об'єкта (з 2026-12-10) ----------
// Номер (9 цифр, 000000123…) створюється тут, 1С бере його з export-1c.
// Наступний = найбільший 9-значний код серед усіх об'єктів (і закритих) + 1.
// У базі — унікальний індекс objects_code_unique (двох однакових кодів немає).
async function nextObjectCode() {
  try {
    const rows = await supaGet('objects', 'code=not.is.null&select=code');
    const max = (rows || [])
      .map(r => String(r.code).trim())
      .filter(c => /^\d{9}$/.test(c))
      .reduce((m, c) => Math.max(m, Number(c)), 0);
    return max ? String(max + 1).padStart(9, '0') : '';
  } catch (e) {
    return ''; // не вдалось — поле лишається порожнім, номер вписують руками
  }
}

function objectSaveErrorText(err, code, isNew) {
  const msg = (err && err.message) || '';
  if (msg.includes('objects_code_unique')) {
    return `Код ${code || ''} уже має інший об'єкт.` +
      (isNew ? ' Підставив наступний вільний номер — перевір і натисни «Створити» ще раз.' : ' Вкажи інший код.');
  }
  return isNew ? customerSaveErrorText(err) : msg;
}

// ---------- Об'єкти: закриття / відкриття ----------

// Статуси об'єкта:
//   "Активний"   — оператори бачать об'єкт у формі звіту;
//   "Неактивний" — тимчасово призупинений: у формі звіту не показується,
//                  дата завершення не ставиться (з 2026-09-25);
//   "Закритий"   — роботи завершено: у формі не показується, end_date = сьогодні.
// Форма оператора бере лише status = "Активний", тож і неактивні, і закриті
// об'єкти оператор не бачить. Історичні звіти лишаються без змін.
const OBJECT_STATUS_ORDER = { 'Активний': 0, 'Неактивний': 1, 'Закритий': 2 };

function objectStatusChipClass(status) {
  if (status === 'Активний') return 'status-final';
  if (status === 'Неактивний') return 'status-wait';
  return 'status-corr';
}

// Кнопки зміни статусу для картки об'єкта: [новий статус, підпис]
function objectStatusActions(status) {
  if (status === 'Активний') return [['Неактивний', 'Деактивувати'], ['Закритий', 'Закрити']];
  if (status === 'Неактивний') return [['Активний', 'Активувати'], ['Закритий', 'Закрити']];
  return [['Активний', 'Відкрити']];
}

// Текст підтвердження перед зміною статусу (null — без підтвердження)
function objectStatusConfirmText(name, newStatus) {
  if (newStatus === 'Неактивний') {
    return `Деактивувати об'єкт «${name}»?\n\nОператори не бачитимуть його у формі звіту, доки ви його не активуєте. Звіти, вже подані по ньому, лишаються.`;
  }
  if (newStatus === 'Закритий') {
    return `Закрити об'єкт «${name}»?\n\nРоботи на ньому завершено: дата завершення — сьогодні, оператори не бачитимуть його у формі звіту. Звіти, вже подані по ньому, лишаються.`;
  }
  return null;
}

async function renderManageObjects(user) {
  app.innerHTML = `
    ${topbarHtml("Об'єкти", roleSubtitle(user))}
    <div class="wrap" style="padding-top:14px">
      <div class="back-link" id="back-to-menu-objects" style="margin:0 0 14px">← Назад до меню</div>
      <button type="button" class="btn-add-top" id="btn-go-add-object">+ Додати об'єкт</button>
      ${listSearchHtml('objects', 'Пошук: назва, код, замовник')}
      <div id="objects-list" class="msg">Завантаження...</div>
    </div>
  `;
  document.getElementById('back-to-menu-objects').addEventListener('click', () => goToRoleHome(user));
  // (з 2026-10-22) додавання об'єкта — тут, як у "Користувачах" і "Техніці"
  document.getElementById('btn-go-add-object').addEventListener('click', () => renderAddObject(user));

  const listEl = document.getElementById('objects-list');

  let objectsList;
  try {
    objectsList = await supaGet(
      'objects',
      `select=id,name,short_name,is_base,code,status,customers(name,edrpou)&order=name.asc`
    );
  } catch (e) {
    listEl.textContent = 'Помилка завантаження: ' + e.message;
    return;
  }

  if (!objectsList || objectsList.length === 0) {
    listEl.textContent = "Об'єктів ще немає.";
    return;
  }

  // Порядок: активні → неактивні → закриті, усередині — за назвою
  objectsList.sort((a, b) => {
    const sa = OBJECT_STATUS_ORDER[a.status] ?? 3;
    const sb = OBJECT_STATUS_ORDER[b.status] ?? 3;
    if (sa !== sb) return sa - sb;
    return String(a.name).localeCompare(String(b.name), 'uk');
  });

  listEl.className = '';
  listEl.innerHTML = objectsList.map(o => `
    <div class="report-card" id="obj-${o.id}" data-search="${searchAttr(o.name, o.short_name, o.code, o.customers?.name, o.customers?.edrpou, o.status)}">
      <div class="top-row">
        <span class="date">${escHtml(o.name)}</span>
        <span class="status-chip ${objectStatusChipClass(o.status)}">${escHtml(o.status)}</span>
      </div>
      <div class="meta">Замовник: ${escHtml(o.customers?.name || '—')}${o.code ? ` · код: ${escHtml(o.code)}` : ''}</div>
      ${o.short_name || o.is_base ? `<div class="meta">${o.is_base ? '🚩 Місце виїзду' : ''}${o.is_base && o.short_name ? ' · ' : ''}${o.short_name ? 'коротко: ' + escHtml(o.short_name) : ''}</div>` : ''}
      <div class="item-actions">
        <button class="btn-confirm" data-edit-object="${o.id}" style="min-width:0; padding:10px 4px">Редагувати</button>
        ${objectStatusActions(o.status).map(([newStatus, label]) => `
          <button class="btn-reject" data-object-id="${o.id}" data-new-status="${newStatus}" style="min-width:0; padding:10px 4px">${label}</button>
        `).join('')}
      </div>
    </div>
  `).join('');
  wireListSearch('objects', listEl);

  listEl.querySelectorAll('[data-edit-object]').forEach(btn => {
    btn.addEventListener('click', () => renderEditObject(user, btn.dataset.editObject));
  });

  listEl.querySelectorAll('[data-object-id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const objectId = btn.dataset.objectId;
      const newStatus = btn.dataset.newStatus;
      const obj = objectsList.find(o => o.id === objectId);

      const confirmText = objectStatusConfirmText(obj ? obj.name : objectId, newStatus);
      if (confirmText && !confirm(confirmText)) return;

      const originalLabel = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Оновлення...';
      try {
        const updateData = { status: newStatus };
        if (newStatus === 'Закритий') {
          updateData.end_date = new Date().toISOString().slice(0, 10);
        } else if (newStatus === 'Активний') {
          updateData.end_date = null;   // "Відкрити" / "Активувати" — дата завершення знімається
        }
        // "Неактивний" — end_date не чіпаємо
        await supaUpdate('objects', `id=eq.${objectId}`, updateData);
        renderManageObjects(user);
      } catch (e) {
        alert('Помилка: ' + e.message);
        btn.disabled = false;
        btn.textContent = originalLabel;
      }
    });
  });
}

// ---------- Редагування об'єкта: назва/замовник + список відповідальних ----------

async function renderEditObject(user, objectId) {
  app.innerHTML = `
    ${topbarHtml("Редагування об'єкта", roleSubtitle(user))}
    <div class="wrap" style="padding-top:14px">
      <div class="back-link" id="back-to-objects-list" style="margin:0 0 14px">← Назад до списку</div>
      <div id="edit-object-body" class="msg">Завантаження...</div>
    </div>
  `;
  document.getElementById('back-to-objects-list').addEventListener('click', () => renderManageObjects(user));

  const bodyEl = document.getElementById('edit-object-body');

  let objectRow, customersList, respCandidates, currentResponsible;
  try {
    const rows = await supaGet('objects', `id=eq.${objectId}&select=id,name,short_name,is_base,code,customer_id,start_date,end_date`);
    objectRow = rows && rows[0];
    customersList = await supaGet('customers', `status=eq.Активний&select=id,name&order=name.asc`);
    respCandidates = await supaGet(
      'users',
      `role=in.(Відповідальний,Адміністратор)&status=eq.Активний&select=id,full_name,role&order=full_name.asc`
    );
    currentResponsible = await supaGet(
      'object_responsible',
      `object_id=eq.${objectId}&select=id,user_id,status,users(full_name,role)&order=status.asc`
    );
  } catch (e) {
    bodyEl.textContent = 'Помилка завантаження: ' + e.message;
    return;
  }

  if (!objectRow) {
    bodyEl.textContent = "Об'єкт не знайдено.";
    return;
  }

  const assignedActiveUserIds = new Set(
    (currentResponsible || []).filter(r => r.status === 'Активний').map(r => r.user_id)
  );
  const availableToAdd = respCandidates.filter(u => !assignedActiveUserIds.has(u.id));

  // Розділяємо на активних (показуються завжди) і неактивних (згорнутий блок
  // з можливістю повернути або видалити назавжди) — щоб зняті відповідальні
  // не засмічували основний список.
  const activeResponsible = (currentResponsible || []).filter(r => r.status === 'Активний');
  const inactiveResponsible = (currentResponsible || []).filter(r => r.status !== 'Активний');

  bodyEl.className = '';
  bodyEl.innerHTML = `
    <form id="edit-object-form">
      <div class="section">
        <div class="section-title"><span class="n">1</span><span class="icon">🏗️</span>Дані об'єкта</div>

        <label>Назва об'єкта</label>
        <input type="text" id="edit_object_name" required value="${escHtml(objectRow.name)}">

        <label>Скорочена назва</label>
        <input type="text" id="edit_object_short_name" value="${escHtml(objectRow.short_name || '')}">
        <div class="hint-inline">Коротко, як кажуть на виробництві (напр. «Автобаза», «Кричка-Росільна») — так об'єкт видно в маршруті перебазування.</div>

        <div class="checkbox-row">
          <input type="checkbox" id="edit_object_is_base"${objectRow.is_base ? ' checked' : ''}>
          <label for="edit_object_is_base">Місце виїзду техніки</label>
        </div>
        <div class="hint-inline">Автобаза, кар'єр, бетонний — звідки техніка виїжджає й куди повертається. Такі об'єкти — першими в маршруті перебазування.</div>

        <label>Код / номер об'єкта</label>
        <input type="text" id="edit_object_code" value="${escHtml(objectRow.code || '')}" placeholder="Необов'язково">

        <label>Замовник</label>
        <select id="edit_object_customer_id" required>
          ${customersList.map(c => `<option value="${c.id}" ${c.id === objectRow.customer_id ? 'selected' : ''}>${escHtml(c.name)}</option>`).join('')}
        </select>

        <label>Дата початку</label>
        <input type="date" id="edit_object_start_date" value="${objectRow.start_date || ''}">

        <label>Дата завершення</label>
        <input type="date" id="edit_object_end_date" value="${objectRow.end_date || ''}">
        <div class="hint-inline">Проставляється автоматично при закритті об'єкта, але можна виправити вручну.</div>
      </div>

      <button type="submit" id="edit-object-submit-btn">Зберегти зміни</button>
      <div class="error-text hidden" id="edit-object-error-box"></div>
    </form>

    <div class="section">
      <div class="section-title"><span class="n">2</span><span class="icon">👥</span>Відповідальні за об'єкт</div>
      <div id="responsible-list">
        ${activeResponsible.length === 0 ? '<div class="hint-inline">Ще нікого не призначено.</div>' : ''}
        ${activeResponsible.map(r => `
          <div class="checkbox-row" style="justify-content:space-between">
            <label style="margin:0">${escHtml(r.users?.full_name || '—')} (${escHtml(r.users?.role || '—')})</label>
            <button type="button" class="btn-reject" style="flex:none;padding:8px 12px" data-toggle-resp="${r.id}" data-current-status="${escHtml(r.status)}">
              Зняти
            </button>
          </div>
        `).join('')}
      </div>

      ${availableToAdd.length > 0 ? `
        <label style="margin-top:18px">Додати відповідального</label>
        <select id="add-responsible-select">
          ${availableToAdd.map(u => `<option value="${u.id}">${escHtml(u.full_name)} (${escHtml(u.role)})</option>`).join('')}
        </select>
        <button type="button" class="btn-add-top" id="btn-add-responsible" style="margin-top:10px">+ Додати</button>
      ` : ''}

      ${inactiveResponsible.length > 0 ? `
        <div class="hint-inline" id="toggle-inactive-resp" style="margin-top:18px;cursor:pointer">▸ Неактивні (${inactiveResponsible.length})</div>
        <div id="inactive-responsible-list" class="hidden">
          ${inactiveResponsible.map(r => `
            <div class="checkbox-row" style="justify-content:space-between">
              <label style="margin:0">${escHtml(r.users?.full_name || '—')} (${escHtml(r.users?.role || '—')})</label>
              <div style="display:flex;gap:8px;flex:none">
                <button type="button" class="btn-confirm" style="flex:none;padding:8px 12px" data-toggle-resp="${r.id}" data-current-status="${escHtml(r.status)}">Повернути</button>
                <button type="button" class="btn-reject" style="flex:none;padding:8px 12px" data-delete-resp="${r.id}">Видалити</button>
              </div>
            </div>
          `).join('')}
        </div>
      ` : ''}
    </div>

    ${user.is_owner ? `
      <div class="section">
        <div class="section-title"><span class="n">3</span><span class="icon">🗑</span>Видалення об'єкта</div>
        <div class="hint-inline">Лише для випадково створених об'єктів, по яких немає жодного поданого звіту. Разом з об'єктом видаляються чернетки операторів, записи відповідальних і замовник, якщо він більше ніде не використовується. Дію не можна скасувати.</div>
        <button type="button" class="btn-reject" id="btn-delete-object" style="width:100%;margin-top:12px;padding:12px">🗑 Видалити назавжди</button>
      </div>
    ` : ''}
  `;

  const form = document.getElementById('edit-object-form');
  const submitBtn = document.getElementById('edit-object-submit-btn');
  const errorBox = document.getElementById('edit-object-error-box');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.classList.add('hidden');

    const name = document.getElementById('edit_object_name').value.trim();
    const shortName = document.getElementById('edit_object_short_name').value.trim();
    const customerId = document.getElementById('edit_object_customer_id').value;
    const startDate = document.getElementById('edit_object_start_date').value;
    const endDate = document.getElementById('edit_object_end_date').value;

    if (!name) {
      errorBox.textContent = "Вкажи назву об'єкта.";
      errorBox.classList.remove('hidden');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Збереження...';

    try {
      await supaUpdate('objects', `id=eq.${objectId}`, {
        name: name,
        short_name: shortName || null,
        is_base: document.getElementById('edit_object_is_base').checked,
        code: codeValue(document.getElementById('edit_object_code').value),
        customer_id: customerId,
        start_date: startDate || null,
        end_date: endDate || null
      });
      renderEditObject(user, objectId);
    } catch (err) {
      errorBox.textContent = objectSaveErrorText(err, codeValue(document.getElementById('edit_object_code').value), false);
      errorBox.classList.remove('hidden');
      submitBtn.disabled = false;
      submitBtn.textContent = "Зберегти зміни";
    }
  });

  document.querySelectorAll('[data-toggle-resp]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const newStatus = btn.dataset.currentStatus === 'Активний' ? 'Неактивний' : 'Активний';
      const originalLabel = btn.textContent;
      btn.disabled = true;
      btn.textContent = '...';
      try {
        await supaUpdate('object_responsible', `id=eq.${btn.dataset.toggleResp}`, { status: newStatus });
        renderEditObject(user, objectId);
      } catch (e) {
        alert('Помилка: ' + e.message);
        btn.disabled = false;
        btn.textContent = originalLabel;
      }
    });
  });

  document.querySelectorAll('[data-delete-resp]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Видалити цей запис назавжди? Дію не можна скасувати.')) return;
      const originalLabel = btn.textContent;
      btn.disabled = true;
      btn.textContent = '...';
      try {
        await supaDelete('object_responsible', `id=eq.${btn.dataset.deleteResp}`);
        renderEditObject(user, objectId);
      } catch (e) {
        alert('Помилка: ' + e.message);
        btn.disabled = false;
        btn.textContent = originalLabel;
      }
    });
  });

  const toggleInactiveEl = document.getElementById('toggle-inactive-resp');
  if (toggleInactiveEl) {
    toggleInactiveEl.addEventListener('click', () => {
      const inactiveListEl = document.getElementById('inactive-responsible-list');
      const nowHidden = inactiveListEl.classList.toggle('hidden');
      toggleInactiveEl.textContent = `${nowHidden ? '▸' : '▾'} Неактивні (${inactiveResponsible.length})`;
    });
  }

  const addRespBtn = document.getElementById('btn-add-responsible');
  if (addRespBtn) {
    addRespBtn.addEventListener('click', async () => {
      const selectedUserId = document.getElementById('add-responsible-select').value;
      addRespBtn.disabled = true;
      addRespBtn.textContent = 'Додавання...';
      try {
        // Якщо раніше був записаний і знятий — повертаємо його, а не дублюємо
        const existingInactive = (currentResponsible || []).find(r => r.user_id === selectedUserId && r.status !== 'Активний');
        if (existingInactive) {
          await supaUpdate('object_responsible', `id=eq.${existingInactive.id}`, { status: 'Активний' });
        } else {
          const assignId = await supaRpc('next_id', { p_prefix: 'ASSIGN' });
          await supaInsert('object_responsible', {
            id: assignId,
            object_id: objectId,
            user_id: selectedUserId,
            status: 'Активний'
          });
        }
        renderEditObject(user, objectId);
      } catch (e) {
        alert('Помилка: ' + e.message);
        addRespBtn.disabled = false;
        addRespBtn.textContent = '+ Додати';
      }
    });
  }

  const deleteObjectBtn = document.getElementById('btn-delete-object');
  if (deleteObjectBtn) {
    deleteObjectBtn.addEventListener('click', () => deleteObjectCompletely(user, objectId, deleteObjectBtn));
  }
}

// ---------- Видалення об'єкта назавжди (з 2026-10-12; з 2026-10-20 — лише 👑 власник, кнопку бачить лише він з 22.10) ----------
// Усю роботу робить функція Supabase delete_object_completely
// (delete_object_migration.sql): перевіряє роль, блокує, якщо є подані
// звіти, і видаляє все однією транзакцією. Спершу — пробний запуск
// (p_dry_run), щоб показати у вікні підтвердження, що саме буде видалено.

async function deleteObjectCompletely(user, objectId, btn) {
  const originalLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Перевірка...';

  const restoreBtn = () => {
    btn.disabled = false;
    btn.textContent = originalLabel;
  };

  let preview;
  try {
    preview = await supaRpc('delete_object_completely', {
      p_object_id: objectId,
      p_user_id: user.id,
      p_dry_run: true
    });
  } catch (e) {
    alert("Не вдалось перевірити об'єкт. Переконайтесь, що в Supabase виконано delete_object_migration.sql.\n\n" + e.message);
    restoreBtn();
    return;
  }

  if (!preview || !preview.ok) {
    alert((preview && preview.message) || "Цей об'єкт видалити не можна.");
    restoreBtn();
    return;
  }

  const lines = [];
  if (preview.drafts > 0) lines.push(`• чернеток операторів: ${preview.drafts}`);
  if (preview.responsible > 0) lines.push(`• записів відповідальних: ${preview.responsible}`);
  if (preview.incidents > 0) lines.push(`• поломок: ${preview.incidents}`);
  if (preview.customer_deleted && preview.customer_name) {
    lines.push(`• замовника «${preview.customer_name}» (більше ніде не використовується)`);
  }

  const confirmText =
    `Видалити об'єкт «${preview.object_name}» назавжди?` +
    (lines.length ? `\n\nРазом з ним буде видалено:\n${lines.join('\n')}` : '') +
    `\n\nЦе не можна скасувати.`;

  if (!confirm(confirmText)) {
    restoreBtn();
    return;
  }

  btn.textContent = 'Видалення...';
  try {
    const result = await supaRpc('delete_object_completely', {
      p_object_id: objectId,
      p_user_id: user.id,
      p_dry_run: false
    });
    if (!result || !result.ok) {
      alert((result && result.message) || "Цей об'єкт видалити не можна.");
      restoreBtn();
      return;
    }
    alert(`Об'єкт «${result.object_name}» видалено.`);
    renderManageObjects(user);
  } catch (e) {
    alert("Не вдалось видалити об'єкт: " + e.message);
    restoreBtn();
  }
}

// ---------- Деталі одного звіту (спільна розмітка для обох списків) ----------

function reportDetailsHtml(r) {
  const breakdownLine = r.has_breakdown
    ? `<div class="detail-row"><span class="label">Поломка:</span> ${escHtml(r.breakdown_description || '—')}</div>`
    : '';
  const repairLine = (r.has_breakdown && r.repair_hours && r.repair_hours > 0)
    ? `<div class="detail-row"><span class="label">Час ремонту:</span> ${r.repair_hours} год</div>`
    : '';
  const startNoteLine = r.start_hours_note
    ? `<div class="detail-row"><span class="label">Причина розбіжності мотогодин:</span> ${escHtml(r.start_hours_note)}</div>`
    : '';
  // (з 2026-12-05) мотогодин більше, ніж часу роботи — причина помітно
  const motoOverLine = r.moto_over_reason
    ? `<div class="discrepancy-box" style="margin:6px 0"><div class="flag">⚠ МОТОГОДИН БІЛЬШЕ, НІЖ ЧАСУ РОБОТИ</div>${escHtml(r.moto_over_reason)}</div>`
    : '';
  const downtimeLine = (r.downtime_hours && r.downtime_hours > 0)
    ? `<div class="detail-row"><span class="label">Простій:</span> ${r.downtime_hours} год — ${escHtml(r.downtime_reason || '—')}</div>`
    : '';
  const commuteLine = (r.commute_hours && r.commute_hours > 0)
    ? `<div class="detail-row"><span class="label">Дорога на роботу і назад:</span> ${r.commute_hours} год${r.commute_route ? ' — ' + escHtml(r.commute_route) : ''}</div>`
    : '';
  // Перебазування: з годинами — оператор їхав разом із технікою;
  // лише маршрут — техніку забрав трал без оператора (2026-10-02)
  const travelLine = (r.travel_hours && r.travel_hours > 0)
    ? `<div class="detail-row"><span class="label">Перебазування техніки:</span> ${r.travel_hours} год${r.travel_route ? ' — ' + escHtml(r.travel_route) : ''}</div>`
    : (r.travel_route && String(r.travel_route).trim()
      ? `<div class="detail-row"><span class="label">Перебазування техніки (трал, без оператора):</span> ${escHtml(r.travel_route)}</div>`
      : '');
  const transportLine = r.transported_people
    ? `<div class="detail-row"><span class="label">Перевезення людей:</span> ${r.transport_hours || '—'} год${r.transport_route ? ' — ' + escHtml(r.transport_route) : ''}</div>`
    : '';
  const fuelingLine = (r.fueling_liters && r.fueling_liters > 0)
    ? `<div class="detail-row"><span class="label">Заправка:</span> ${r.fueling_liters} л${r.fueling_source ? ' — ' + escHtml(r.fueling_source) : ''}</div>`
    : '';
  const noteLine = r.operator_note
    ? `<div class="detail-row"><span class="label">Примітка:</span> ${escHtml(r.operator_note)}</div>`
    : '';
  const customerLine = r.customer_name
    ? `<div class="detail-row"><span class="label">Замовник:</span> ${escHtml(r.customer_name)}</div>`
    : '';
  // Час фінального підтвердження — показується лише для вже закритих звітів
  const closedLine = r.final_closed_at
    ? `<div class="meta" style="margin-top:2px">Підтверджено: ${formatDateTimeUA(r.final_closed_at)}</div>`
    : '';

  // (з 2026-10-14) Звіт другого оператора (укладач, фреза): мотогодин і км
  // немає — їх веде основний оператор у своєму звіті
  const secondOperatorLine = r.is_second_operator
    ? `<div class="detail-row" style="margin-top:4px"><span class="status-chip status-wait">👥 Другий оператор</span> мотогодини веде основний оператор</div>`
    : '';

  const hoursLine = (r.start_hours !== null && r.start_hours !== undefined && r.end_hours !== null && r.end_hours !== undefined)
    ? `<div class="hours">${r.start_hours} → ${r.end_hours} год (разом ${r.total_moto_hours})</div>`
    : '';

  const kmLine = (r.start_km !== null && r.start_km !== undefined && r.end_km !== null && r.end_km !== undefined)
    ? `<div class="hours">${r.start_km} → ${r.end_km} км (разом ${r.total_km})</div>`
    : '';

  return `
    <div class="operator-name">${escHtml(r.users?.full_name || '—')}</div>
    <div class="meta">${escHtml(r.equipment?.name || '—')} · ${escHtml(r.objects?.name || '—')}</div>
    ${secondOperatorLine}
    ${customerLine}
    ${hoursLine}
    ${kmLine}
    <div class="detail-row"><span class="label">Час роботи:</span> ${formatTimeUA(r.start_time)} – ${formatTimeUA(r.end_time)}, людиногодин: ${r.total_person_hours}</div>
    <div class="detail-row"><span class="label">Обід:</span> ${r.lunch_hours} год</div>
    ${motoOverLine}
    ${commuteLine}
    ${travelLine}
    ${transportLine}
    ${downtimeLine}
    ${fuelingLine}
    ${breakdownLine}
    ${repairLine}
    ${startNoteLine}
    ${noteLine}
    <div class="meta" style="margin-top:4px">Подано: ${formatDateTimeUA(r.submitted_at)}</div>
    ${closedLine}
  `;
}

// ---------- Мої підтвердження: звіти, що очікують дії ----------

const REPORT_SELECT_FIELDS = 'id,work_date,status,equipment_id,customer_name,start_hours,end_hours,total_moto_hours,start_km,end_km,total_km,start_time,end_time,' +
  'lunch_hours,total_person_hours,commute_hours,commute_route,travel_hours,travel_route,transported_people,transport_route,transport_hours,' +
  'downtime_hours,downtime_reason,fueling_liters,fueling_source,' +
  'has_breakdown,breakdown_description,repair_hours,start_hours_note,moto_over_reason,is_second_operator,' +
  'operator_note,submitted_at,final_closed_at,equipment(name),objects(name),users!daily_reports_operator_id_fkey(full_name)';

async function renderPendingApprovals(user) {
  app.innerHTML = `
    ${topbarHtml('Мої підтвердження', roleSubtitle(user))}
    <div class="wrap" style="padding-top:14px">
      <div class="back-link" id="back-to-menu" style="margin:0 0 14px">← Назад до меню</div>
      <div id="pending-list" class="msg">Завантаження...</div>
    </div>
  `;
  document.getElementById('back-to-menu').addEventListener('click', () => goToRoleHome(user));

  let reports;
  try {
    reports = await supaGet(
      'daily_reports',
      `responsible_id=eq.${user.id}&status=eq.Очікує відповідального&select=${REPORT_SELECT_FIELDS}&order=work_date.asc`
    );
  } catch (e) {
    document.getElementById('pending-list').textContent = 'Помилка завантаження: ' + e.message;
    return;
  }

  const listEl = document.getElementById('pending-list');

  if (!reports || reports.length === 0) {
    listEl.textContent = 'Немає звітів, що очікують твого підтвердження.';
    return;
  }

  listEl.className = '';
  listEl.innerHTML = reports.map(r => `
    <div class="report-card" id="card-${r.id}">
      <div class="top-row">
        <span class="date">${formatDateUA(r.work_date)}</span>
        <span class="status-chip ${statusChipClass(r.status)}">${escHtml(r.status)}</span>
      </div>
      ${reportDetailsHtml(r)}
      <div class="approval-actions">
        <button class="btn-confirm" data-report-id="${r.id}" data-equipment-id="${r.equipment_id}" data-end-hours="${r.end_hours}" data-end-km="${r.end_km}">Підтвердити</button>
        <button class="btn-reject" data-report-id="${r.id}">На коригування</button>
      </div>
      <div class="reject-box hidden" id="reject-box-${r.id}">
        <label style="margin-top:0">Причина повернення на коригування</label>
        <textarea id="reject-comment-${r.id}" placeholder="Що потрібно виправити"></textarea>
        <button class="reject-confirm-btn" data-report-id="${r.id}">Підтвердити відхилення</button>
      </div>
    </div>
  `).join('');

  listEl.querySelectorAll('.btn-confirm').forEach(btn => {
    btn.addEventListener('click', () => confirmReport(
      user,
      btn.dataset.reportId,
      btn.dataset.equipmentId,
      parseFloat(btn.dataset.endHours),
      parseFloat(btn.dataset.endKm),
      btn
    ));
  });
  listEl.querySelectorAll('.btn-reject').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById(`reject-box-${btn.dataset.reportId}`).classList.remove('hidden');
      btn.closest('.approval-actions').classList.add('hidden');
    });
  });
  listEl.querySelectorAll('.reject-confirm-btn').forEach(btn => {
    btn.addEventListener('click', () => rejectReport(user, btn.dataset.reportId, btn));
  });
}

async function confirmReport(user, reportId, equipmentId, endHours, endKm, btn) {
  btn.disabled = true;
  btn.textContent = 'Обробка...';
  try {
    const confirmationCode = await supaRpc('next_id', { p_prefix: 'RESP' });
    const approvalId = await supaRpc('next_id', { p_prefix: 'APR' });

    await supaInsert('approvals', {
      id: approvalId,
      report_id: reportId,
      user_id: user.id,
      role: user.role,
      result: 'Підтверджено',
      telegram_id: tg.initDataUnsafe?.user?.id || null,
      confirmation_code: confirmationCode,
      status: 'Записано'
    }, { returnRows: false });

    // Підтвердження відповідальним (або адміністратором для приватних об'єктів)
    // тепер є фінальним кроком: одразу закриваємо звіт і оновлюємо
    // офіційні мотогодини техніки.
    await supaUpdate('daily_reports', `id=eq.${reportId}`, {
      status: 'Фінально підтверджено',
      final_closed_at: new Date().toISOString()
    });

    const equipmentUpdate = {};
    if (!isNaN(endHours)) equipmentUpdate.confirmed_hours = endHours;
    if (!isNaN(endKm)) equipmentUpdate.confirmed_km = endKm;
    if (Object.keys(equipmentUpdate).length > 0) {
      await supaUpdate('equipment', `id=eq.${equipmentId}`, equipmentUpdate);
    }

    document.getElementById(`card-${reportId}`).remove();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = 'Підтвердити';
    alert('Помилка: ' + e.message);
  }
}

async function rejectReport(user, reportId, btn) {
  const comment = document.getElementById(`reject-comment-${reportId}`).value.trim();
  if (!comment) {
    alert('Вкажи причину повернення на коригування.');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Обробка...';
  try {
    const approvalId = await supaRpc('next_id', { p_prefix: 'APR' });

    await supaInsert('approvals', {
      id: approvalId,
      report_id: reportId,
      user_id: user.id,
      role: user.role,
      result: 'Відхилено',
      telegram_id: tg.initDataUnsafe?.user?.id || null,
      comment: comment,
      status: 'Записано'
    }, { returnRows: false });

    await supaUpdate('daily_reports', `id=eq.${reportId}`, {
      status: 'Повернено на коригування'
    });

    document.getElementById(`card-${reportId}`).remove();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = 'Підтвердити відхилення';
    alert('Помилка: ' + e.message);
  }
}

// ---------- Історія: уже опрацьовані звіти ----------

async function renderApprovalHistory(user) {
  app.innerHTML = `
    ${topbarHtml('Історія', roleSubtitle(user))}
    <div class="wrap" style="padding-top:14px">
      <div class="back-link" id="back-to-menu-hist" style="margin:0 0 14px">← Назад до меню</div>
      <div id="history-list" class="msg">Завантаження...</div>
    </div>
  `;
  document.getElementById('back-to-menu-hist').addEventListener('click', () => goToRoleHome(user));

  let reports;
  try {
    reports = await supaGet(
      'daily_reports',
      `responsible_id=eq.${user.id}&status=not.in.(Очікує відповідального,Чернетка)&select=${REPORT_SELECT_FIELDS}&order=work_date.desc`
    );
  } catch (e) {
    document.getElementById('history-list').textContent = 'Помилка завантаження: ' + e.message;
    return;
  }

  const listEl = document.getElementById('history-list');

  if (!reports || reports.length === 0) {
    listEl.textContent = 'Опрацьованих звітів ще немає.';
    return;
  }

  listEl.className = '';
  listEl.innerHTML = reports.map(r => `
    <div class="report-card">
      <div class="top-row">
        <span class="date">${formatDateUA(r.work_date)}</span>
        <span class="status-chip ${statusChipClass(r.status)}">${escHtml(r.status)}</span>
      </div>
      ${reportDetailsHtml(r)}
    </div>
  `).join('');
}
