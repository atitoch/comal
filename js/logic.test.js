import assert from 'node:assert/strict';
import { sugerir } from './logic.js';
import { RECETAS, INGREDIENTES, GRUPOS, GRUPOS_MAS, CATEGORIAS } from './data.js';

// Los datos no tienen ingredientes sin precio ni recetas rotas
for (const r of RECETAS) {
  for (const id of [...r.req, ...r.opc]) assert.ok(INGREDIENTES[id], `${r.id}: ingrediente desconocido ${id}`);
  assert.ok([1, 2, 3].includes(r.ganas) && r.pasos.length > 0, r.id);
  assert.ok(CATEGORIAS.some(c => c.id === r.cat), `${r.id}: tipo desconocido ${r.cat}`);
  if (r.fuente) { // de internet: trae su propia lista de ingredientes y su origen
    assert.ok(r.fuente.startsWith('https://') && r.origen, r.id);
    assert.ok(r.ing.length > 0 && Array.isArray(r.otros), r.id);
    continue;
  }
  for (const id of r.req) assert.ok(r.cant[id], `${r.id}: falta la cantidad de ${id}`);
  for (const id of Object.keys(r.cant)) assert.ok(r.req.includes(id) || r.opc.includes(id), `${r.id}: cantidad de ${id} que no está en la receta`);
}
assert.equal(new Set(RECETAS.map(r => r.id)).size, RECETAS.length, 'ids repetidos');
assert.equal([...GRUPOS, ...GRUPOS_MAS].flatMap(g => g.items).length, Object.keys(INGREDIENTES).length, 'ingrediente repetido');

const base = { ganas: 1, comprar: false, presupuesto: 0 };
const tengo = new Set(['huevo', 'jitomate', 'cebolla', 'serrano']);

let r = sugerir(RECETAS, { ...base, tengo }, INGREDIENTES);
assert.ok(r.listas.some(e => e.receta.id === 'huevos-mexicana'));
assert.ok(r.casi.some(e => e.receta.id === 'huevos-chorizo' && e.faltan[0] === 'chorizo'));
assert.equal(r.comprando.length, 0);
assert.ok(!r.listas.some(e => e.receta.ganas > 1), 'respeta las ganas');

r = sugerir(RECETAS, { ...base, tengo, comprar: true, presupuesto: 40 }, INGREDIENTES);
assert.ok(r.comprando.every(e => e.costo <= 40 && e.costo > 0));
assert.ok(r.comprando.some(e => e.receta.id === 'huevos-chorizo'), 'chorizo cuesta menos de 40');
assert.equal(r.casi.length, 0);

r = sugerir(RECETAS, { ...base, tengo: new Set(), ganas: 3, comprar: true, presupuesto: 0 }, INGREDIENTES);
assert.equal(r.listas.length + r.comprando.length, 0, 'sin nada y sin dinero no hay sugerencias');

console.log(`ok — ${RECETAS.length} recetas, ${Object.keys(INGREDIENTES).length} ingredientes`);

import { buscar } from './logic.js';
const ids = q => buscar(RECETAS, q, INGREDIENTES).map(r => r.id);
assert.ok(ids('POZOLE').includes('pozole'), 'ignora mayúsculas');
assert.ok(ids('albondigas').includes('albondigas'), 'ignora acentos');
assert.ok(ids('verdolaga').includes('puerco-verdolagas'), 'busca por ingrediente');
assert.equal(ids('   ').length, 0, 'vacío no regresa nada');
console.log('ok — búsqueda');

import { evaluar, recetario, paginar } from './logic.js';
// Lo que no tiene precio cuenta como faltante: nunca sale en "ya puedes hacer"
const todo = new Set(Object.keys(INGREDIENTES));
const conOtros = RECETAS.find(x => x.otros?.length);
assert.equal(evaluar(conOtros, todo, INGREDIENTES).costo, 0);
r = sugerir(RECETAS, { tengo: todo, ganas: 3, comprar: false, presupuesto: 0 }, INGREDIENTES);
assert.ok(!r.listas.some(e => e.receta.otros?.length), 'con otros no está lista');
assert.ok(!r.listas.some(e => ['postre', 'bebida'].includes(e.receta.cat)), 'postres y bebidas no son comida');
assert.ok(ids('hoja santa').includes('pollo-acuyo'), 'busca en la lista de la fuente');

assert.ok(recetario(RECETAS, { alcohol: 'con' }).every(x => x.alcohol) && recetario(RECETAS, { alcohol: 'con' }).length > 0);
assert.ok(recetario(RECETAS, { fuente: 'casa' }).every(x => !x.fuente) && recetario(RECETAS, { fuente: 'web' }).every(x => x.fuente));
assert.equal(recetario(RECETAS).length, RECETAS.length);

const p = paginar([1, 2, 3, 4, 5], 9, 2);
assert.deepEqual([p.items, p.pagina, p.total], [[5], 3, 3], 'página fuera de rango se ajusta');
assert.deepEqual(paginar([], 1, 2), { items: [], pagina: 1, total: 1 });
console.log('ok — recetario y páginas');
