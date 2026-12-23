import { GRUPOS, INGREDIENTES, RECETAS, GANAS, LO_DE_SIEMPRE } from './data.js?v=3';
import { sugerir, evaluar, buscar } from './logic.js?v=3';

const KEY = 'comal:v1';
const guardado = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const state = {
  ganas: guardado.ganas ?? 2,
  comprar: guardado.comprar ?? true,
  presupuesto: guardado.presupuesto ?? 150,
  tengo: new Set((guardado.tengo ?? LO_DE_SIEMPRE).filter(id => INGREDIENTES[id])),
  abierta: null,
  q: '',
};
const guardar = () => localStorage.setItem(KEY, JSON.stringify({ ...state, tengo: [...state.tengo], abierta: undefined, q: undefined }));

const $ = id => document.getElementById(id);
const peso = n => `$${n.toLocaleString('es-MX')}`;
const nombre = id => INGREDIENTES[id].nombre;
const ganasNombre = v => GANAS.find(g => g.valor === v).nombre;

$('fecha').textContent = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

// --- Filtros (se pintan una vez) ---
$('ganas').innerHTML = GANAS.map(g => `
  <label class="option">
    <input type="radio" name="ganas" value="${g.valor}" ${g.valor === state.ganas ? 'checked' : ''}>
    <span class="mn-row"><span class="option-name">${g.nombre}</span><span class="option-detail">${g.detalle}</span></span>
  </label>`).join('');

document.querySelector(`input[name="modo"][value="${state.comprar ? 'comprar' : 'solo'}"]`).checked = true;
$('presupuesto').value = state.presupuesto;

$('despensa').innerHTML = GRUPOS.map(g => `
  <div class="group" role="group" aria-labelledby="g-${g.id}">
    <p class="group-name" id="g-${g.id}">${g.nombre}</p>
    <div class="chips">${g.items.map(([id, n]) => `<button type="button" class="chip" data-id="${id}" aria-pressed="false">${n}</button>`).join('')}</div>
  </div>`).join('');

function pintarFiltros() {
  document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', state.tengo.has(c.dataset.id)));
  $('conteo').textContent = state.tengo.size ? `${state.tengo.size} seleccionados` : '';
  const r = $('presupuesto');
  r.disabled = !state.comprar;
  $('budget').setAttribute('aria-disabled', !state.comprar);
  $('presupuesto-out').textContent = peso(state.presupuesto);
  r.style.setProperty('--fill', `${(state.presupuesto / r.max) * 100}%`);
}

$('filtros').addEventListener('change', e => {
  if (e.target.name === 'ganas') state.ganas = Number(e.target.value);
  if (e.target.name === 'modo') state.comprar = e.target.value === 'comprar';
  actualizar();
});
$('presupuesto').addEventListener('input', e => { state.presupuesto = Number(e.target.value); actualizar(); });
$('despensa').addEventListener('click', e => {
  const id = e.target.closest('.chip')?.dataset.id;
  if (!id) return;
  state.tengo.has(id) ? state.tengo.delete(id) : state.tengo.add(id);
  actualizar();
});
$('siempre').addEventListener('click', () => { LO_DE_SIEMPRE.forEach(id => state.tengo.add(id)); actualizar(); });
$('limpiar').addEventListener('click', () => { state.tengo.clear(); actualizar(); });

// --- Resultados ---
const cant = (r, id) => r.cant[id] ? `<span class="qty">${r.cant[id]}</span>` : '';
function fila(e, i, tipo) {
  const r = e.receta;
  const abierta = state.abierta === r.id;
  const meta = [`${r.min >= 90 ? `${Math.round(r.min / 60 * 2) / 2} h` : `${r.min} min`}`, ganasNombre(r.ganas)];
  if (e.extras) meta.push(`+${e.extras} de lo que tienes`);
  const pill = tipo === 'comprando' ? `<span class="mn-pill">+${peso(e.costo)}</span>`
    : tipo === 'casi' ? `<span class="mn-pill">Falta ${nombre(e.faltan[0]).toLowerCase()}</span>`
    : tipo === 'busqueda' ? `<span class="mn-pill">${e.costo ? `+${peso(e.costo)}` : 'Tienes todo'}</span>` : '';
  const ing = r.req.map(id => {
    const falta = e.faltan.includes(id);
    return `<li class="${falta ? 'missing' : 'have'}">${nombre(id)}${cant(r, id)}${falta ? `<span class="price">${INGREDIENTES[id].unidad} · ${peso(INGREDIENTES[id].precio)}</span>` : ''}</li>`;
  }).join('');
  const opc = r.opc.map(id => `<li class="${state.tengo.has(id) ? 'have' : 'missing'}">${nombre(id)}${cant(r, id)}</li>`).join('');
  return `
    <li class="recipe ${abierta ? 'open' : ''}" style="animation-delay:${Math.min(i, 8) * 30}ms">
      <button type="button" class="mn-row" data-id="${r.id}" aria-expanded="${abierta}" aria-controls="d-${r.id}">
        <span class="recipe-main"><span class="recipe-name">${r.nombre}</span><span class="recipe-meta">${meta.join(' · ')}</span></span>
        ${pill}<span class="chev" aria-hidden="true"></span>
      </button>
      <div class="detail" id="d-${r.id}" ${abierta ? '' : 'inert'}><div><div class="detail-body">
        <div>
          <h3 class="mn-label">Necesitas · para 4</h3><ul class="ing">${ing}</ul>
          ${opc ? `<h3 class="mn-label">Si hay, súmale</h3><ul class="ing">${opc}</ul>` : ''}
        </div>
        <div><h3 class="mn-label">Cómo</h3><ol class="steps">${r.pasos.map(p => `<li>${p}</li>`).join('')}</ol></div>
      </div></div></div>
    </li>`;
}

function lista(titulo, nota, items, tipo) {
  if (!items.length) return '';
  return `<section class="list"><div class="list-head"><h2>${titulo}</h2><p>${nota}</p></div>
    <ul class="rows">${items.map((e, i) => fila(e, i, tipo)).join('')}</ul></section>`;
}

let ultimaClave = '';
function pintarResultados() {
  if (state.q.trim()) return pintarBusqueda();
  $('resumen').hidden = false;
  const { listas, comprando, casi } = sugerir(RECETAS, state, INGREDIENTES);
  const stat = (label, n, extra = '') => `<div><p class="mn-label">${label}</p><p class="mn-stat ${n ? '' : 'is-zero'}">${n}${extra}</p></div>`;
  const minimo = comprando[0]?.costo;
  $('resumen').innerHTML = stat('Ya puedes hacer', listas.length)
    + (state.comprar
      ? stat('Comprando algo', comprando.length) + stat('Gasto mínimo', minimo ? peso(minimo) : '—')
      : stat('Te falta una cosa', casi.length));

  let html = lista('Con lo que hay', 'Tienes todo lo necesario', listas, 'listas')
    + lista('Pasando a la tienda', `Hasta ${peso(state.presupuesto)}`, comprando, 'comprando')
    + lista('Te falta poquito', 'Una sola cosa', casi, 'casi');
  if (!html) {
    html = `<div class="empty"><strong>Nada por ahora.</strong>${
      state.comprar ? 'Sube el presupuesto, marca más ingredientes o dale más ganas.'
        : 'Marca más ingredientes, sube las ganas o activa “Puedo ir a la tienda”.'}</div>`;
  }
  $('listas').innerHTML = html;

  // Solo anima cuando cambia qué recetas aparecen, no al abrir una
  const clave = [...listas, ...comprando, ...casi].map(e => e.receta.id).join();
  if (clave !== ultimaClave) document.querySelectorAll('#listas .rows').forEach(ul => ul.classList.add('animate'));
  ultimaClave = clave;
}

function pintarBusqueda() {
  const res = buscar(RECETAS, state.q, INGREDIENTES)
    .map(r => evaluar(r, state.tengo, INGREDIENTES))
    .sort((a, b) => a.costo - b.costo || a.receta.nombre.localeCompare(b.receta.nombre));
  $('resumen').hidden = true;
  $('listas').innerHTML = lista('Resultados', `${res.length} ${res.length === 1 ? 'receta' : 'recetas'} · sin filtros`, res, 'busqueda')
    || '<div class="empty"><strong>No encontré esa receta.</strong>Prueba con otro nombre o con un ingrediente, como “nopales” o “chipotle”.</div>';
  const clave = 'q:' + res.map(e => e.receta.id).join();
  if (clave !== ultimaClave) document.querySelectorAll('#listas .rows').forEach(ul => ul.classList.add('animate'));
  ultimaClave = clave;
}

const buscador = $('buscar');
function buscarTexto(q) {
  state.q = q;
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

$('listas').addEventListener('click', e => {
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

function actualizar() { pintarFiltros(); pintarResultados(); guardar(); }
actualizar();
