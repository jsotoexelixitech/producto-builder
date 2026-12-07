import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SECCION_DE_PASO_COMBO, SECCION_INFO, GLOSARIO } from '../src/lib/configurador.ts';
import { ayudaPasoCerrada, estadoPorCoberturas, faltasDeRevision, guardarAyudaPaso, lineaEstado } from '../src/lib/ayuda-paso.ts';

const memoria = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

test('cada sección con guía tiene qué es, cómo se llena (2 a 4 pasos) y qué pasa si falla', () => {
  for (const [id, info] of Object.entries(SECCION_INFO)) {
    if (!info.como) continue;
    assert.ok(info.ayuda, `${id}: falta «qué es»`);
    assert.ok(info.como.length >= 2 && info.como.length <= 4, `${id}: pasos`);
    assert.ok(info.siVacio, `${id}: falta «si queda vacío»`);
    for (const t of info.terminos ?? []) assert.ok(GLOSARIO[t], `${id}: término ${t} sin glosario`);
  }
});

test('los pasos del asistente apuntan a una sección con guía', () => {
  for (const s of Object.values(SECCION_DE_PASO_COMBO)) assert.ok(SECCION_INFO[s]?.como, s);
});

test('la ayuda de tipos-vehiculo existe y no inventa pantalla del SIS', () => {
  assert.ok(SECCION_INFO['tipos-vehiculo'].como);
  assert.equal(SECCION_INFO['tipos-vehiculo'].sis, undefined);
});

test('equivalencias del SIS confirmadas', () => {
  assert.match(SECCION_INFO.plan.sis ?? '', /MAMPLANES_P/);
  assert.match(SECCION_INFO.frecuencias.sis ?? '', /MAMPLANES_FREC/);
  assert.match(SECCION_INFO['quien-vende'].sis ?? '', /MAMUSUPL/);
  assert.match(SECCION_INFO.comisiones.sis ?? '', /MAMARANC/);
  assert.match(SECCION_INFO['tasa-casco'].sis ?? '', /MAMTARIFA_CASCO/);
  assert.match(SECCION_INFO['edades-parentesco'].sis ?? '', /MAMEDADES_P/);
  assert.equal(SECCION_INFO.coberturas.sis, undefined);
});

test('ningún texto de ayuda usa la palabra vendedor', () => {
  assert.doesNotMatch(JSON.stringify(SECCION_INFO).toLowerCase(), /vendedor/);
});

test('recuerda si se cerró la ayuda; por defecto abierta', () => {
  const a = memoria();
  assert.equal(ayudaPasoCerrada(a, 'plan'), false);
  guardarAyudaPaso(a, 'plan', false);
  assert.equal(ayudaPasoCerrada(a, 'plan'), true);
  guardarAyudaPaso(a, 'plan', true);
  assert.equal(ayudaPasoCerrada(a, 'plan'), false);
  assert.equal(ayudaPasoCerrada(null, 'plan'), false);
});

test('línea de estado', () => {
  assert.equal(lineaEstado(null), null);
  assert.deepEqual(lineaEstado([]), { nivel: 'ok', texto: 'Este paso está completo.' });
  assert.equal(lineaEstado(['a', 'b', 'c', 'd', 'e'])?.texto, 'Falta: a · b · c y 2 más');
});

test('estado desde la revisión y desde las coberturas', () => {
  const items = [
    { codigo: 'x', nivel: 'error' as const, mensaje: 'Sin comisión', seccion: 'comisiones' },
    { codigo: 'y', nivel: 'ok' as const, mensaje: 'Hay frecuencias', seccion: 'frecuencias' },
  ];
  assert.deepEqual(faltasDeRevision(items, 'comisiones'), ['Sin comisión']);
  assert.deepEqual(faltasDeRevision(items, 'frecuencias'), []);
  assert.equal(faltasDeRevision(items, 'proveedores'), null);
  assert.equal(faltasDeRevision(null, 'plan'), null);
  assert.equal(estadoPorCoberturas('proveedores', 3), null);
  assert.equal(estadoPorCoberturas('coberturas', null), null);
  assert.equal(estadoPorCoberturas('coberturas', 0)?.faltas.length, 1);
  assert.match(estadoPorCoberturas('tarifas', 2)?.ok ?? '', /2 coberturas/);
});
