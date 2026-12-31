// ---------- 🔧 Гараж: ТО й ремонти (з 2026-12-31) ----------
// Пробна версія: кнопка в меню — лише у власника (renderAdminHome).
// Таблиці: garage_vehicles, garage_service_rules, garage_works; дані Wialon —
// garage_gps (останній стан) і garage_days (рух за день), їх пише лише Make.
// (docs/migrations/2026-12-31_garage_tables.sql). Права перевіряє база (RLS),
// тут лише ховаємо зайві кнопки. Видалення — лише власник.
// Усе в одній функції, щоб не створювати глобальних імен, крім renderGarage.

const renderGarage = (() => {
  const LIMIT = { km: 1000, h: 30, d: 14 };          // за скільки попереджати
  const UNIT = { km: 'км', h: 'м/г', d: 'дн.' };
  const COLOR = { red: '#C4390F', or: '#E0A200', gr: '#2B8A5A' };
  const LEVELS = [['red', 'Потрібне ТО'], ['or', 'Підходить термін'], ['gr', 'Справні'], ['no', 'Немає даних для ТО']];
  const STATUSES = ['В роботі', 'На ремонті', 'Не працює', 'Списана'];
  const TYPES = ['Тягач', 'Самоскид 4 осі', 'Самоскид 3 осі', 'Водовозка', 'Автогудронатор', 'Автокран', 'Бус',
    'Екскаватор', 'Автогрейдер', 'Каток', 'Асфальтоукладач', 'Фреза', 'Навантажувач', 'Бульдозер', 'Інше'];
  const ITEMS = ['Масло двигуна', 'Паливний фільтр', 'Повітряний фільтр', 'Гальмівні колодки', 'РВТ', 'Акумулятор', 'Шини'];
  const PICS = {
    dump: 'Самоскид', tractor: 'Тягач', truck: 'Вантажівка', water_man: 'Водовозка MAN', water_maz: 'Водовозка МАЗ',
    bitumen: 'Автогудронатор', excavator: 'Екскаватор гусеничний', excavator_wheel: 'Екскаватор колісний', grader: 'Автогрейдер',
    roller: 'Каток', paver: 'Асфальтоукладач', mill: 'Фреза', loader: 'Фронтальний навантажувач', skid: 'Міні-навантажувач'
  };
  const WITH_CUT = ['dump', 'tractor', 'water_man', 'water_maz', 'bitumen', 'grader', 'loader', 'excavator_wheel'];

  const MOVED_KM = 1;                                // менше — рух у дворі, машину не рахуємо задіяною

  let user = null, vehicles = [], rules = [], works = [], days = [];
  let S = null;

  const canManage = () => ['Адміністратор', 'Механік'].includes(user.role);
  const canEdit = () => canManage() || user.role === 'Помічник механіка';
  const has = v => v !== null && v !== undefined && v !== '';
  const nf = v => Math.abs(Number(v)).toLocaleString('uk-UA', { maximumFractionDigits: 1 });
  const today = () => isoDateLocal(new Date());
  const dayNo = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
  const cur = () => vehicles.find(v => v.id === S.id);
  const shiftDay = (iso, n) => new Date((dayNo(iso) + n) * 86400000).toISOString().slice(0, 10);
  // Зі щитка через Wialon; якщо даних немає або обрано «вручну» — те, що ввели
  const autoKm = v => !v.km_manual && has(v.gps?.km);
  const kmOf = v => (autoKm(v) ? Number(v.gps.km) : has(v.km) ? Number(v.km) : null);
  const canFix = w => canManage() || (canEdit() && w.created_by === user.id);

  // ----- Розрахунок термінів -----
  // Мотогодини пов'язаної техніки — з підтверджених звітів НАБ (0 = звітів ще не було)
  const hoursOf = v => (v.equipment?.tracks_moto_hours ? Number(v.equipment.confirmed_hours) || null : has(v.hours) ? Number(v.hours) : null);

  // Коли пункт міняли востаннє: остання робота з цим пунктом або початкові дані
  function lastDone(r) {
    const w = works.find(x => x.vehicle_id === r.vehicle_id && x.items.includes(r.item)); // works — від найновіших
    if (w && !(r.start_date && r.start_date > w.work_date)) return { km: w.km, h: w.hours, d: w.work_date };
    return { km: r.start_km, h: r.start_hours, d: r.start_date };
  }

  function ruleState(v, r) {
    const last = lastDone(r);
    const now = { km: kmOf(v), h: hoursOf(v), d: dayNo(today()) };
    const parts = [['km', r.interval_km, last.km], ['h', r.interval_hours, last.h], ['d', r.interval_days, last.d && dayNo(last.d)]]
      .filter(([u, int, from]) => has(int) && has(from) && has(now[u]))
      .map(([u, int, from]) => dueState(Number(from) + Number(int) - now[u], Number(int), u));
    parts.sort((a, b) => a.score - b.score);
    return { name: r.item, rule: r, ...(parts[0] || { level: 'no', score: Infinity }) };
  }

  function dueState(left, int, u) {
    const lim = Math.min(LIMIT[u], int / 2);
    return { left: u === 'km' ? Math.round(left) : left, int, u, score: left / lim, level: left < 0 ? 'red' : left <= lim ? 'or' : 'gr' };
  }

  function states(v) {
    const list = rules.filter(r => r.vehicle_id === v.id && r.is_active).map(r => ruleState(v, r));
    if (v.insurance_until) list.push({ name: 'Страховка', ...dueState(dayNo(v.insurance_until) - dayNo(today()), 365, 'd') });
    return list.sort((a, b) => a.score - b.score);
  }
  const worst = v => states(v)[0] || { level: 'no', score: Infinity };
  // Коротко про термін; для пункту без показників — чого бракує
  const say = s => (s.level === 'no' ? (s.name ? `${s.name}: бракує показників` : 'Інтервали ТО ще не задано')
    : `${s.name}: ${s.left < 0 ? 'прострочено на' : 'ще'} ${nf(s.left)} ${UNIT[s.u]}`);
  const bar = s => (s.level === 'no' ? '' : `<span class="gar-bar"><i style="width:${Math.max(4, Math.min(100, 100 - s.left / s.int * 100))}%;background:${COLOR[s.level]}"></i></span>`);

  // ----- Шматочки екрана -----
  const pic = (v, suffix = '') => `img/garage/${v.picture}${suffix}.webp`;
  const plate = v => (v.reg_number ? `<span class="gar-pl"><i></i><b>${escHtml(v.reg_number)}</b></span>` : '');
  const line = (a, b) => `<div class="gar-r"><span>${a}</span><b>${b}</b></div>`;
  const head = (title, sub, back) => `<header class="gar-hd"><button data-go="${back}">‹ ${back === 'exit' ? 'Меню' : 'Назад'}</button><h1>${title}</h1><p>${sub}</p></header>`;
  const nav = () => `<nav class="gar-nav">${[['list', 'Гараж'], ['move', 'Рух за день'], ['log', 'Ремонти']].map(([k, t]) => `<button data-go="${k}" class="${S.screen === k || (S.screen === 'machine' && k === 'list') ? 'on' : ''}">${t}</button>`).join('')}</nav>`;
  const seg = (name, list, value) => `<div class="gar-seg">${list.map(([k, t]) => `<button type="button" data-set="${name}:${k}" class="${value === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const meter = v => [has(kmOf(v)) ? `${nf(Math.round(kmOf(v)))} км` : '', has(hoursOf(v)) ? `${nf(hoursOf(v))} м/г` : '', has(v.gps?.fuel_liters) ? `${nf(Math.round(v.gps.fuel_liters))} л` : ''].filter(Boolean).join(', ');
  const field = (id, label, value = '', attrs = '') => `<label for="${id}">${label}</label><input id="${id}" value="${escHtml(value ?? '')}" ${attrs}>`;
  const select = (id, label, list, value) => `<label for="${id}">${label}</label><select id="${id}">${list.map(([k, t]) => `<option value="${escHtml(k)}" ${k === (value ?? '') ? 'selected' : ''}>${escHtml(t)}</option>`).join('')}</select>`;
  const opt = "<small>необов'язково</small>";

  function row(v) {
    const s = worst(v);
    return `<button class="gar-it" data-id="${escHtml(v.id)}">
      ${PICS[v.picture] ? `<img alt="" loading="lazy" src="${pic(v)}">` : `<span class="gar-nopic">${escHtml(v.vehicle_type || 'без фото')}</span>`}
      <span class="t"><span class="gar-nm">${escHtml(v.name)}</span>${plate(v)} ${meter(v) ? `<span class="gar-note">${meter(v)}</span>` : ''}
      ${v.status !== 'В роботі' ? `<span class="gar-tag">${escHtml(v.status)}</span>` : ''}
      <span class="gar-st ${s.level}">${escHtml(say(s))}</span>${bar(s)}</span></button>`;
  }

  function acc(key, title, count, cls, body, sub = '') {
    const open = !!S.open[key];
    return `<div class="gar-acc ${open ? 'o' : ''}"><button data-acc="${escHtml(key)}" aria-expanded="${open}"><span class="g">${escHtml(title)}${sub ? `<small>${sub}</small>` : ''}</span>${count === '' ? '' : `<span class="gar-n ${count ? cls : ''}">${count}</span>`}<span class="gar-ch"></span></button>${open ? body() : ''}</div>`;
  }
  const rows = list => (list.length ? `<div class="gar-list">${list.map(row).join('')}</div>` : '<p class="gar-note" style="padding:0 14px">Тут поки порожньо</p>');

  function groupsHtml() {
    const q = normSearch(S.q).replace(/ /g, '');
    const all = vehicles.filter(v => v.kind === S.kind).sort((a, b) => worst(a).score - worst(b).score || a.name.localeCompare(b.name, 'uk'));
    if (q) {
      const found = all.filter(v => normSearch([v.name, v.vehicle_type, v.reg_number].join(' ')).replace(/ /g, '').includes(q));
      return found.length ? `<p class="gar-note">Знайдено: ${found.length}</p>${rows(found)}` : '<p class="gar-note">Нічого не знайдено. Змініть пошук.</p>';
    }
    const live = all.filter(v => v.status !== 'Списана'), off = all.filter(v => v.status === 'Списана');
    const html = S.by === 'due'
      ? LEVELS.map(([k, t]) => { const l = live.filter(v => worst(v).level === k); return acc(`${S.kind}:${k}`, t, l.length, k, () => rows(l)); })
      : [...new Set(live.map(v => v.vehicle_type || 'Інше'))].sort((a, b) => a.localeCompare(b, 'uk')).map(type => {
        const l = live.filter(v => (v.vehicle_type || 'Інше') === type), n = k => l.filter(v => worst(v).level === k).length;
        const red = n('red'), or = n('or'), no = n('no');
        return acc(`${S.kind}:${type}`, type, l.length, red ? 'red' : or ? 'or' : no ? '' : 'gr', () => rows(l),
          red ? `потрібне ТО: ${red}` : or ? `підходить термін: ${or}` : no ? `немає даних для ТО: ${no}` : 'усі справні');
      });
    if (off.length) html.push(acc(`${S.kind}:off`, 'Списані', off.length, '', () => rows(off)));
    return html.join('');
  }

  function workRow(w, withMachine) {
    const v = withMachine && vehicles.find(x => x.id === w.vehicle_id);
    const title = w.items.length ? w.items.join(', ') : w.description;
    return `<div class="gar-it"><span class="t"><span class="gar-nm">${escHtml(w.work_type)}: ${escHtml(title)}</span>
      ${v ? `<span style="display:block;margin:3px 0">${escHtml(v.name)} ${plate(v)}</span>` : ''}
      ${w.items.length && w.description ? `<span style="display:block">${escHtml(w.description)}</span>` : ''}
      <span class="gar-note">${[formatDateUA(w.work_date), has(w.km) ? `${nf(w.km)} км` : '', has(w.hours) ? `${nf(w.hours)} м/г` : '', has(w.cost) ? `${nf(w.cost)} грн` : '', escHtml(w.performed_by || '')].filter(Boolean).join(', ')}<br>Записав(ла): ${escHtml(w.author?.full_name || '—')}</span>
      ${canFix(w) || user.is_owner ? `<span class="gar-acts">${canFix(w) ? `<button data-fix="${escHtml(w.id)}">Змінити</button>` : ''}${user.is_owner ? `<button class="gar-del" data-del="garage_works:${escHtml(w.id)}">Видалити</button>` : ''}</span>` : ''}</span></div>`;
  }

  // ----- Рух за день (Wialon) -----
  function moveGroups(day) {
    const cars = vehicles.filter(v => v.kind === 'Автомобіль' && v.wialon_unit_id && v.status !== 'Списана');
    const g = { used: [], yard: [], still: [], lost: [] };
    cars.forEach(v => {
      const d = days.find(x => x.vehicle_id === v.id && x.day === day);
      if (d) g[has(d.km) && Number(d.km) < MOVED_KM ? 'yard' : 'used'].push({ v, d });
      else g[noSignal(v, day) ? 'lost' : 'still'].push({ v });
    });
    g.used.sort((a, b) => Number(b.d.km ?? 0) - Number(a.d.km ?? 0));
    return { g, total: cars.length };
  }
  const noSignal = (v, day) => !v.gps?.last_at || isoDateLocal(new Date(v.gps.last_at)) < day;
  const hm = iso => new Date(iso).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
  const isMoving = v => Number(v.gps?.speed || 0) > 5;
  function moveText({ v, d }) {
    if (!d) return v.gps?.last_at ? `Останній зв’язок: ${formatDateTimeUA(v.gps.last_at)}` : 'Зв’язку ще не було';
    return [has(d.km) ? `${nf(d.km)} км` : 'кілометри невідомі', d.first_at && d.last_at ? `з ${hm(d.first_at)} до ${hm(d.last_at)}` : ''].filter(Boolean).join(', ');
  }
  const moveRows = (list, lost) => (list.length ? `<div class="gar-list">${list.map(x => `<button class="gar-it" data-id="${escHtml(x.v.id)}">
      ${PICS[x.v.picture] ? `<img alt="" loading="lazy" src="${pic(x.v)}">` : `<span class="gar-nopic">${escHtml(x.v.vehicle_type || 'без фото')}</span>`}
      <span class="t"><span class="gar-nm">${escHtml(x.v.name)}</span>${plate(x.v)}
      ${x.d || lost ? `<span class="gar-mv">${moveText(x)}</span>` : ''}</span></button>`).join('')}</div>` : '<p class="gar-note" style="padding:0 14px">Таких немає</p>');

  // ----- Екрани -----
  const screens = {
    list() {
      return head('Гараж', `${vehicles.filter(v => v.status !== 'Списана').length} машин`, 'exit') + `<div class="gar-w">
        ${seg('kind', [['Автомобіль', 'Автомобілі'], ['Спецтехніка', 'Спецтехніка']], S.kind)}
        <input id="gar-q" type="search" aria-label="Пошук" placeholder="Номер або назва" autocomplete="off" value="${escHtml(S.q)}" style="margin-top:10px">
        ${acc('view', `Показати: ${S.by === 'due' ? 'за терміном ТО' : 'за видом техніки'}`, '', '', () => `<div class="gar-list">${[['due', 'За терміном ТО'], ['type', 'За видом техніки']].map(([k, t]) => `<button class="gar-ck ${S.by === k ? 'on' : ''}" data-by="${k}"><i>${S.by === k ? '✓' : ''}</i>${t}</button>`).join('')}</div>`)}
        <div id="gar-groups">${groupsHtml()}</div>
        ${canManage() ? '<button class="gar-go2" data-go="add">Додати машину</button>' : ''}</div>${nav()}`;
    },

    machine() {
      const v = cur(), st = states(v), vWorks = works.filter(w => w.vehicle_id === v.id), h = hoursOf(v);
      const cut = WITH_CUT.includes(v.picture), km = kmOf(v), kmAt = autoKm(v) ? v.gps.km_at : v.km_at;
      const move = days.find(d => d.vehicle_id === v.id && d.day === today());
      const stage = !PICS[v.picture] ? '' : cut
        ? `<div class="gar-stage ${S.cut ? 'x' : ''}"><div class="ph"><img alt="" src="${pic(v, '_side')}"><img class="cut" alt="" src="${pic(v, '_cut')}"></div><div class="gar-view"><button class="gar-chip ${S.cut ? '' : 'on'}" data-cut="">Звичайний вид</button><button class="gar-chip ${S.cut ? 'on' : ''}" data-cut="1">Розріз</button></div></div>`
        : `<div class="gar-stage one"><img alt="" src="${pic(v)}"></div>`;
      const tabs = {
        to: () => (st.length ? `<div class="gar-list">${st.map(s => `<${s.rule && canManage() ? `button data-rule="${escHtml(s.rule.id)}"` : 'div'} class="gar-it"><span class="t"><span class="gar-nm">${escHtml(s.name)}</span><span class="gar-st ${s.level}">${s.level === 'no' ? 'Бракує показників: коли міняли або скільки зараз' : `${s.left < 0 ? 'Прострочено на' : 'Ще'} ${nf(s.left)} ${UNIT[s.u]}`}</span>${bar(s)}</span></${s.rule && canManage() ? 'button' : 'div'}>`).join('')}</div>`
          : '<p class="gar-note">Інтервали ТО ще не задано.</p>') + (canManage() ? '<button class="gar-go2" data-rule="">Додати, що й коли міняти</button>' : ''),
        rep: () => (vWorks.length ? `<div class="gar-list">${vWorks.map(w => workRow(w)).join('')}</div>` : '<p class="gar-note">Робіт ще не записано.</p>'),
        doc: () => `<div class="gar-box" style="margin:0">${line('Страховка до', v.insurance_until ? formatDateUA(v.insurance_until) : 'не внесено')}${line('Бак', has(v.tank_liters) ? `${nf(v.tank_liters)} л` : 'не внесено')}${line('GPS Wialon', v.wialon_unit_id ? 'є' : 'немає')}${v.gps?.last_at ? line('Останній зв’язок', formatDateTimeUA(v.gps.last_at)) : ''}</div>`
      };
      return head(escHtml(v.name), plate(v) || escHtml(v.vehicle_type || ''), S.from) + `<div class="gar-w">${stage}
        <div class="gar-box">${line('Статус', escHtml(v.status))}
        ${v.kind === 'Автомобіль' || has(km) ? line('Кілометраж', has(km) ? `${nf(Math.round(km))} км${kmAt ? `<small>${autoKm(v) ? 'Wialon' : 'внесено'} ${formatDateTimeUA(kmAt)}</small>` : ''}` : 'не внесено') : ''}
        ${has(v.gps?.fuel_liters) ? line('Паливо в баку', `${nf(Math.round(v.gps.fuel_liters))} л${v.gps.fuel_at ? `<small>Wialon ${formatDateTimeUA(v.gps.fuel_at)}</small>` : ''}`) : ''}
        ${v.kind === 'Автомобіль' && v.gps ? line('Сьогодні', move ? moveText({ v, d: move }) : noSignal(v, today()) ? 'немає зв’язку' : 'не рухалась') : ''}
        ${v.kind === 'Спецтехніка' || has(h) ? line('Мотогодини', has(h) ? `${nf(h)} м/г${v.equipment?.tracks_moto_hours ? ', зі звітів' : ''}` : 'не внесено') : ''}
        ${v.note ? line('Примітка', escHtml(v.note)) : ''}</div>
        ${canEdit() ? '<button class="gar-go" data-go="work">Записати ТО або ремонт</button><button class="gar-go2" data-go="meter">Показники й примітка</button>' : ''}
        ${canManage() ? '<button class="gar-go2" data-go="edit">Змінити статус і дані машини</button>' : ''}
        <div style="margin:16px 0 10px">${seg('tab', [['to', 'ТО'], ['rep', 'Ремонти'], ['doc', 'Документи']], S.tab)}</div>${tabs[S.tab]()}
        ${user.is_owner ? `<button class="gar-del" style="margin-top:18px" data-del="garage_vehicles:${escHtml(v.id)}">Видалити машину назавжди</button>` : ''}</div>${nav()}`;
    },

    work() {
      const v = cur(), w = works.find(x => x.id === S.workId), names = [...new Set([...(w?.items || []), ...rules.filter(r => r.vehicle_id === v.id && r.is_active).map(r => r.item), ...ITEMS])];
      return head(w ? 'Змінити запис' : 'Записати роботу', `${escHtml(v.name)} ${plate(v)}`, 'machine') + `<form class="gar-w" id="gar-form">
        ${seg('wtype', [['ТО', 'Планове ТО'], ['Ремонт', 'Ремонт']], S.wtype)}
        <label>Що замінили</label><div class="gar-list">${names.map(n => `<button type="button" class="gar-ck ${S.items.includes(n) ? 'on' : ''}" role="checkbox" aria-checked="${S.items.includes(n)}" data-item="${escHtml(n)}"><i>${S.items.includes(n) ? '✓' : ''}</i>${escHtml(n)}</button>`).join('')}</div>
        ${field('g-date', 'Дата', w ? w.work_date : today(), `type="date" max="${today()}"`)}
        ${v.kind === 'Автомобіль' ? field('g-km', 'Кілометраж на момент роботи', w ? w.km : kmOf(v), 'inputmode="decimal"') : ''}
        ${v.kind === 'Спецтехніка' || has(hoursOf(v)) || has(w?.hours) ? field('g-hours', 'Мотогодини на момент роботи', w ? w.hours : hoursOf(v), 'inputmode="decimal"') : ''}
        <label for="g-desc">Опис і запчастини <small>обов'язково, якщо нічого не відмічено</small></label><textarea id="g-desc" rows="3" placeholder="Наприклад: масло 10W-40, 36 л">${escHtml(w?.description || '')}</textarea>
        ${field('g-who', `Хто робив ${opt}`, w?.performed_by)}${field('g-cost', `Вартість, грн ${opt}`, w?.cost, 'inputmode="decimal"')}
        <p class="gar-err" role="alert"></p><button class="gar-go" type="button" data-save>Зберегти</button></form>`;
    },

    meter() {
      const v = cur();
      return head('Показники', `${escHtml(v.name)} ${plate(v)}`, 'machine') + `<form class="gar-w" id="gar-form">
        ${has(v.gps?.km) ? select('g-src', 'Звідки брати кілометраж', [['', `З Wialon: ${nf(Math.round(v.gps.km))} км`], ['1', 'Вводити вручну']], v.km_manual ? '1' : '') : ''}
        <div id="g-kmbox" ${autoKm(v) ? 'hidden' : ''}>${field('g-km', 'Кілометраж, км', v.km, 'inputmode="decimal"')}</div>
        ${v.equipment?.tracks_moto_hours ? `<p class="gar-note" style="margin-top:16px">Мотогодини: ${has(hoursOf(v)) ? nf(hoursOf(v)) : 'звітів ще немає'}. Беруться з підтверджених звітів, тут їх не змінюють.</p>` : field('g-hours', 'Мотогодини', v.hours, 'inputmode="decimal"')}
        <label for="g-note">Примітка ${opt}</label><textarea id="g-note" rows="3">${escHtml(v.note || '')}</textarea>
        <p class="gar-err" role="alert"></p><button class="gar-go" type="button" data-save>Зберегти</button></form>`;
    },

    edit() { return machineForm(cur()); },
    add() { return machineForm(null); },

    rule() {
      const v = cur(), r = rules.find(x => x.id === S.ruleId);
      return head(r ? 'Змінити інтервал' : 'Що й коли міняти', `${escHtml(v.name)} ${plate(v)}`, 'machine') + `<form class="gar-w" id="gar-form">
        ${field('g-item', 'Що міняти', r?.item, 'list="gar-items" placeholder="Масло двигуна"')}<datalist id="gar-items">${ITEMS.map(i => `<option value="${escHtml(i)}">`).join('')}</datalist>
        <label style="margin-bottom:0">Кожні <small>досить одного; якщо кілька, рахується те, що настане раніше</small></label>
        ${field('g-ikm', '<small>кілометрів</small>', r?.interval_km, 'inputmode="decimal"')}${field('g-ih', '<small>мотогодин</small>', r?.interval_hours, 'inputmode="decimal"')}${field('g-id', '<small>днів</small>', r?.interval_days, 'inputmode="numeric"')}
        <label style="margin-bottom:0">Коли міняли востаннє <small>до появи «Гаража»</small></label>
        ${field('g-sd', '<small>дата</small>', r?.start_date, `type="date" max="${today()}"`)}${field('g-skm', '<small>кілометраж тоді</small>', r?.start_km, 'inputmode="decimal"')}${field('g-sh', '<small>мотогодини тоді</small>', r?.start_hours, 'inputmode="decimal"')}
        <p class="gar-err" role="alert"></p><button class="gar-go" type="button" data-save>Зберегти</button>
        ${r && user.is_owner ? `<button type="button" class="gar-del" data-del="garage_service_rules:${escHtml(r.id)}">Видалити цей пункт</button>` : ''}</form>`;
    },

    move() {
      const day = S.day || today(), now = day === today(), { g, total } = moveGroups(day);
      const at = vehicles.map(v => v.gps?.updated_at).filter(Boolean).sort().pop();
      const moving = g.used.concat(g.yard, g.still).filter(x => isMoving(x.v));
      const sum = g.used.reduce((s, x) => s + Number(x.d.km || 0), 0), still = g.yard.length + g.still.length;
      const part = (n, cls) => (n ? `<i class="${cls}" style="flex:${n}"></i>` : '');
      const key = (n, cls, t) => `<li><i class="${cls}"></i>${t}<b>${n}</b></li>`;
      return head('Рух за день', at ? `Автомобілі, Wialon на ${formatDateTimeUA(at)}` : 'Даних Wialon ще немає', 'exit') + `<div class="gar-w">
        <div class="gar-day"><button data-day="${shiftDay(day, -1)}" aria-label="Попередній день" ${dayNo(today()) - dayNo(day) >= 30 ? 'disabled' : ''}>‹</button><b>${now ? 'Сьогодні' : day === shiftDay(today(), -1) ? 'Учора' : ''} ${formatDateUA(day)}</b><button data-day="${shiftDay(day, 1)}" aria-label="Наступний день" ${now ? 'disabled' : ''}>›</button></div>
        <div class="gar-box gar-sum"><p><b>${g.used.length}</b> з ${total} автомобілів задіяно</p>
          <div class="gar-parts">${part(g.used.length, 'u')}${part(still, 's')}${part(g.lost.length, 'l')}</div>
          <ul>${key(g.used.length, 'u', 'Задіяні')}${key(still, 's', 'Стояли')}${key(g.lost.length, 'l', 'Немає зв’язку')}</ul>
          ${line('Проїхали разом', `${nf(Math.round(sum))} км`)}${now ? line('У русі зараз', at ? `${moving.length}<small>на ${hm(at)}</small>` : '—') : ''}</div>
        ${now && moving.length ? acc('mv:now', 'У русі зараз', moving.length, 'gr', () => moveRows(moving)) : ''}
        ${acc('mv:used', 'Задіяні', g.used.length, 'or', () => moveRows(g.used), `проїхали ${MOVED_KM} км і більше`)}
        ${g.yard.length ? acc('mv:yard', 'Рух у дворі', g.yard.length, '', () => moveRows(g.yard), `менше ${MOVED_KM} км, рахуємо як «стояли»`) : ''}
        ${acc('mv:still', 'Не рухались', g.still.length, '', () => moveRows(g.still))}
        ${acc('mv:lost', 'Немає зв’язку', g.lost.length, 'red', () => moveRows(g.lost, true), 'трекер у цей день мовчав')}</div>${nav()}`;
    },

    log() {
      return head('Ремонти', 'Останні записи по всій техніці', 'exit') + `<div class="gar-w">${works.length ? `<div class="gar-list">${works.slice(0, 100).map(w => workRow(w, true)).join('')}</div>` : '<p class="gar-note">Робіт ще не записано. Відкрийте машину й натисніть «Записати ТО або ремонт».</p>'}</div>${nav()}`;
    }
  };

  function machineForm(v) {
    const types = [...new Set([...TYPES, ...(v?.vehicle_type ? [v.vehicle_type] : [])])];
    return head(v ? 'Дані машини' : 'Нова машина', v ? `${escHtml(v.name)} ${plate(v)}` : 'З’явиться лише в «Гаражі»', v ? 'machine' : 'list') + `<form class="gar-w" id="gar-form">
      ${v ? select('g-status', 'Статус <small>«Списана» прибирає машину зі списків, історія лишається</small>', STATUSES.map(s => [s, s]), v.status) : ''}
      ${select('g-kind', 'Група', [['Автомобіль', 'Автомобіль'], ['Спецтехніка', 'Спецтехніка']], v ? v.kind : S.kind)}
      ${field('g-name', 'Назва', v?.name, 'placeholder="MAN"')}${field('g-reg', `Держномер ${opt}`, v?.reg_number)}
      ${select('g-type', 'Вид', types.map(t => [t, t]), v?.vehicle_type || 'Інше')}
      ${select('g-pic', 'Картинка', [['', 'Без картинки'], ...Object.entries(PICS)], v?.picture)}
      ${field('g-ins', `Страховка до ${opt}`, v?.insurance_until, 'type="date"')}${field('g-tank', `Бак, літрів ${opt}`, v?.tank_liters, 'inputmode="decimal"')}${field('g-unit', `Номер об’єкта у Wialon ${opt}`, v?.wialon_unit_id, 'inputmode="numeric"')}
      <p class="gar-err" role="alert"></p><button class="gar-go" type="button" data-save>Зберегти</button></form>`;
  }

  // ----- Збереження -----
  const val = id => (document.getElementById(id)?.value ?? '').trim();
  function num(id, name) {
    const raw = val(id).replace(/\s/g, '').replace(',', '.');
    if (raw === '') return null;
    if (!/^\d+(\.\d+)?$/.test(raw)) throw new Error(`${name}: введіть число`);
    return Number(raw);
  }
  // База може тихо не змінити жодного рядка, якщо немає прав
  async function update(table, id, data) {
    const rows = await supaUpdate(table, `id=eq.${encodeURIComponent(id)}`, data);
    if (!rows?.length) throw new Error('Не збережено: немає прав на цю зміну');
  }

  const savers = {
    async work() {
      const v = cur(), date = val('g-date'), km = num('g-km', 'Кілометраж'), hours = num('g-hours', 'Мотогодини');
      if (!date || date > today()) throw new Error('Вкажіть дату, не пізніше сьогодні');
      if (!S.items.length && !val('g-desc')) throw new Error('Відмітьте, що замінили, або опишіть роботу');
      const data = {
        work_type: S.wtype, work_date: date, items: S.items,
        description: val('g-desc') || null, performed_by: val('g-who') || null, cost: num('g-cost', 'Вартість')
      };
      // Немає поля у формі — не чіпаємо те, що вже записано
      if (document.getElementById('g-km')) data.km = km;
      if (document.getElementById('g-hours')) data.hours = hours;
      if (S.workId) {
        await update('garage_works', S.workId, data);
        S.tab = 'rep';
        return ['Запис змінено', 'machine'];
      }
      await supaInsert('garage_works', { ...data, vehicle_id: v.id });
      // Робота за сьогодні з більшим показником — оновлюємо й показник машини
      const m = {};
      if (date === today() && has(km) && !autoKm(v) && km > Number(v.km ?? -1)) Object.assign(m, { km, km_at: new Date().toISOString() });
      if (date === today() && has(hours) && !v.equipment?.tracks_moto_hours && hours > Number(v.hours ?? -1)) Object.assign(m, { hours, hours_at: new Date().toISOString() });
      let text = 'Роботу записано';
      if (Object.keys(m).length) {
        try { await update('garage_vehicles', v.id, m); } catch (e) { text = 'Роботу записано, але показник машини не оновився'; }
      }
      S.tab = 'rep';
      return [text, 'machine'];
    },
    async meter() {
      const v = cur(), km = num('g-km', 'Кілометраж'), data = { note: val('g-note') || null }, at = new Date().toISOString();
      if (document.getElementById('g-src')) data.km_manual = val('g-src') === '1';
      if (data.km_manual && !has(km)) throw new Error('Введіть кілометраж або оберіть «З Wialon»');
      if (km !== (has(v.km) ? Number(v.km) : null)) {
        if (has(km) && has(v.km) && km < Number(v.km) && !confirm(`Новий кілометраж менший за попередній (${nf(v.km)} км). Зберегти?`)) return null;
        Object.assign(data, { km, km_at: has(km) ? at : null });
      }
      if (document.getElementById('g-hours')) {
        const hours = num('g-hours', 'Мотогодини');
        if (hours !== (has(v.hours) ? Number(v.hours) : null)) Object.assign(data, { hours, hours_at: has(hours) ? at : null });
      }
      await update('garage_vehicles', v.id, data);
      return ['Показники збережено', 'machine'];
    },
    async edit() {
      await update('garage_vehicles', S.id, { ...machineData(), status: val('g-status') });
      S.kind = val('g-kind');
      return ['Дані машини збережено', 'machine'];
    },
    async add() {
      const [v] = await supaInsert('garage_vehicles', machineData());
      S.id = v.id; S.kind = v.kind; S.tab = 'to';
      return ['Машину додано', 'machine'];
    },
    async rule() {
      const data = {
        item: val('g-item'), interval_km: num('g-ikm', 'Кілометри'), interval_hours: num('g-ih', 'Мотогодини'), interval_days: num('g-id', 'Дні'),
        start_date: val('g-sd') || null, start_km: num('g-skm', 'Кілометраж тоді'), start_hours: num('g-sh', 'Мотогодини тоді')
      };
      if (!data.item) throw new Error('Вкажіть, що міняти');
      if (!data.interval_km && !data.interval_hours && !data.interval_days) throw new Error('Вкажіть хоча б один інтервал, більший за нуль');
      if ([data.interval_km, data.interval_hours, data.interval_days].includes(0)) throw new Error('Інтервал має бути більший за нуль або порожній');
      if (has(data.interval_days) && !Number.isInteger(data.interval_days)) throw new Error('Дні: введіть ціле число');
      if (S.ruleId) await update('garage_service_rules', S.ruleId, data);
      else await supaInsert('garage_service_rules', { ...data, vehicle_id: S.id });
      S.tab = 'to';
      return ['Збережено', 'machine'];
    }
  };

  function machineData() {
    if (!val('g-name')) throw new Error('Вкажіть назву');
    const tank = num('g-tank', 'Бак');
    if (tank === 0) throw new Error('Бак має бути більший за нуль або порожній');
    const unit = val('g-unit');
    if (unit && !/^\d+$/.test(unit)) throw new Error('Номер у Wialon: лише цифри');
    return { kind: val('g-kind'), wialon_unit_id: unit || null, name: val('g-name'), reg_number: val('g-reg') || null, vehicle_type: val('g-type'), picture: val('g-pic') || null, insurance_until: val('g-ins') || null, tank_liters: tank };
  }

  function errorText(e) {
    const t = String(e.message || e);
    if (t.includes('garage_vehicles_reg_number_unique')) return 'Машина з таким номером уже є';
    if (t.includes('garage_vehicles_wialon_unit_id_key')) return 'Такий номер Wialon уже має інша машина';
    if (t.includes('garage_service_rules_item_unique')) return 'Такий пункт у цієї машини вже є';
    if (t.includes('42501') || t.includes('row-level security')) return 'Немає прав на цю дію';
    if (t.includes('23503')) return 'Не можна видалити: до запису є прив’язані дані';
    return t;
  }

  // ----- Дані, малювання, кнопки -----
  // Останні 1000 робіт (обмеження API). Коли робіт стане більше — рахувати
  // останню заміну в базі, а не тут.
  async function load() {
    [vehicles, rules, works, days] = await Promise.all([
      supaGet('garage_vehicles', 'select=*,equipment(confirmed_hours,tracks_moto_hours),gps:garage_gps(*)&order=name.asc'),
      supaGet('garage_service_rules', 'select=*&order=item.asc'),
      supaGet('garage_works', 'select=*,author:users(full_name)&order=work_date.desc,created_at.desc&limit=1000'),
      supaGet('garage_days', `select=*&day=gte.${shiftDay(today(), -30)}&order=day.desc`) // лише дні, коли машина рухалась
    ]);
  }

  function go(screen) {
    if (screen === 'exit') { backToRoleMenu(user); scrollTo(0, 0); return; }
    if (screen === 'work') { S.items = []; S.wtype = 'ТО'; S.workId = null; }
    S.screen = screen;
    draw();
    scrollTo(0, 0);
  }

  function draw(toast) {
    app.innerHTML = `<div class="gar">${screens[S.screen]()}${toast ? `<div class="gar-toast" role="status">${toast}</div>` : ''}</div>`;
    if (toast) setTimeout(() => app.querySelector('.gar-toast')?.remove(), 3500);
    const q = document.getElementById('gar-q');
    if (q) q.oninput = () => { S.q = q.value; document.getElementById('gar-groups').innerHTML = groupsHtml(); };
    const src = document.getElementById('g-src');
    if (src) src.onchange = () => { document.getElementById('g-kmbox').hidden = src.value !== '1'; };
    const root = app.firstElementChild;
    root.onsubmit = e => { e.preventDefault(); root.querySelector('[data-save]')?.click(); };
    root.onclick = onClick;
  }

  async function onClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if ('go' in d) go(d.go);
    else if ('acc' in d) { S.open[d.acc] = !S.open[d.acc]; draw(); }
    else if ('by' in d) { S.by = d.by; S.open.view = false; draw(); }
    else if ('id' in d) { S.from = S.screen === 'move' ? 'move' : 'list'; S.id = d.id; S.tab = 'to'; S.cut = false; go('machine'); }
    else if ('cut' in d) { S.cut = !!d.cut; draw(); }
    else if ('day' in d) { S.day = d.day; draw(); }
    else if ('fix' in d) fixWork(d.fix);
    else if ('rule' in d) { S.ruleId = d.rule || null; go('rule'); }
    else if ('item' in d) toggleItem(b, d.item);
    else if ('set' in d) {
      const [k, v] = d.set.split(':');
      S[k] = v;
      // У формі не перемальовуємо все, щоб не стерти введене
      if (k === 'wtype') b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      else draw();
    }
    else if ('save' in d) save(b);
    else if ('del' in d) remove(b, d.del);
  }

  function fixWork(id) {
    const w = works.find(x => x.id === id);
    Object.assign(S, { id: w.vehicle_id, workId: id, items: [...w.items], wtype: w.work_type, screen: 'work' });
    draw();
    scrollTo(0, 0);
  }

  function toggleItem(b, name) {
    const on = !S.items.includes(name);
    S.items = on ? [...S.items, name] : S.items.filter(x => x !== name);
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on);
    b.firstElementChild.textContent = on ? '✓' : '';
  }

  async function save(b) {
    const err = app.querySelector('.gar-err');
    err.textContent = '';
    b.disabled = true;
    let done;
    try {
      done = await savers[S.screen]();
    } catch (e) {
      err.textContent = errorText(e);
      b.disabled = false;
      return;
    }
    if (!done) { b.disabled = false; return; }
    await refresh(done[0], done[1]);
  }

  // Запис уже в базі: якщо не вдалося лише перечитати — так і кажемо
  async function refresh(text, screen) {
    try { await load(); } catch (e) { text += '. Список не оновився, відкрийте «Гараж» ще раз'; }
    S.screen = screen;
    draw(text);
    scrollTo(0, 0);
  }

  async function remove(b, ref) {
    const cut = ref.indexOf(':'), table = ref.slice(0, cut), id = ref.slice(cut + 1);
    const v = table === 'garage_vehicles' && vehicles.find(x => x.id === id);
    const ask = v
      ? `Видалити ${v.name} ${v.reg_number || ''} назавжди?\n\nРазом із машиною зникнуть її роботи (${works.filter(w => w.vehicle_id === id).length}) і пункти ТО (${rules.filter(r => r.vehicle_id === id).length}). Повернути буде неможливо.\n\nЩоб лише прибрати зі списків, дайте статус «Списана».`
      : 'Видалити назавжди? Повернути запис буде неможливо.';
    if (!confirm(ask)) return;
    b.disabled = true;
    try {
      const gone = await supaDelete(table, `id=eq.${encodeURIComponent(id)}`);
      if (!gone?.length) throw new Error('Не видалено: немає прав');
    } catch (e) {
      b.disabled = false;
      alert('Помилка: ' + errorText(e));
      return;
    }
    await refresh('Видалено', v ? 'list' : S.screen === 'log' ? 'log' : 'machine');
  }

  return async function (u) {
    user = u;
    S = { screen: 'list', kind: 'Автомобіль', by: 'due', q: '', open: { 'mv:used': true }, day: null, from: 'list', tab: 'to', wtype: 'ТО', items: [], cut: false, id: null, ruleId: null, workId: null };
    renderMessage('Завантаження…');
    try {
      await load();
    } catch (e) {
      app.innerHTML = `<div class="msg">Не вдалося відкрити «Гараж»: ${escHtml(e.message)}<div style="margin-top:20px"><button class="btn-confirm" id="gar-back" style="flex:none;padding:12px 24px">Назад</button></div></div>`;
      document.getElementById('gar-back').onclick = () => backToRoleMenu(user);
      return;
    }
    if (!rules.length) S.by = 'type'; // поки немає інтервалів — зручніше за видом
    draw();
    scrollTo(0, 0);
  };
})();
