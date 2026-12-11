import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  avisoPlanesPropios,
  coberturasDisponibles,
  etiquetaCoberturaCasco,
  filtrarPorCobertura,
  planesPropios,
  tarifaGeneralCasco,
} from '../src/lib/tarifa-general-casco.ts';

const filas = [
  { cplan: 'N', ccober: '1' },
  { cplan: 'N ', ccober: '2' },
  { cplan: ' n', ccober: 'N' },
  { cplan: 'ALCIL', ccober: '1' },
  { cplan: 'ALCIL1', ccober: '28' },
  { cplan: 'ALCIL ', ccober: '2' },
];

describe('tarifa general de casco', () => {
  it('deja solo cplan N (con trim) y lista planes propios sin repetir', () => {
    const r = tarifaGeneralCasco(filas);
    assert.equal(r.filas.length, 3);
    assert.deepEqual(r.propios, ['ALCIL', 'ALCIL1']);
  });
  it('ramo sin filas N: muestra lo que haya y no avisa', () => {
    const solo = [{ cplan: 'ALCIL', ccober: '1' }];
    const r = tarifaGeneralCasco(solo);
    assert.equal(r.filas.length, 1);
    assert.deepEqual(r.propios, []);
  });
  it('cero planes propios: sin aviso', () => {
    const r = tarifaGeneralCasco([{ cplan: 'N' }, { cplan: 'N' }]);
    assert.equal(r.filas.length, 2);
    assert.equal(avisoPlanesPropios(r.propios), null);
  });
  it('filas sin columna cplan cuentan como generales; lista vacía', () => {
    assert.equal(tarifaGeneralCasco([{ a: 1 }]).filas.length, 1);
    assert.deepEqual(tarifaGeneralCasco([]), { filas: [], propios: [] });
  });
  it('aviso en singular y plural calculado de los datos', () => {
    assert.equal(avisoPlanesPropios(['ALCIL']), '1 plan tiene tasa propia y no sale en esta tabla: ALCIL.');
    assert.equal(avisoPlanesPropios(['ALCIL', 'ALCIL1']), '2 planes tienen tasa propia y no salen en esta tabla: ALCIL, ALCIL1.');
    assert.deepEqual(planesPropios(filas), ['ALCIL', 'ALCIL1']);
  });
  it('etiquetas de cobertura: N = Todas', () => {
    assert.equal(etiquetaCoberturaCasco('N'), 'Todas');
    assert.equal(etiquetaCoberturaCasco(' n '), 'Todas');
    assert.equal(etiquetaCoberturaCasco('1'), '1 · Amplia');
    assert.equal(etiquetaCoberturaCasco('2'), '2 · Pérdida total');
    assert.equal(etiquetaCoberturaCasco('28'), '28 · Pérdida parcial');
    assert.equal(etiquetaCoberturaCasco(null), '—');
  });
  it('filtro de cobertura incluye las filas N y las opciones excluyen N', () => {
    const g = tarifaGeneralCasco(filas).filas;
    assert.equal(filtrarPorCobertura(g, '1').length, 2);
    assert.equal(filtrarPorCobertura(g, '').length, 3);
    assert.deepEqual(coberturasDisponibles(g), ['1', '2']);
  });
});

describe('rangos de suma (ccober 0 = todas)', () => {
  const rangos = [{ cplan: 'N', ccober: '0', crango: 1 }, { cplan: 'N', ccober: 0, crango: 2 }];
  it('no quedan vacíos al venir con un filtro de cobertura de otra pestaña', () => {
    assert.equal(filtrarPorCobertura(rangos, '28').length, 2);
  });
  it('se leen como «Todas» y no ofrecen el 0 en el selector', () => {
    assert.equal(etiquetaCoberturaCasco('0'), 'Todas');
    assert.deepEqual(coberturasDisponibles(rangos), []);
  });
});
