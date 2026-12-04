// Coberturas padre e hija con % de suma por ramo (separam EMI). Correr: npm test -w frontend.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cobDependeCambio,
  cobDependeValida,
  cuerpoCobDepende,
  hijasPosibles,
  hijasSinPadre,
  normalizarCobDependeRamo,
  validarCobDepende,
} from '../src/lib/configurador-cob-depende.ts';

const ramo = [
  { ccobertura: '10', xdescripcion: 'Casco', padre: null },
  { ccobertura: '11', xdescripcion: 'Hurto', padre: '10' },
  { ccobertura: '12', xdescripcion: 'Robo', padre: '10' },
  { ccobertura: '13', xdescripcion: 'Otra', padre: null },
];

describe('coberturas padre e hija por ramo', () => {
  const resp = {
    existe: true, cparamet: 10001, maxHijas: 4,
    hijas: [{ clave: 1, ccobertura: '11', psuma: 10, padre: '10' }, { clave: 2, ccobertura: '12', psuma: 20.5, padre: '10' }],
    coberturas: ramo,
  };

  it('normaliza la respuesta y arma el mismo cuerpo de vuelta', () => {
    const d = normalizarCobDependeRamo(resp);
    assert.equal(d.existe, true);
    assert.equal(d.cparamet, 10001);
    assert.deepEqual(d.hijas, [{ ccobertura: '11', psuma: '10' }, { ccobertura: '12', psuma: '20.5' }]);
    assert.deepEqual(cuerpoCobDepende(d.hijas), { hijas: [{ ccobertura: '11', psuma: 10 }, { ccobertura: '12', psuma: 20.5 }] });
    assert.ok(cobDependeValida(validarCobDepende(d.hijas, ramo)));
  });

  it('respuesta vacía: no existe la fila y el máximo es 4', () => {
    const d = normalizarCobDependeRamo({});
    assert.equal(d.existe, false);
    assert.equal(d.maxHijas, 4);
    assert.deepEqual(d.hijas, []);
  });

  it('valida repetidas, fuera del ramo, % fuera de rango, decimales y máximo', () => {
    assert.match(validarCobDepende([{ ccobertura: '11', psuma: '1' }, { ccobertura: '11', psuma: '2' }], ramo).porFila[1].ccobertura ?? '', /repetida/);
    assert.match(validarCobDepende([{ ccobertura: '99', psuma: '1' }], ramo).porFila[0].ccobertura ?? '', /ramo/);
    assert.match(validarCobDepende([{ ccobertura: '11', psuma: '101' }], ramo).porFila[0].psuma ?? '', /0 y 100/);
    assert.match(validarCobDepende([{ ccobertura: '11', psuma: '' }], ramo).porFila[0].psuma ?? '', /Indica/);
    assert.match(validarCobDepende([{ ccobertura: '11', psuma: '1,00001' }], ramo).porFila[0].psuma ?? '', /decimales/);
    const cinco = ['10', '11', '12', '13', '14'].map((c) => ({ ccobertura: c, psuma: '1' }));
    assert.match(validarCobDepende(cinco, ramo).general ?? '', /Máximo 4/);
  });

  it('solo un nivel: no puede ser hija una cobertura cuyo padre también es hija', () => {
    const r = [...ramo, { ccobertura: '20', xdescripcion: 'Nieta', padre: '11' }];
    assert.match(validarCobDepende([{ ccobertura: '11', psuma: '1' }, { ccobertura: '20', psuma: '1' }], r).porFila[1].ccobertura ?? '', /un nivel/);
  });

  it('coma decimal y lista vacía son válidas', () => {
    assert.ok(cobDependeValida(validarCobDepende([{ ccobertura: '11', psuma: '25,5' }], ramo)));
    assert.ok(cobDependeValida(validarCobDepende([], ramo)));
  });

  it('opciones sin repetir, aviso de padre sin marcar y detección de cambios', () => {
    const f = [{ ccobertura: '11', psuma: '10' }, { ccobertura: '13', psuma: '5' }];
    assert.deepEqual(hijasPosibles(f, 0, ramo).map((c) => c.ccobertura), ['10', '11', '12']);
    assert.deepEqual(hijasSinPadre(f, ramo), ['13']);
    assert.equal(cobDependeCambio(f, [{ ccobertura: '13', psuma: '5.0' }, { ccobertura: '11', psuma: '10' }]), false);
    assert.equal(cobDependeCambio(f, [{ ccobertura: '11', psuma: '11' }, { ccobertura: '13', psuma: '5' }]), true);
  });
});
