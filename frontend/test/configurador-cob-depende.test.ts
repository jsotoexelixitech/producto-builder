// Coberturas padre e hija con % de suma (ramo 18). Correr: npm test -w frontend.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cobDependeDeConfig,
  cobDependeValida,
  compactarCobDepende,
  cuerpoCobDepende,
  hijasDe,
  padresPosibles,
  validarCobDepende,
} from '../src/lib/configurador-cob-depende.ts';

const plan = ['10', '11', '12', '13'];

describe('coberturas padre e hija', () => {
  const config = { cramo: 18, hijas: [{ ccobertura: '11', ccoberdepe: '10', psuma: 100 }, { ccobertura: '13', ccoberdepe: '10', psuma: 25.5 }] };

  it('lee el JSON y arma el mismo cuerpo de vuelta', () => {
    const f = cobDependeDeConfig(config);
    assert.deepEqual(f, { '11': { ccoberdepe: '10', psuma: '100' }, '13': { ccoberdepe: '10', psuma: '25.5' } });
    assert.ok(cobDependeValida(validarCobDepende(f, plan)));
    assert.deepEqual(cuerpoCobDepende(f), { hijas: config.hijas });
  });

  it('dos hijas al 100 % y otra al 25 % del mismo padre es válido (no se reparte)', () => {
    const f = { '11': { ccoberdepe: '10', psuma: '100' }, '12': { ccoberdepe: '10', psuma: '100' }, '13': { ccoberdepe: '10', psuma: '25' } };
    assert.ok(cobDependeValida(validarCobDepende(f, plan)));
  });

  it('rechaza autorreferencia, padre fuera del plan, dos niveles y % inválidos', () => {
    assert.match(validarCobDepende({ '11': { ccoberdepe: '11', psuma: '50' } }, plan).porHija['11'].ccoberdepe!, /sí misma/);
    assert.match(validarCobDepende({ '11': { ccoberdepe: '99', psuma: '50' } }, plan).porHija['11'].ccoberdepe!, /mismo plan/);
    const dos = validarCobDepende({ '11': { ccoberdepe: '10', psuma: '50' }, '12': { ccoberdepe: '11', psuma: '50' } }, plan);
    assert.match(dos.porHija['12'].ccoberdepe!, /un nivel/);
    assert.match(validarCobDepende({ '11': { ccoberdepe: '10', psuma: '101' } }, plan).porHija['11'].psuma!, /entre 0 y 100/);
    assert.match(validarCobDepende({ '11': { ccoberdepe: '10', psuma: '' } }, plan).porHija['11'].psuma!, /Indica/);
    assert.match(validarCobDepende({ '11': { ccoberdepe: '10', psuma: '1,123456' } }, plan).porHija['11'].psuma!, /decimales/);
    assert.ok(cobDependeValida(validarCobDepende({ '11': { ccoberdepe: '10', psuma: '0' } }, plan)));
  });

  it('padresPosibles: sin ella misma, sin hijas, y quien es padre no puede tener padre', () => {
    const f = { '11': { ccoberdepe: '10', psuma: '100' } };
    assert.deepEqual(padresPosibles(f, '12', plan), ['10', '13']);
    assert.deepEqual(padresPosibles(f, '10', plan), []);
    assert.deepEqual(padresPosibles(f, '11', plan), ['10', '12', '13'].filter((c) => c !== '11'));
    assert.deepEqual(hijasDe(f, '10'), ['11']);
  });

  it('compactar quita las filas sin padre', () => {
    assert.deepEqual(compactarCobDepende({ '11': { ccoberdepe: '', psuma: '' }, '12': { ccoberdepe: '10', psuma: '5' } }), { '12': { ccoberdepe: '10', psuma: '5' } });
  });
});
