// Cobro por cobertura en auto: modos, payload, avisos y factores de casco. Correr: npm test -w frontend.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  avisoPrimaCero, cambiosFactores, cobroDe, cobroPorDefecto, cobroSinDato, esExcesoOpcional, factorAPorcentaje, faltaValorConPrima,
  listaSinPrima, mensajeFalloSinPrima, normalizarComoSeCobra, normalizarFactoresCasco, porcentajeAFactor, precioParaPayload,
  subModoDePrecio, textoOrigenCobertura,
} from '../src/lib/cobro-cobertura.ts';
import { cuerpoCoberturaPlan, formDeCoberturaPlan, validarCoberturaPlan, type CoberturaPlanFila } from '../src/lib/configurador-fase2.ts';
import { avisoSumaMaximaVacia } from '../src/lib/configurador-combo.ts';

const GET = {
  cramo: 18, cplan: 'AUTNEW', rama: 'auto', escrituraHabilitada: true,
  coberturas: [
    { ccober: '1', descripcion: 'Amplia', modo: 'tarifa_general', subModo: null, origenTarifa: 'tasa de casco', origenSuma: 'valor del vehículo', avisos: [] },
    { ccober: '8', descripcion: 'Exceso', modo: 'sin_prima', subModo: null, origenTarifa: 'sin cobro', origenSuma: 'msumamax', avisos: ['x'] },
    { ccober: '3', descripcion: 'Robo', modo: 'con_prima', subModo: 'tasa_antiguedad', origenTarifa: 'el plan', origenSuma: '', avisos: [] },
    { ccober: '5', descripcion: 'Otra', modo: 'con_prima', subModo: 'monto', origenTarifa: 'el plan', origenSuma: '', avisos: [] },
    { ccober: '9', descripcion: 'Rara', modo: 'otra_cosa', subModo: 'raro', origenTarifa: '', origenSuma: '', avisos: [] },
  ],
};

describe('como-se-cobra: lectura', () => {
  it('mapea los tres modos y el sub-modo solo en «con prima»', () => {
    const i = normalizarComoSeCobra(GET)!;
    assert.equal(i.escrituraHabilitada, true);
    assert.equal(cobroDe(i, '1')?.modo, 'general');
    assert.equal(cobroDe(i, '8')?.modo, 'sin_prima');
    assert.equal(cobroDe(i, '8')?.subModo, null);
    assert.equal(cobroDe(i, '3')?.subModo, 'tasa_antiguedad');
    assert.equal(cobroDe(i, '5')?.subModo, 'monto');
    assert.equal(cobroDe(i, '9')?.modo, 'con_prima'); // desconocido: como hoy
    assert.equal(cobroDe(i, '9')?.subModo, null);
  });
  it('acepta la respuesta envuelta en data y rechaza lo que no trae coberturas', () => {
    assert.equal(normalizarComoSeCobra({ data: GET })?.coberturas.length, 5);
    assert.equal(normalizarComoSeCobra({ ok: true }), null);
    assert.equal(normalizarComoSeCobra(null), null);
  });
  it('sin dato el modo sale de pprima/mprima: 0/0 es tarifa general', () => {
    assert.equal(cobroSinDato(0, 0), 'general');
    assert.equal(cobroSinDato(1.5, 0), 'con_prima');
    assert.equal(cobroSinDato(0, 20), 'con_prima');
    assert.equal(subModoDePrecio(1.5, 0), 'porcentaje');
    assert.equal(subModoDePrecio(0, 20), 'monto');
  });
  it('por defecto: casco 1/2/28, 7 y 8 = general; el resto con prima', () => {
    for (const c of ['1', '2', '28', '7', '8']) assert.equal(cobroPorDefecto(c, 18), 'general');
    for (const c of ['3', '4', '16']) assert.equal(cobroPorDefecto(c, 18), 'con_prima');
    for (const c of ['1', '2', '7', '8']) assert.equal(cobroPorDefecto(c, 26), 'con_prima');
  });
  it('origen en texto corto', () => {
    assert.equal(textoOrigenCobertura(cobroDe(normalizarComoSeCobra(GET), '1')), 'Suma: valor del vehículo · Tarifa: tasa de casco');
    assert.equal(textoOrigenCobertura(null), '');
  });
});

describe('payload del precio', () => {
  it('general, sin prima y tasa por antigüedad van con 0/0 explícito', () => {
    assert.deepEqual(precioParaPayload('general', 'porcentaje', 2, 0), { pprima: 0, mprima: 0 });
    assert.deepEqual(precioParaPayload('sin_prima', 'monto', 0, 50), { pprima: 0, mprima: 0 });
    assert.deepEqual(precioParaPayload('con_prima', 'tasa_antiguedad', 3, 4), { pprima: 0, mprima: 0 });
  });
  it('con prima manda solo la elegida', () => {
    assert.deepEqual(precioParaPayload('con_prima', 'porcentaje', 2.5, 99), { pprima: 2.5, mprima: 0 });
    assert.deepEqual(precioParaPayload('con_prima', 'monto', 99, 40), { pprima: 0, mprima: 40 });
  });
  it('con prima exige valor mayor que 0 (o tramos en tasa por antigüedad)', () => {
    assert.match(faltaValorConPrima('con_prima', 'monto', 0, true) ?? '', /monto mayor que 0/);
    assert.match(faltaValorConPrima('con_prima', 'porcentaje', 0, true) ?? '', /tasa mayor que 0/);
    assert.equal(faltaValorConPrima('con_prima', 'monto', 10, true), null);
    assert.notEqual(faltaValorConPrima('con_prima', 'tasa_antiguedad', 0, false), null);
    assert.equal(faltaValorConPrima('con_prima', 'tasa_antiguedad', 0, true), null);
    assert.equal(faltaValorConPrima('general', 'monto', 0, false), null);
    assert.equal(faltaValorConPrima('sin_prima', 'monto', 0, false), null);
  });
  it('cuerpo de la cobertura del plan (auto): 0/0 en general y sin prima; sin cobro no cambia otras familias', () => {
    const base = { ccobertura: '1', ctarifa: 'T1', msumamin: '0', msumamax: '1000', modo: 'tasa' as const, valor: '2', bobligatoria: false };
    assert.deepEqual(cuerpoCoberturaPlan({ ...base, cobro: 'general' }, false), { msumamin: 0, msumamax: 1000, pprima: 0, mprima: 0 });
    assert.deepEqual(cuerpoCoberturaPlan({ ...base, cobro: 'sin_prima' }, false), { msumamin: 0, msumamax: 1000, pprima: 0, mprima: 0 });
    assert.deepEqual(cuerpoCoberturaPlan({ ...base, cobro: 'con_prima', sub: 'porcentaje' }, false), { msumamin: 0, msumamax: 1000, pprima: 2 });
    assert.deepEqual(cuerpoCoberturaPlan(base, false), { msumamin: 0, msumamax: 1000, pprima: 2 });
  });
  it('la validación del plan: con prima exige valor; general y sin prima no', () => {
    const base = { ccobertura: '3', ctarifa: 'T1', msumamin: '0', msumamax: '1000', modo: 'prima' as const, valor: '', bobligatoria: false };
    assert.ok(validarCoberturaPlan({ ...base, cobro: 'con_prima', sub: 'monto' }, false).valor);
    assert.equal(validarCoberturaPlan({ ...base, cobro: 'general' }, false).valor, undefined);
    assert.equal(validarCoberturaPlan({ ...base, cobro: 'sin_prima' }, false).valor, undefined);
    assert.equal(validarCoberturaPlan({ ...base, cobro: 'con_prima', sub: 'tasa_antiguedad' }, false).valor, undefined);
    assert.equal(validarCoberturaPlan({ ...base, valor: '50', cobro: 'con_prima', sub: 'monto' }, false).valor, undefined);
    assert.equal(validarCoberturaPlan(base, false).valor, undefined); // otras familias: opcional como antes
  });
  it('al abrir la edición de un plan de auto el modo sale de nest-api y sin dato de 0/0', () => {
    const fila: CoberturaPlanFila = { ccobertura: '8', ctarifa: 'T', msumamin: 0, msumamax: 5000, mprima: 0, pprima: 0, bobligatoria: false, iestado: 'V' };
    const i = normalizarComoSeCobra(GET)!;
    assert.equal(formDeCoberturaPlan(fila, cobroDe(i, '8'), true).cobro, 'sin_prima');
    assert.equal(formDeCoberturaPlan(fila, null, true).cobro, 'general');
    assert.equal(formDeCoberturaPlan({ ...fila, pprima: 1.2 }, null, true).sub, 'porcentaje');
    assert.equal(formDeCoberturaPlan(fila).cobro, undefined);
  });
});

describe('segundo paso: lista sin prima del plan', () => {
  const i = normalizarComoSeCobra(GET)!;
  it('reemplaza el conjunto con lo elegido y conserva lo que el formulario no edita', () => {
    assert.deepEqual(listaSinPrima(i, { '1': 'sin_prima', '8': 'general' }, ['1', '8']), ['1']);
    assert.deepEqual(listaSinPrima(i, { '1': 'general' }, ['1']), ['8']);
    assert.deepEqual(listaSinPrima(null, { '10': 'sin_prima', '2': 'sin_prima', '3': 'con_prima' }, ['10', '2', '3']), ['2', '10']);
  });
  it('mensaje claro si falla el segundo paso', () => {
    assert.match(mensajeFalloSinPrima('timeout'), /El plan se guardó/);
    assert.match(mensajeFalloSinPrima(''), /vuelve a guardar/);
  });
});

describe('avisos de prima 0', () => {
  const base = { nombre: 'Robo', ccober: '3', cramo: 18, sumaMax: 0 };
  it('con prima y valor 0 avisa; sin prima y tarifa general no', () => {
    assert.match(avisoPrimaCero({ ...base, cobro: 'con_prima', sub: 'monto', valor: 0 }) ?? '', /valor 0/);
    assert.equal(avisoPrimaCero({ ...base, cobro: 'sin_prima', sub: 'monto', valor: 0 }), null);
    assert.equal(avisoPrimaCero({ ...base, cobro: 'general', sub: 'monto', valor: 0 }), null);
  });
  it('tasa sin suma máxima avisa fuera de casco y no en casco', () => {
    assert.match(avisoPrimaCero({ ...base, cobro: 'con_prima', sub: 'porcentaje', valor: 1 }) ?? '', /sin suma asegurada máxima/);
    assert.equal(avisoPrimaCero({ ...base, ccober: '2', cobro: 'con_prima', sub: 'porcentaje', valor: 1 }), null);
    assert.equal(avisoPrimaCero({ ...base, cobro: 'con_prima', sub: 'porcentaje', valor: 1, sumaMax: 500 }), null);
    assert.equal(avisoPrimaCero({ ...base, cobro: 'con_prima', sub: 'tasa_antiguedad', valor: 0 }), null);
  });
  it('avisoSumaMaximaVacia: casco y modos sin cobro no avisan; lo de antes sigue igual', () => {
    assert.equal(avisoSumaMaximaVacia({ nombre: 'X', sumaMax: 0, modo: 'tasa', tasa: 1, casco: true }), null);
    assert.equal(avisoSumaMaximaVacia({ nombre: 'X', sumaMax: 0, modo: 'general', tasa: 1 }), null);
    assert.equal(avisoSumaMaximaVacia({ nombre: 'X', sumaMax: 0, modo: 'sin_prima', tasa: 1 }), null);
    assert.notEqual(avisoSumaMaximaVacia({ nombre: 'X', sumaMax: 0, modo: 'tasa', tasa: 1 }), null);
  });
});

describe('exceso opcional', () => {
  it('la 8 es exceso salvo en el ramo 26 (ahí es RCV)', () => {
    assert.equal(esExcesoOpcional('8', 18), true);
    assert.equal(esExcesoOpcional('8', 26), false);
    assert.equal(esExcesoOpcional('8', 99), false);
    assert.equal(esExcesoOpcional('7', 18), false);
  });
});

describe('factores de casco', () => {
  it('sin filas en Nexus: las tres coberturas con el valor del SIS', () => {
    const d = normalizarFactoresCasco({ escrituraHabilitada: true, factores: [] });
    assert.deepEqual(d.factores.map((f) => [f.ccober, f.factor, f.origen]), [['1', 1, 'SIS'], ['2', 0.7, 'SIS'], ['28', 0.8, 'SIS']]);
    assert.equal(d.escrituraHabilitada, true);
  });
  it('toma lo que manda nest-api y marca el origen', () => {
    const d = normalizarFactoresCasco({ factores: [{ ccober: '2', nombre: 'Pérdida total', factor: 0.65, factorSis: 0.7, origen: 'NEXUS', actualizadoPor: 'ana', updatedAt: '2026-12-08T10:00:00Z' }] });
    const f = d.factores.find((x) => x.ccober === '2')!;
    assert.equal(f.factor, 0.65);
    assert.equal(f.origen, 'NEXUS');
    assert.equal(d.escrituraHabilitada, false);
  });
  it('porcentaje ↔ factor, con coma y rango (0, 150]', () => {
    assert.equal(porcentajeAFactor('70'), 0.7);
    assert.equal(porcentajeAFactor('72,5'), 0.725);
    assert.equal(porcentajeAFactor('150'), 1.5);
    for (const malo of ['', '0', '-5', '151', 'abc']) assert.equal(porcentajeAFactor(malo), null);
    assert.equal(factorAPorcentaje(0.7), '70');
    assert.equal(factorAPorcentaje(0.725), '72.5');
  });
  it('solo manda lo que cambió y señala lo inválido', () => {
    const d = normalizarFactoresCasco({});
    assert.deepEqual(cambiosFactores(d.factores, { '1': '100', '2': '65', '28': '80' }), { cambios: [{ ccober: '2', factor: 0.65 }], invalidas: [] });
    assert.deepEqual(cambiosFactores(d.factores, { '1': '0', '2': '70' }), { cambios: [], invalidas: ['1'] });
  });
});
