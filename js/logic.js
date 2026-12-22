export function evaluar(receta, tengo, ingredientes) {
  const faltan = receta.req.filter(id => !tengo.has(id));
  const costo = faltan.reduce((s, id) => s + ingredientes[id].precio, 0);
  const extras = receta.opc.filter(id => tengo.has(id)).length;
  return { receta, faltan, costo, extras };
}

// listas: ya se puede. comprando: cabe en el presupuesto. casi: sin ir a la tienda, falta una sola cosa.
export function sugerir(recetas, { tengo, ganas, comprar, presupuesto }, ingredientes) {
  const evaluadas = recetas
    .filter(r => r.ganas <= ganas)
    .map(r => evaluar(r, tengo, ingredientes))
    .sort((a, b) => a.costo - b.costo || b.extras - a.extras || b.receta.ganas - a.receta.ganas);
  const listas = evaluadas.filter(e => e.faltan.length === 0);
  const pendientes = evaluadas.filter(e => e.faltan.length > 0);
  return {
    listas,
    comprando: comprar ? pendientes.filter(e => e.costo <= presupuesto) : [],
    casi: comprar ? [] : pendientes.filter(e => e.faltan.length === 1),
  };
}

const normal = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Busca por nombre de receta o de ingrediente, sin importar acentos ni mayúsculas.
export function buscar(recetas, q, ingredientes) {
  const n = normal(q);
  if (!n) return [];
  return recetas.filter(r => normal(r.nombre).includes(n)
    || [...r.req, ...r.opc].some(id => normal(ingredientes[id].nombre).includes(n)));
}
