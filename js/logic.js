// Postres y bebidas viven en el recetario; no cuentan como "qué hago de comer".
const NO_COMIDA = new Set(['postre', 'bebida']);

// otros: ingredientes fuera del catálogo (sin precio); cuentan como faltantes.
export function evaluar(receta, tengo, ingredientes) {
  const faltan = receta.req.filter(id => !tengo.has(id));
  const costo = faltan.reduce((s, id) => s + ingredientes[id].precio, 0);
  const extras = receta.opc.filter(id => tengo.has(id)).length;
  return { receta, faltan, costo, extras, otros: receta.otros ?? [] };
}

// listas: ya se puede. comprando: cabe en el presupuesto. casi: sin ir a la tienda, falta una sola cosa.
export function sugerir(recetas, { tengo, ganas, comprar, presupuesto }, ingredientes) {
  const evaluadas = recetas
    .filter(r => r.ganas <= ganas && !NO_COMIDA.has(r.cat))
    .map(r => evaluar(r, tengo, ingredientes))
    .sort((a, b) => a.costo - b.costo || a.otros.length - b.otros.length || b.extras - a.extras || b.receta.ganas - a.receta.ganas);
  const listas = evaluadas.filter(e => e.faltan.length + e.otros.length === 0);
  const pendientes = evaluadas.filter(e => e.faltan.length + e.otros.length > 0);
  return {
    listas,
    comprando: comprar ? pendientes.filter(e => e.costo <= presupuesto) : [],
    casi: comprar ? [] : pendientes.filter(e => e.faltan.length + e.otros.length === 1),
  };
}

export const normal = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Busca por nombre de receta o de ingrediente, sin importar acentos ni mayúsculas.
export function buscar(recetas, q, ingredientes) {
  const n = normal(q);
  if (!n) return [];
  return recetas.filter(r => normal(r.nombre).includes(n)
    || [...r.req, ...r.opc].some(id => normal(ingredientes[id].nombre).includes(n))
    || [...(r.ing ?? []), ...(r.otros ?? [])].some(t => normal(t).includes(n)));
}

// Recetario: filtra por tipo, alcohol y origen; ordena por nombre.
export function recetario(recetas, { cat = 'todas', alcohol = 'todas', fuente = 'todas' } = {}) {
  return recetas
    .filter(r => (cat === 'todas' || r.cat === cat)
      && (alcohol === 'todas' || (alcohol === 'con') === !!r.alcohol)
      && (fuente === 'todas' || (fuente === 'excelsior') === !!r.fuente))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

// Corta una lista en páginas; la página se ajusta si quedó fuera de rango.
export function paginar(items, pagina, porPagina) {
  const total = Math.max(1, Math.ceil(items.length / porPagina));
  const p = Math.min(Math.max(1, pagina), total);
  return { items: items.slice((p - 1) * porPagina, p * porPagina), pagina: p, total };
}
