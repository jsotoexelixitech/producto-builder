// Tarifas de exceso de Auto/Casco (PRTARIFA_EXCESO) y tasa o prima opcional en las coberturas del plan.
// Correr: npm test -w frontend.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cuerpoTarifaExceso,
  FORM_TARIFA_EXCESO_VACIO,
  formDeTarifaExceso,
  normalizarTarifaExceso,
  validarTarifaExceso,
} from '../src/lib/sis2000-tarifas-exceso.ts';
import { validatePlanPayload } from '../src/lib/sis2000-nest-api.ts';
import { ETIQUETAS_PROPIEDAD } from '../src/lib/errores.ts';
import { SECCION_INFO, infoSeccion } from '../src/lib/configurador.ts';

describe('tarifas de exceso (PRTARIFA_EXCESO)', () => {
  const ok = { ctarifa_exceso: '', xclase: 'PARTICULAR', xgrupo: 'GRUPO 1', ptasa_exceso: '1,25', mgrua: '10' };

  it('normaliza la fila de nest-api (minúsculas, mayúsculas, nulos y activo)', () => {
    assert.deepEqual(normalizarTarifaExceso({ ctarifa_exceso: 3, xclase: ' CARGA ', xgrupo: null, ptasa_exceso: 2.5, mgrua: null, activo: true }), {
      ctarifa_exceso: 3, xclase: 'CARGA', xgrupo: '', ptasa_exceso: 2.5, mgrua: 0, activo: true,
    });
    assert.equal(normalizarTarifaExceso({ CTARIFA_EXCESO: 4, XCLASE: 'A', BACTIVO: 0 }).activo, false);
    assert.equal(normalizarTarifaExceso({ CTARIFA_EXCESO: 4, BACTIVO: 1 }).activo, true);
  });

  it('valida: clase obligatoria, largos de 250, tasa de 0 a 100 y grúa de 0 o más, con 2 decimales', () => {
    assert.deepEqual(validarTarifaExceso(ok, true), {});
    assert.deepEqual(validarTarifaExceso({ ...ok, ptasa_exceso: '0', mgrua: '', xgrupo: '' }, true), {});
    assert.deepEqual(validarTarifaExceso({ ...ok, ptasa_exceso: '100' }, false), {});
    assert.ok(validarTarifaExceso({ ...ok, xclase: '  ' }, true).xclase);
    assert.ok(validarTarifaExceso({ ...ok, xclase: 'x'.repeat(251) }, true).xclase);
    assert.ok(validarTarifaExceso({ ...ok, xgrupo: 'x'.repeat(251) }, true).xgrupo);
    assert.match(validarTarifaExceso({ ...ok, ptasa_exceso: '' }, true).ptasa_exceso ?? '', /Escribe la tasa/);
    assert.match(validarTarifaExceso({ ...ok, ptasa_exceso: '100.01' }, true).ptasa_exceso ?? '', /entre 0 y 100/);
    assert.match(validarTarifaExceso({ ...ok, ptasa_exceso: '-1' }, true).ptasa_exceso ?? '', /entre 0 y 100/);
    assert.match(validarTarifaExceso({ ...ok, ptasa_exceso: 'abc' }, true).ptasa_exceso ?? '', /entre 0 y 100/);
    assert.match(validarTarifaExceso({ ...ok, ptasa_exceso: '1.255' }, true).ptasa_exceso ?? '', /2 decimales/);
    assert.match(validarTarifaExceso({ ...ok, mgrua: '-5' }, true).mgrua ?? '', /0 o más/);
    assert.match(validarTarifaExceso({ ...ok, mgrua: '5.123' }, true).mgrua ?? '', /2 decimales/);
  });

  it('código: opcional en el alta, entero positivo y sin repetir; al editar no se valida', () => {
    assert.ok(validarTarifaExceso({ ...ok, ctarifa_exceso: '0' }, true).ctarifa_exceso);
    assert.ok(validarTarifaExceso({ ...ok, ctarifa_exceso: '1.5' }, true).ctarifa_exceso);
    assert.match(validarTarifaExceso({ ...ok, ctarifa_exceso: '7' }, true, [5, 7]).ctarifa_exceso ?? '', /Ya existe/);
    assert.deepEqual(validarTarifaExceso({ ...ok, ctarifa_exceso: '8' }, true, [5, 7]), {});
    assert.deepEqual(validarTarifaExceso({ ...ok, ctarifa_exceso: '7' }, false, [5, 7]), {});
  });

  it('cuerpo: el código solo va en el alta y si se digitó; coma decimal y grúa vacía = 0', () => {
    assert.deepEqual(cuerpoTarifaExceso(ok, true), { xclase: 'PARTICULAR', xgrupo: 'GRUPO 1', ptasa_exceso: 1.25, mgrua: 10 });
    assert.deepEqual(cuerpoTarifaExceso({ ...ok, ctarifa_exceso: ' 12 ', mgrua: '' }, true), {
      ctarifa_exceso: 12, xclase: 'PARTICULAR', xgrupo: 'GRUPO 1', ptasa_exceso: 1.25, mgrua: 0,
    });
    const f = formDeTarifaExceso({ ctarifa_exceso: 9, xclase: 'A', xgrupo: '', ptasa_exceso: 2, mgrua: 0, activo: true });
    assert.deepEqual(cuerpoTarifaExceso(f, false), { xclase: 'A', xgrupo: '', ptasa_exceso: 2, mgrua: 0 });
    assert.equal(FORM_TARIFA_EXCESO_VACIO.mgrua, '0');
  });

  it('sección y etiquetas de campos', () => {
    assert.equal(SECCION_INFO['tarifas-exceso'].tabla, 'PRTARIFA_EXCESO');
    assert.equal(infoSeccion('tarifas-exceso').titulo, 'Tarifas de exceso');
    assert.equal(ETIQUETAS_PROPIEDAD.ptasa_exceso, 'Tasa de exceso %');
    assert.equal(ETIQUETAS_PROPIEDAD.mgrua, 'Grúa');
  });
});

describe('validatePlanPayload: tasa o prima opcional en cosas', () => {
  const plan = (cob: Record<string, unknown>) => ({
    type: 'cosas', cramo: 28, cproducto: 'P1', cplan: 'PBT1', xplan: 'Plan', all_productor: true,
    frecuencias: [{ ifrecuencia: 'A' }], coberturas: [{ ccobertura: '1', ctarifa: '1', msumamin: 0, ...cob }],
  });

  it('acepta prima y tasa en 0 (o sin enviar): se graba 0', () => {
    assert.deepEqual(validatePlanPayload(plan({ msumamax: 50000, mprima: 0, pprima: 0 })), []);
    assert.deepEqual(validatePlanPayload(plan({ msumamax: 50000 })), []);
    assert.deepEqual(validatePlanPayload(plan({ msumamax: 50000, pprima: 0.5 })), []);
  });

  it('suma máxima opcional, tarifa obligatoria y suma_calculada; rechaza negativos', () => {
    assert.deepEqual(validatePlanPayload(plan({ msumamax: 0, mprima: 0, pprima: 0 })), []);
    assert.deepEqual(validatePlanPayload(plan({})), []);
    assert.match(validatePlanPayload(plan({ msumamax: -1 })).join(' '), /no puede ser negativa/);
    assert.match(validatePlanPayload(plan({ msumamax: 100, ctarifa: '' })).join(' '), /falta ctarifa/);
    assert.deepEqual(validatePlanPayload(plan({ msumamax: 0, suma_calculada: true })), []);
    assert.match(validatePlanPayload(plan({ msumamax: 100, pprima: -1 })).join(' '), /no pueden ser negativas/);
  });
});
