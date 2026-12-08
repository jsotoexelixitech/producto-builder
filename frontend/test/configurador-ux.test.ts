import test from 'node:test';
import assert from 'node:assert/strict';
import { anuncioPaso, destinoRail, montoVE, normalizarDensidad, textoFaltan } from '../src/lib/configurador-ux.ts';

test('anuncioPaso cuenta desde 1', () => {
  assert.equal(anuncioPaso(1, 5, 'Coberturas'), 'Paso 2 de 5: Coberturas');
});

test('textoFaltan singular, plural y vacío', () => {
  assert.equal(textoFaltan(0), '');
  assert.equal(textoFaltan(1), 'Falta 1 dato por completar');
  assert.equal(textoFaltan(3), 'Faltan 3 datos por completar');
});

test('destinoRail salta bloqueados y da la vuelta', () => {
  const h = [true, true, false, false, true];
  assert.equal(destinoRail(h, 1, 'ArrowDown'), 4);
  assert.equal(destinoRail(h, 4, 'ArrowDown'), 0);
  assert.equal(destinoRail(h, 0, 'ArrowUp'), 4);
  assert.equal(destinoRail(h, 2, 'Home'), 0);
  assert.equal(destinoRail(h, 0, 'End'), 4);
  assert.equal(destinoRail(h, 0, 'Enter'), -1);
  assert.equal(destinoRail([false, false], 0, 'ArrowDown'), -1);
  assert.equal(destinoRail([], 0, 'Home'), -1);
});

test('normalizarDensidad', () => {
  assert.equal(normalizarDensidad('compacta'), 'compacta');
  assert.equal(normalizarDensidad('x'), 'comoda');
  assert.equal(normalizarDensidad(null), 'comoda');
});

test('montoVE usa coma decimal y punto de miles', () => {
  assert.equal(montoVE(1234.5), '1.234,50');
  assert.equal(montoVE('0'), '0,00');
  assert.equal(montoVE(''), '—');
  assert.equal(montoVE('abc'), '—');
  assert.equal(montoVE(null), '—');
});
