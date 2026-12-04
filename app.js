const $ = id => document.getElementById(id);
const money = n => '$' + Math.round(n).toLocaleString('es-CO');
const norm = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = s => String(s).replace(/^["\s]+|["\s]+$/g, '');
const linkButton = (url, label) => `<a class="linkbtn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
const townSearchUrl = p => 'https://www.google.com/search?q=' + encodeURIComponent(`${p.municipio}, ${p.departamento}, Colombia`);
const mapsSearchUrl = p => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${p.institucion}, ${p.municipio}, ${p.departamento}, Colombia`);
const monthName = iso => new Date(iso + 'T00:00:00').toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
// Institution names come as "ENTIDAD - SEDE"; show the entity once when both halves match.
const instName = s => {
  const [a, ...rest] = s.split(' - ');
  return rest.length && norm(a) === norm(rest.join(' - ')) ? a : s;
};

// Benefits recognised in the free-text incentive field (matched without accents).
const BENEFITS = [
  ['Día de cumpleaños', /cumplean/],
  ['Día de la familia', /famil/],
  ['Bonos / incentivo navideño', /\bbonos?\b|navideno/],
  ['Días libres en navidad, año nuevo o diciembre', /dias? de navidad|ano nuevo|fin de ano|mes de diciembre/],
  ['Plan o actividades de bienestar', /bienestar/],
  ['Capacitación', /capacitacion/],
  ['Almuerzo en turnos de 12 horas', /almuerzo/],
  ['Detalle o día de la profesión / del médico', /detalle profesion|dia del medico/],
  ['Día del servidor público', /servidor publico/],
  ['Matrimonio o reuniones escolares', /matrimonio|escolares/],
  ['Descansos o compensatorios', /descansan|compensatorio/],
  ['Pago por disponibilidades', /disponibilidad/],
  ['Incentivo de bicicleta', /bicicleta/],
  ['Rendimiento', /rendimiento/],
];

function benefitsOf(p) {
  if (p.conIncentivo !== 'Con incentivo') return [];
  const text = norm(p.incentivo);
  const found = BENEFITS.filter(([, re]) => re.test(text)).map(([name]) => name);
  return found.length ? found : ['Otros'];
}

const plazas = DATA.departamentos.flatMap(d => d.grupos.flatMap(g => g.plazas.map(p => {
  const r = {
    ...p,
    incentivo: clean(p.incentivo),
    conIncentivo: g.grupo === 'con_incentivo' ? 'Con incentivo' : 'Sin incentivo',
    institucion: instName(p.nombre_institucion),
    mes: p.fecha_inicio.slice(0, 7),
    banda: Math.floor(p.remuneracion / 500000) * 500000,
  };
  r.text = norm([r.codigo_plaza, r.codigo_habilitacion, r.departamento, r.municipio, r.nombre_institucion, r.incentivo, r.con_desplazamiento_a, r.tipo_vinculacion].join(' '));
  r.beneficios = benefitsOf(r);
  return r;
})));

const FACETS = [
  { key: 'departamento', label: 'Departamento' },
  { key: 'conIncentivo', label: 'Incentivo' },
  { key: 'municipio', label: 'Municipio', search: true },
  { key: 'caracter_institucion', label: 'Carácter' },
  { key: 'tipo_vinculacion', label: 'Vinculación' },
  { key: 'mes', label: 'Mes de inicio', fmt: v => monthName(v + '-01') },
];

const GROUPS = {
  '': { label: '— ninguno —' },
  departamento: { label: 'Departamento' },
  municipio: { label: 'Municipio' },
  institucion: { label: 'Institución' },
  conIncentivo: { label: 'Incentivo (sí/no)' },
  caracter_institucion: { label: 'Carácter' },
  tipo_vinculacion: { label: 'Vinculación' },
  mes: { label: 'Mes de inicio', fmt: v => monthName(v + '-01'), order: 'key' },
  banda: { label: 'Rango salarial', fmt: v => `${money(+v)} – ${money(+v + 499999)}`, order: 'keyDesc' },
};

const SORTS = {
  'conIncentivo:1': 'Con incentivo primero',
  'remuneracion:-1': 'Mayor remuneración',
  'remuneracion:1': 'Menor remuneración',
  'fecha_inicio:1': 'Inicio más próximo',
  'fecha_inicio:-1': 'Inicio más lejano',
  'municipio:1': 'Municipio A–Z',
  'municipio:-1': 'Municipio Z–A',
  'institucion:1': 'Institución A–Z',
  'institucion:-1': 'Institución Z–A',
};

function loadFavs() {
  try { return new Set(JSON.parse(localStorage.getItem('sso-favs') || '[]')); } catch { return new Set(); }
}
const favs = loadFavs();
const selected = Object.fromEntries(FACETS.map(f => [f.key, new Set()]));
const openRows = new Set();
const groupState = new Map(); // group path -> open?
let defaultOpen = null;       // set by expand / collapse all
let shown = [];
let tab = 'mapa';
let focusId = null; // set while the map shows a single plaza

function matches(p, skip) {
  const words = norm($('q').value).split(/\s+/).filter(Boolean);
  if (!words.every(w => p.text.includes(w))) return false;
  if ($('onlyFav').checked && !favs.has(p.codigo_plaza)) return false;
  const lo = $('salMin').value, hi = $('salMax').value;
  if (lo && p.remuneracion < +lo) return false;
  if (hi && p.remuneracion > +hi) return false;
  if ($('dateMin').value && p.fecha_inicio < $('dateMin').value) return false;
  if ($('dateMax').value && p.fecha_inicio > $('dateMax').value) return false;
  return FACETS.every(f => f.key === skip || !selected[f.key].size || selected[f.key].has(p[f.key]));
}

function buildFacets() {
  $('facets').innerHTML = FACETS.map(f => {
    const values = [...new Set(plazas.map(p => p[f.key]))].sort((a, b) => a.localeCompare(b, 'es'));
    return `<details class="facet" data-key="${f.key}">
      <summary>${f.label} <span class="tag" hidden></span></summary>
      ${f.search ? `<input class="find" type="search" placeholder="Filtrar lista…" aria-label="Filtrar ${f.label}">` : ''}
      <div class="opts">${values.map(v => `<label class="check"><input type="checkbox" value="${esc(v)}">
        <span>${esc(f.fmt ? f.fmt(v) : v)}</span><span class="muted n"></span></label>`).join('')}</div>
    </details>`;
  }).join('');
}

// Each option's count applies every filter except its own facet.
function updateCounts() {
  for (const f of FACETS) {
    const counts = {};
    for (const p of plazas) if (matches(p, f.key)) counts[p[f.key]] = (counts[p[f.key]] || 0) + 1;
    const box = document.querySelector(`.facet[data-key="${f.key}"]`);
    for (const label of box.querySelectorAll('.check')) {
      const n = counts[label.querySelector('input').value] || 0;
      label.querySelector('.n').textContent = n;
      label.classList.toggle('zero', !n);
    }
    const tag = box.querySelector('.tag');
    tag.hidden = !selected[f.key].size;
    tag.textContent = selected[f.key].size;
  }
}

const median = a => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function renderStats() {
  const pay = shown.map(p => p.remuneracion);
  const items = [
    ['Plazas', `${shown.length} de ${plazas.length}`],
    ['Municipios', new Set(shown.map(p => p.departamento + p.municipio)).size],
    ['Mediana', pay.length ? money(median(pay)) : '—'],
    ['Mínima', pay.length ? money(Math.min(...pay)) : '—'],
    ['Máxima', pay.length ? money(Math.max(...pay)) : '—'],
  ];
  $('stats').innerHTML = items.map(([k, v]) => `<div class="stat"><span class="muted">${k}</span><b>${v}</b></div>`).join('');
}

function sorted(list) {
  const [key, dir] = $('sort').value.split(':');
  return [...list].sort((a, b) => dir * (typeof a[key] === 'number' ? a[key] - b[key] : a[key].localeCompare(b[key], 'es'))
    || b.remuneracion - a.remuneracion); // ties: best paid first
}

function table(list) {
  const [key, dir] = $('sort').value.split(':');
  const th = (k, label) => `<th data-sort="${k}">${label}${k === key ? (dir > 0 ? ' ↑' : ' ↓') : ''}</th>`;
  return `<div class="tablewrap"><table>
    <thead><tr><th aria-label="Favorita"></th>${th('municipio', 'Municipio')}${th('institucion', 'Institución')}${th('remuneracion', 'Remuneración')}${th('fecha_inicio', 'Inicio')}<th>Incentivo</th><th>Detalle del incentivo</th><th aria-label="Mapa"></th></tr></thead>
    <tbody>${sorted(list).map(rowHtml).join('')}</tbody></table></div>`;
}

function rowHtml(p) {
  const id = p.codigo_plaza, fav = favs.has(id);
  const row = `<tr class="row" data-id="${esc(id)}" tabindex="0" aria-expanded="${openRows.has(id)}">
    <td><button class="star" aria-pressed="${fav}" aria-label="Favorita">${fav ? '★' : '☆'}</button></td>
    <td>${esc(p.municipio)}<div class="muted">${esc(p.departamento)}</div></td>
    <td>${esc(p.institucion)}</td>
    <td class="num">${money(p.remuneracion)}</td>
    <td class="nowrap">${p.fecha_inicio}</td>
    <td>${p.conIncentivo === 'Con incentivo' ? '<span class="tag">Sí</span>' : '<span class="muted">No</span>'}</td>
    <td class="inc${p.conIncentivo === 'Con incentivo' ? '' : ' muted'}">${esc(p.incentivo)}</td>
    <td class="go"><div class="actions"><button class="gomap">📍 Ver en mapa</button>${linkButton(townSearchUrl(p), '🔎 Ver municipio')}</div></td></tr>`;
  if (!openRows.has(id)) return row;
  const fields = [
    ['Código de plaza', id], ['Código de habilitación', p.codigo_habilitacion], ['Sede', p.numero_sede],
    ['Institución', p.nombre_institucion], ['Carácter', p.caracter_institucion], ['Vinculación', p.tipo_vinculacion],
    ['Incentivo', p.incentivo], ['Desplazamiento a', p.con_desplazamiento_a],
    ['Profesión', p.profesion], ['Prioridad indígena', p.prioridad_indigena ? 'Sí' : 'No'],
  ];
  return row + `<tr class="detail"><td colspan="8"><dl>${fields.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
</td></tr>`;
}

function groupBox(id, title, items, open, body) {
  const pay = items.map(p => p.remuneracion);
  return `<details class="grp" data-id="${esc(id)}" ${open ? 'open' : ''}>
    <summary><strong>${esc(title)}</strong>
      <span class="tag">${items.length} ${items.length === 1 ? 'plaza' : 'plazas'}</span>
      <span class="muted">mediana ${money(median(pay))} · ${money(Math.min(...pay))} a ${money(Math.max(...pay))}</span></summary>
    <div class="body">${open ? body() : ''}</div></details>`;
}

function groups(list, keys, path) {
  if (!keys.length) return table(list);
  const [key, ...rest] = keys, g = GROUPS[key];
  const map = new Map();
  for (const p of list) {
    if (!map.has(p[key])) map.set(p[key], []);
    map.get(p[key]).push(p);
  }
  // With incentives first, groups holding more of them also come first.
  const withIncentive = items => $('sort').value.startsWith('conIncentivo') ? items.filter(p => p.beneficios.length).length : 0;
  const entries = [...map].sort(([a, x], [b, y]) =>
    g.order === 'key' ? String(a).localeCompare(String(b)) :
    g.order === 'keyDesc' ? b - a :
    withIncentive(y) - withIncentive(x) || y.length - x.length || String(a).localeCompare(String(b), 'es'));
  return entries.map(([value, items]) => {
    const id = `${path}/${key}=${value}`;
    const open = groupState.get(id) ?? defaultOpen ?? (!path && entries.length <= 3);
    return groupBox(id, g.fmt ? g.fmt(value) : value, items, open, () => groups(items, rest, id));
  }).join('');
}

const groupKeys = () => [...new Set([$('group1').value, $('group2').value].filter(Boolean))];

// One parent per benefit; a plaza with several benefits appears under each.
function incentiveTree(list) {
  const map = new Map();
  for (const p of list) for (const b of p.beneficios) {
    if (!map.has(b)) map.set(b, []);
    map.get(b).push(p);
  }
  const total = list.filter(p => p.beneficios.length).length;
  if (!total) return '<p class="empty muted">Ninguna plaza con incentivo coincide con los filtros.</p>';
  const note = `<p class="muted">${map.size} incentivos en ${total} plazas (${list.length - total} sin incentivo no se muestran). Una plaza aparece en cada incentivo que ofrece.</p>`;
  return note + [...map].sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b, 'es'))
    .map(([name, items]) => {
      const id = `inc/${name}`;
      return groupBox(id, name, items, groupState.get(id) ?? defaultOpen ?? false, () => table(items));
    }).join('');
}

function renderResults() {
  if (tab === 'mapa') {
    mapView.show();
    return;
  }
  if (tab === 'incentivos') {
    $('results').innerHTML = incentiveTree(shown);
    return;
  }
  $('results').innerHTML = shown.length
    ? groups(shown, groupKeys(), '')
    : '<p class="empty muted">Ninguna plaza coincide con los filtros.</p>';
}

// The filters are usually out of sight, so the menu button shows how many are active.
function updateBadge() {
  const active = [
    $('q').value.trim(), $('onlyFav').checked, $('salMin').value || $('salMax').value,
    $('dateMin').value || $('dateMax').value, ...Object.values(selected).map(s => s.size),
  ].filter(Boolean).length;
  $('menuBadge').hidden = !active;
  $('menuBadge').textContent = `${active} ${active === 1 ? 'activo' : 'activos'} · ${shown.length} plazas`;
}

function render() {
  focusId = null;
  shown = plazas.filter(p => matches(p));
  updateBadge();
  updateCounts();
  renderStats();
  renderResults();
}

function init() {
  $('title').textContent = DATA.titulo;
  $('subtitle').textContent = `${DATA.fuente} · publicado ${DATA.fecha_publicacion}`;
  const options = o => Object.entries(o).map(([v, l]) => `<option value="${v}">${l.label ?? l}</option>`).join('');
  $('group1').innerHTML = $('group2').innerHTML = options(GROUPS);
  $('group1').value = 'departamento';
  $('sort').innerHTML = options(SORTS);

  const pay = plazas.map(p => p.remuneracion), dates = plazas.map(p => p.fecha_inicio).sort();
  $('salMin').placeholder = Math.min(...pay);
  $('salMax').placeholder = Math.max(...pay);
  for (const id of ['dateMin', 'dateMax']) { $(id).min = dates[0]; $(id).max = dates.at(-1); }

  buildFacets();

  $('filters').addEventListener('input', e => {
    const facet = e.target.closest('.facet');
    if (e.target.classList.contains('find')) {
      const term = norm(e.target.value);
      for (const l of facet.querySelectorAll('.check')) l.hidden = !norm(l.querySelector('input').value).includes(term);
      return;
    }
    if (facet) selected[facet.dataset.key][e.target.checked ? 'add' : 'delete'](e.target.value);
    render();
  });

  $('reset').onclick = () => {
    for (const el of $('filters').querySelectorAll('input')) {
      if (el.type === 'checkbox') el.checked = false; else el.value = '';
    }
    for (const l of $('filters').querySelectorAll('.check')) l.hidden = false;
    Object.values(selected).forEach(s => s.clear());
    render();
  };

  for (const id of ['group1', 'group2']) $(id).onchange = () => { groupState.clear(); defaultOpen = null; renderResults(); };
  $('sort').onchange = renderResults;
  $('expand').onclick = () => { groupState.clear(); defaultOpen = true; renderResults(); };
  $('collapse').onclick = () => { groupState.clear(); defaultOpen = false; renderResults(); };
  const narrow = matchMedia('(max-width: 760px)');
  const isOpen = () => document.body.classList.contains('side-open');
  // On phones the sidebar covers the page, so the page behind it is made inert.
  const lockPage = () => {
    for (const el of [document.querySelector('main'), $('menu')]) el.inert = isOpen() && narrow.matches;
  };
  const setSidebar = open => {
    document.body.classList.toggle('side-open', open);
    $('menu').setAttribute('aria-expanded', open);
    lockPage();
    (open ? $('close') : $('menu')).focus();
    window.dispatchEvent(new Event('resize')); // lets the map fit its new width
  };
  $('menu').onclick = () => setSidebar(!isOpen());
  $('close').onclick = $('apply').onclick = $('backdrop').onclick = () => setSidebar(false);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen()) setSidebar(false); });
  narrow.addEventListener('change', lockPage);
  const showTab = name => {
    tab = name;
    defaultOpen = null;
    for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === name);
    for (const el of document.querySelectorAll('.groupctl')) el.hidden = tab !== 'plazas';
    for (const el of document.querySelectorAll('.listctl')) el.hidden = tab === 'mapa';
    document.querySelector('.toolbar').hidden = tab === 'mapa'; // nothing in it applies to the map
    $('toolbarTitle').textContent = tab === 'plazas' ? 'Agrupar y ordenar' : 'Ordenar';
    $('results').hidden = tab === 'mapa';
    $('mapPanel').hidden = tab !== 'mapa';
  };
  for (const button of document.querySelectorAll('[data-tab]')) button.onclick = () => {
    focusId = null;
    showTab(button.dataset.tab);
    renderResults();
  };
  showTab(tab);
  $('showAll').onclick = () => { focusId = null; renderResults(); };

  // Group bodies are rendered only while open.
  $('results').addEventListener('click', e => {
    const summary = e.target.closest('.grp > summary');
    if (summary) {
      e.preventDefault();
      const box = summary.parentElement;
      groupState.set(box.dataset.id, !box.open);
      renderResults();
      document.querySelector(`.grp[data-id="${CSS.escape(box.dataset.id)}"] > summary`).focus();
      return;
    }
    const th = e.target.closest('th[data-sort]');
    if (th) {
      const k = th.dataset.sort, [cur, dir] = $('sort').value.split(':');
      const next = cur === k ? -dir : (k === 'remuneracion' ? -1 : 1);
      $('sort').value = `${k}:${next}`;
      renderResults();
      return;
    }
    const row = e.target.closest('tr.row');
    if (!row || e.target.closest('a')) return; // links open without toggling the row
    const id = row.dataset.id;
    if (e.target.closest('.gomap')) {
      focusId = id;
      showTab('mapa');
      renderResults();
      window.scrollTo(0, 0);
    } else if (e.target.closest('.star')) {
      favs.has(id) ? favs.delete(id) : favs.add(id);
      try { localStorage.setItem('sso-favs', JSON.stringify([...favs])); } catch {}
      $('onlyFav').checked ? render() : renderResults();
    } else {
      openRows.has(id) ? openRows.delete(id) : openRows.add(id);
      renderResults();
    }
  });
  $('results').addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('tr.row')) {
      // The same plaza can be listed more than once, so restore focus by position.
      const same = () => [...document.querySelectorAll(`tr.row[data-id="${CSS.escape(e.target.dataset.id)}"]`)];
      const i = same().indexOf(e.target);
      e.target.click();
      same()[i]?.focus();
    }
  });

  render();
}

init();
