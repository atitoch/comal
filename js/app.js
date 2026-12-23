import { GRUPOS, GRUPOS_MAS, INGREDIENTES, RECETAS, GANAS, LO_DE_SIEMPRE, CATEGORIAS } from './data.js?v=11';
import { sugerir, evaluar, buscar, recetario, paginar } from './logic.js?v=11';

const KEY = 'comal:v1';
const POR_PAGINA = 12;
const guardado = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const state = {
  ganas: guardado.ganas ?? 2,
  comprar: guardado.comprar ?? true,
  presupuesto: guardado.presupuesto ?? 150,
  tengo: new Set((guardado.tengo ?? LO_DE_SIEMPRE).filter(id => INGREDIENTES[id])),
  rcat: guardado.rcat ?? 'todas',
  ralcohol: guardado.ralcohol ?? 'todas',
  rfuente: ['todas', 'casa', 'web'].includes(guardado.rfuente) ? guardado.rfuente : 'todas',
  vista: 'que',
  abierta: null,
  q: '',
  pag: {},
};
const guardar = () => {
  const { ganas, comprar, presupuesto, rcat, ralcohol, rfuente } = state;
  localStorage.setItem(KEY, JSON.stringify({ ganas, comprar, presupuesto, rcat, ralcohol, rfuente, tengo: [...state.tengo] }));
};

const $ = id => document.getElementById(id);
const peso = n => `$${n.toLocaleString('es-MX')}`;
const nombre = id => INGREDIENTES[id].nombre;
const ganasNombre = v => GANAS.find(g => g.valor === v).nombre;
const catNombre = c => CATEGORIAS.find(x => x.id === c)?.nombre ?? '';
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

$('fecha').textContent = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

// --- Filtros de "Qué hago" (se pintan una vez) ---
$('ganas').innerHTML = GANAS.map(g => `
  <label class="option">
    <input type="radio" name="ganas" value="${g.valor}" ${g.valor === state.ganas ? 'checked' : ''}>
    <span class="mn-row"><span class="option-name">${g.nombre}</span><span class="option-detail">${g.detalle}</span></span>
  </label>`).join('');

document.querySelector(`input[name="modo"][value="${state.comprar ? 'comprar' : 'solo'}"]`).checked = true;
$('presupuesto').value = state.presupuesto;

const grupo = g => `
  <div class="group" role="group" aria-labelledby="g-${g.id}">
    <p class="group-name" id="g-${g.id}">${g.nombre}</p>
    <div class="chips">${g.items.map(([id, n]) => `<button type="button" class="chip" data-id="${id}" aria-pressed="false">${n}</button>`).join('')}</div>
  </div>`;
const mas = GRUPOS_MAS.flatMap(g => g.items.map(([id]) => id));
// Lo menos común va plegado; se abre solo si ya tienes algo marcado ahí
$('despensa').innerHTML = GRUPOS.map(grupo).join('') + `
  <details class="more" ${mas.some(id => state.tengo.has(id)) ? 'open' : ''}>
    <summary>Más ingredientes<span class="chip-n">${mas.length}</span></summary>
    ${GRUPOS_MAS.map(grupo).join('')}
  </details>`;

// --- Filtros del recetario ---
const conteo = c => RECETAS.filter(r => c === 'todas' || r.cat === c).length;
$('r-cat').innerHTML = [{ id: 'todas', nombre: 'Todas' }, ...CATEGORIAS].map(c => `
  <button type="button" class="chip" data-cat="${c.id}" aria-pressed="false">${c.nombre}<span class="chip-n">${conteo(c.id)}</span></button>`).join('');
const segmento = (name, opciones) => opciones.map(([v, t]) => `
  <label><input type="radio" name="${name}" value="${v}" ${state[name] === v ? 'checked' : ''}><span>${t}</span></label>`).join('');
$('r-alcohol').innerHTML = segmento('ralcohol', [['todas', 'Todas'], ['sin', 'Sin alcohol'], ['con', 'Con alcohol']]);
$('r-fuente').innerHTML = segmento('rfuente', [['todas', 'Todas'], ['casa', 'De la casa'], ['web', 'De internet']]);

function pintarFiltros() {
  document.querySelectorAll('#despensa .chip').forEach(c => c.setAttribute('aria-pressed', state.tengo.has(c.dataset.id)));
  document.querySelectorAll('#r-cat .chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.cat === state.rcat));
  $('conteo').textContent = state.tengo.size ? `${state.tengo.size} seleccionados` : '';
  const r = $('presupuesto');
  r.disabled = !state.comprar;
  $('budget').setAttribute('aria-disabled', !state.comprar);
  $('presupuesto-out').textContent = peso(state.presupuesto);
  r.style.setProperty('--fill', `${(state.presupuesto / r.max) * 100}%`);
}

// Cualquier cambio de filtro regresa a la primera página
const cambio = fn => e => { fn(e); state.pag = {}; actualizar(); };
$('filtros').addEventListener('change', cambio(e => {
  if (e.target.name === 'ganas') state.ganas = Number(e.target.value);
  if (e.target.name === 'modo') state.comprar = e.target.value === 'comprar';
}));
$('presupuesto').addEventListener('input', cambio(e => { state.presupuesto = Number(e.target.value); }));
$('despensa').addEventListener('click', e => {
  const id = e.target.closest('.chip')?.dataset.id;
  if (!id) return;
  cambio(() => { state.tengo.has(id) ? state.tengo.delete(id) : state.tengo.add(id); })();
});
$('siempre').addEventListener('click', cambio(() => LO_DE_SIEMPRE.forEach(id => state.tengo.add(id))));
$('limpiar').addEventListener('click', cambio(() => state.tengo.clear()));
$('r-cat').addEventListener('click', e => {
  const c = e.target.closest('.chip')?.dataset.cat;
  if (c) cambio(() => { state.rcat = c; })();
});
$('r-filtros').addEventListener('change', cambio(e => { state[e.target.name] = e.target.value; }));

// --- Filas ---
const cant = (r, id) => r.cant?.[id] ? `<span class="qty">${r.cant[id]}</span>` : '';
const duracion = min => min >= 90 ? `${Math.round(min / 60 * 2) / 2} h` : `${min} min`;

function pastilla(e, tipo) {
  const falta = e.faltan.length ? nombre(e.faltan[0]) : e.otros[0];
  if (tipo === 'casi') return `Falta ${falta.toLowerCase()}`;
  if (tipo === 'listas') return '';
  if (!e.costo && !e.otros.length) return 'Tienes todo';
  if (!e.costo) return e.otros.length === 1 ? `Falta ${e.otros[0].toLowerCase()}` : `Faltan ${e.otros.length} cosas`;
  return `+${peso(e.costo)}${e.otros.length ? ` y ${e.otros.length} más` : ''}`;
}

function fila(e, i, tipo) {
  const r = e.receta;
  const abierta = state.abierta === r.id;
  const meta = [duracion(r.min), ganasNombre(r.ganas)];
  if (tipo === 'recetario' || tipo === 'busqueda') meta.push(catNombre(r.cat));
  if (r.alcohol) meta.push('Lleva alcohol');
  if (e.extras && tipo !== 'recetario') meta.push(`+${e.extras} de lo que tienes`);
  const p = pastilla(e, tipo);

  const precio = id => `<span class="price">${INGREDIENTES[id].unidad} · ${peso(INGREDIENTES[id].precio)}</span>`;
  let izquierda;
  if (r.ing) {
    // Receta de Excélsior: lista original tal cual, y aparte lo que te falta
    const falta = [...e.faltan.map(id => `<li class="missing">${nombre(id)}${precio(id)}</li>`),
      ...e.otros.map(t => `<li class="missing">${t}<span class="price">sin precio</span></li>`)].join('');
    izquierda = `<h3 class="mn-label">Ingredientes</h3><ul class="ing ing--plain">${r.ing.map(t => t.endsWith(':') ? `<li class="ing-sub">${t.slice(0, -1)}</li>` : `<li>${t}</li>`).join('')}</ul>
      ${falta ? `<h3 class="mn-label">Te falta</h3><ul class="ing">${falta}</ul>` : ''}`;
  } else {
    const ing = r.req.map(id => {
      const f = e.faltan.includes(id);
      return `<li class="${f ? 'missing' : 'have'}">${nombre(id)}${cant(r, id)}${f ? precio(id) : ''}</li>`;
    }).join('');
    const opc = r.opc.map(id => `<li class="${state.tengo.has(id) ? 'have' : 'missing'}">${nombre(id)}${cant(r, id)}</li>`).join('');
    izquierda = `<h3 class="mn-label">Necesitas · para 4</h3><ul class="ing">${ing}</ul>
      ${opc ? `<h3 class="mn-label">Si hay, súmale</h3><ul class="ing">${opc}</ul>` : ''}`;
  }
  const fuente = r.fuente ? `<a class="source" href="${r.fuente}" target="_blank" rel="noopener">Receta completa en ${r.origen}<span aria-hidden="true"> ↗</span></a>` : '';
  return `
    <li class="recipe ${abierta ? 'open' : ''}" style="animation-delay:${Math.min(i, 8) * 30}ms">
      <button type="button" class="mn-row" data-id="${r.id}" aria-expanded="${abierta}" aria-controls="d-${r.id}">
        <span class="recipe-main"><span class="recipe-name">${r.nombre}</span><span class="recipe-meta">${meta.join(' · ')}</span></span>
        ${p ? `<span class="mn-pill">${p}</span>` : ''}<span class="chev" aria-hidden="true"></span>
      </button>
      <div class="detail" id="d-${r.id}" ${abierta ? '' : 'inert'}><div><div class="detail-body">
        <div>${izquierda}</div>
        <div><h3 class="mn-label">Cómo</h3><ol class="steps">${r.pasos.map(x => `<li>${x}</li>`).join('')}</ol>${fuente}</div>
      </div></div></div>
    </li>`;
}

function lista(clave, titulo, nota, items, tipo) {
  if (!items.length) return '';
  const { items: pagina, pagina: p, total } = paginar(items, state.pag[clave] ?? 1, POR_PAGINA);
  const pager = total > 1 ? `
    <nav class="pager" aria-label="Páginas de ${titulo.toLowerCase()}">
      <button type="button" class="pager-btn" data-lista="${clave}" data-ir="${p - 1}" ${p === 1 ? 'disabled' : ''}>Anterior</button>
      <span class="pager-pos">Página ${p} de ${total}</span>
      <button type="button" class="pager-btn" data-lista="${clave}" data-ir="${p + 1}" ${p === total ? 'disabled' : ''}>Siguiente</button>
    </nav>` : '';
  return `<section class="list" id="l-${clave}"><div class="list-head"><h2>${titulo}</h2><p>${nota}</p></div>
    <ul class="rows">${pagina.map((e, i) => fila(e, i, tipo)).join('')}</ul>${pager}</section>`;
}

// Solo anima cuando cambia qué recetas se ven, no al abrir una
let ultimaClave = '';
function animarSiCambio(clave) {
  if (clave !== ultimaClave) document.querySelectorAll('#listas .rows').forEach(ul => ul.classList.add('animate'));
  ultimaClave = clave;
}
const visibles = () => [...document.querySelectorAll('#listas .mn-row[data-id]')].map(b => b.dataset.id).join();

function pintarResultados() {
  if (state.q.trim()) return pintarBusqueda();
  if (state.vista === 'recetario') return pintarRecetario();
  $('resumen').hidden = false;
  const { listas, comprando, casi } = sugerir(RECETAS, state, INGREDIENTES);
  const stat = (label, n, extra = '') => `<div><p class="mn-label">${label}</p><p class="mn-stat ${n ? '' : 'is-zero'}">${n}${extra}</p></div>`;
  const minimo = comprando.find(e => !e.otros.length)?.costo; // solo recetas con todo el precio conocido
  $('resumen').innerHTML = stat('Ya puedes hacer', listas.length)
    + (state.comprar
      ? stat('Comprando algo', comprando.length) + stat('Gasto mínimo', minimo ? peso(minimo) : '—')
      : stat('Te falta una cosa', casi.length));

  let html = lista('listas', 'Con lo que hay', 'Tienes todo lo necesario', listas, 'listas')
    + lista('comprando', 'Pasando a la tienda', `Hasta ${peso(state.presupuesto)}`, comprando, 'comprando')
    + lista('casi', 'Te falta poquito', 'Una sola cosa', casi, 'casi');
  if (!html) {
    html = `<div class="empty"><strong>Nada por ahora.</strong>${
      state.comprar ? 'Sube el presupuesto, marca más ingredientes o dale más ganas.'
        : 'Marca más ingredientes, sube las ganas o activa “Puedo ir a la tienda”.'}</div>`;
  }
  $('listas').innerHTML = html;
  animarSiCambio('que:' + visibles());
  contarVer(listas.length + comprando.length + casi.length);
}

function pintarRecetario() {
  const res = recetario(RECETAS, { cat: state.rcat, alcohol: state.ralcohol, fuente: state.rfuente })
    .map(r => evaluar(r, state.tengo, INGREDIENTES));
  $('resumen').hidden = true;
  $('r-conteo').textContent = plural(res.length, 'receta', 'recetas');
  const titulo = state.rcat === 'todas' ? 'Todas las recetas' : catNombre(state.rcat);
  $('listas').innerHTML = lista('recetario', titulo, 'De la A a la Z', res, 'recetario')
    || '<div class="empty"><strong>No hay recetas con esos filtros.</strong>Cambia el tipo o el filtro de alcohol.</div>';
  animarSiCambio('rec:' + visibles());
  contarVer(res.length);
}

function pintarBusqueda() {
  const res = buscar(RECETAS, state.q, INGREDIENTES)
    .map(r => evaluar(r, state.tengo, INGREDIENTES))
    .sort((a, b) => a.costo + a.otros.length * 1000 - (b.costo + b.otros.length * 1000) || a.receta.nombre.localeCompare(b.receta.nombre, 'es'));
  $('resumen').hidden = true;
  $('listas').innerHTML = lista('busqueda', 'Resultados', `${plural(res.length, 'receta', 'recetas')} · sin filtros`, res, 'busqueda')
    || '<div class="empty"><strong>No encontré esa receta.</strong>Prueba con otro nombre o con un ingrediente, como “nopales” o “chipotle”.</div>';
  animarSiCambio('q:' + visibles());
  contarVer(res.length);
}

// --- Búsqueda ---
const buscador = $('buscar');
function buscarTexto(q) {
  state.q = q;
  delete state.pag.busqueda;
  if (buscador.value !== q) buscador.value = q;
  $('buscar-limpiar').hidden = !q;
  pintarResultados();
}
buscador.addEventListener('input', e => buscarTexto(e.target.value));
buscador.addEventListener('keydown', e => { if (e.key === 'Escape') buscarTexto(''); });
$('buscar-limpiar').addEventListener('click', () => { buscarTexto(''); buscador.focus(); });
// "/" enfoca la búsqueda, salvo que ya estés escribiendo en un campo
document.addEventListener('keydown', e => {
  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
    e.preventDefault(); buscador.focus();
  }
});

// --- Abrir receta y cambiar de página ---
$('listas').addEventListener('click', e => {
  const ir = e.target.closest('.pager-btn');
  if (ir) {
    state.pag[ir.dataset.lista] = Number(ir.dataset.ir);
    state.abierta = null;
    pintarResultados();
    const sec = $(`l-${ir.dataset.lista}`);
    if (sec && sec.getBoundingClientRect().top < 0) sec.scrollIntoView({ block: 'start' });
    return;
  }
  const btn = e.target.closest('.mn-row[data-id]');
  if (!btn) return;
  const li = btn.parentElement;
  const abrir = state.abierta !== btn.dataset.id;
  document.querySelectorAll('.recipe.open').forEach(o => {
    o.classList.remove('open');
    o.querySelector('.mn-row').setAttribute('aria-expanded', 'false');
    o.querySelector('.detail').inert = true;
  });
  state.abierta = abrir ? btn.dataset.id : null;
  if (abrir) {
    li.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    li.querySelector('.detail').inert = false;
  }
});

// --- Vistas: #recetario o la principal ---
const HERO = {
  que: ['Comida de diario', '¿Qué hago de <strong>comer</strong>?', 'Dime cuántas ganas tienes, cuánto quieres gastar y qué hay en la cocina.'],
  recetario: ['Tu biblioteca', 'El <strong>recetario</strong>', `${RECETAS.length} recetas: las de diario y las de Excélsior y Cocina Fácil que pasan el filtro. Para cuando quieras probar algo distinto.`],
};
function pintarVista() {
  state.vista = location.hash === '#recetario' ? 'recetario' : 'que';
  const rec = state.vista === 'recetario';
  [$('hero-eyebrow').textContent, $('hero-titulo').innerHTML, $('hero-lede').textContent] = HERO[state.vista];
  $('filtros').hidden = rec;
  $('r-filtros').hidden = !rec;
  document.querySelectorAll('.tabs a').forEach(a => a.dataset.vista === state.vista ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.title = rec ? 'Recetario — Comal' : 'Comal — ¿Qué hago de comer?';
  state.abierta = null;
  pintarResultados();
}
addEventListener('hashchange', pintarVista);

// --- Botón fijo "Ver recetas" (celular): aparece mientras los resultados están abajo, fuera de la pantalla ---
const ver = $('ver-recetas');
let resultadosAbajo = false;
function contarVer(n) {
  $('ver-n').textContent = n;
  ver.setAttribute('aria-label', `Ver ${plural(n, 'receta', 'recetas')}`);
}
new IntersectionObserver(([e]) => {
  resultadosAbajo = !e.isIntersecting && e.boundingClientRect.top > 0;
  ver.classList.toggle('is-on', resultadosAbajo);
  ver.inert = !resultadosAbajo;
}).observe($('listas'));
ver.addEventListener('click', () => {
  const reducir = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelector('.results').scrollIntoView({ behavior: reducir ? 'auto' : 'smooth', block: 'start' });
});

function actualizar() { pintarFiltros(); pintarResultados(); guardar(); }
pintarFiltros();
pintarVista();
