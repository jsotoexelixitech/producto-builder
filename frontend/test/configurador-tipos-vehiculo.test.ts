// Tipos de vehículo del plan (PLANTIPOVEH / maplanes.ctipo). Correr: npm test -w frontend.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  avisosExtra,
  cambiosSeleccion,
  errorSeleccion,
  estadoTiposVehiculo,
  modoDelPlan,
  nombreTipo,
  normalizarTiposVehiculo,
  opcionesDeTipos,
} from '../src/lib/configurador-tipos-vehiculo.ts';

const catalogo = [
  { ctipo: 0, xtipo: 'TODOS' },
  { ctipo: 1, xtipo: 'PARTICULAR' },
  { ctipo: 2, xtipo: 'RUSTICO' },
  { ctipo: 9, xtipo: 'PICK-UP' },
];

describe('tipos de vehículo del plan', () => {
  it('normaliza la respuesta de nest-api', () => {
    const d = normalizarTiposVehiculo({ existe: true, activo: true, tipos: [9, 1, 1], ctipoPlan: '99', catalogo, otrosRamos: [28], avisos: ['x', ''] });
    assert.deepEqual(d.tipos, [1, 9]);
    assert.equal(d.ctipoPlan, 99);
    assert.equal(d.catalogo.length, 4);
    assert.deepEqual(d.avisos, ['x']);
    assert.equal(d.planDeCosas, true);
    assert.equal(normalizarTiposVehiculo(null).ctipoPlan, null);
  });

  it('modo según el tipo del plan', () => {
    assert.equal(modoDelPlan(99), 'lista');
    assert.equal(modoDelPlan(null), 'lista');
    assert.equal(modoDelPlan(0), 'todos');
    assert.equal(modoDelPlan(2), 'uno');
  });

  it('opciones: catálogo sin el 0 y guardados fuera de catálogo marcados', () => {
    const o = opcionesDeTipos({ catalogo, tipos: [1, 5] });
    assert.deepEqual(o.map((x) => x.ctipo), [1, 2, 5, 9]);
    assert.equal(o.find((x) => x.ctipo === 5)?.fueraDeCatalogo, true);
  });

  it('valida la selección', () => {
    assert.match(errorSeleccion([], { catalogo }) ?? '', /al menos un tipo/);
    assert.match(errorSeleccion([1, 5], { catalogo }) ?? '', /no están en el catálogo del ramo: 5/);
    assert.equal(errorSeleccion([1, 2], { catalogo }), null);
  });

  it('cambios respecto de lo guardado', () => {
    assert.deepEqual(cambiosSeleccion([1, 2], [2, 9]), { agregados: [9], quitados: [1] });
  });

  it('estado en palabras', () => {
    const base = normalizarTiposVehiculo({ existe: true, activo: true, tipos: [1, 2], ctipoPlan: 99, catalogo });
    assert.equal(estadoTiposVehiculo(base).nivel, 'ok');
    assert.match(estadoTiposVehiculo(base).texto, /PARTICULAR \(1\), RUSTICO \(2\)/);
    assert.equal(estadoTiposVehiculo({ ...base, existe: false, tipos: [] }).nivel, 'error');
    assert.equal(estadoTiposVehiculo({ ...base, activo: false }).nivel, 'aviso');
    assert.match(estadoTiposVehiculo({ ...base, ctipoPlan: 0 }).texto, /salvo motocicleta/);
    assert.match(estadoTiposVehiculo({ ...base, ctipoPlan: 2 }).texto, /solo a RUSTICO \(2\)/);
    assert.equal(estadoTiposVehiculo({ ...base, errorJson: 'x' }).nivel, 'error');
  });

  it('nombre del tipo y avisos que no repiten el estado', () => {
    assert.equal(nombreTipo(9, catalogo), 'PICK-UP (9)');
    assert.equal(nombreTipo(7, catalogo), 'Tipo 7');
    assert.deepEqual(
      avisosExtra(['El plan tiene tipo 99 («varios tipos») y no tiene lista: …', 'La lista está desactivada, pero …', 'El código de plan también existe en el/los ramo(s) 28: …']),
      ['El código de plan también existe en el/los ramo(s) 28: …'],
    );
  });
});
