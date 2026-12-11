import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ajustarPorcentaje,
  aTexto,
  cambios,
  conActual,
  copiarAbajo,
  copiarColumnaA,
  copiarDerecha,
  copiarFilaA,
  copiarGrupo,
  cuerpoEdicion,
  deshacer,
  erroresMatriz,
  errorMotivo,
  estaSeleccionada,
  gruposDe,
  leerBloque,
  leerNumero,
  matrizFactores,
  matrizTasas,
  moverFoco,
  normalizarSeleccion,
  nuevoHistorial,
  pegar,
  registrar,
  rehacer,
  rellenar,
  textoDeSeleccion,
  validarCelda,
} from '../src/lib/matrizCasco.ts';

const rangos = [
  { cplan: 'N', crango: 1, msumamin: 1000, msumamax: 10000 },
  { cplan: 'N', crango: 2, msumamin: 10001, msumamax: 20000 },
  { cplan: 'N', crango: 3, msumamin: 45001, msumamax: 0 },
];
const tasas = [
  ...[1, 2, 3].flatMap((r) => [0, 1, 2].map((a) => ({ cplan: 'N', ccober: 'N', ctipo: '3 ', cuso: '1', crango: r, fano: a, ntasa: 3 + r + a / 10 }))),
  { cplan: 'ALCIL', ccober: '1', ctipo: '3', cuso: '1', crango: 10, fano: 0, ntasa: 5 },
];
const m0 = () => matrizTasas(tasas, rangos, 'N|N|3|1');
const sel = (f1: number, c1: number, f2: number, c2: number) => ({ f1, c1, f2, c2 });

describe('números es-VE', () => {
  it('lee coma, punto y miles', () => {
    assert.equal(leerNumero('3,21'), 3.21);
    assert.equal(leerNumero('3.21'), 3.21);
    assert.equal(leerNumero('1.234,56'), 1234.56);
    assert.equal(leerNumero('1,234.56'), 1234.56);
    assert.equal(leerNumero('1.234.567'), 1234567);
    assert.equal(leerNumero('abc'), null);
    assert.equal(leerNumero(''), null);
    assert.equal(leerNumero('1,2,3,x'), null);
  });
  it('escribe con coma y 6 decimales', () => {
    assert.equal(aTexto(3.21), '3,21');
    assert.equal(aTexto(1 / 3), '0,333333');
    assert.equal(aTexto(null), '');
  });
});

describe('validación', () => {
  it('tasa', () => {
    assert.equal(validarCelda('3,21', 'tasa'), null);
    assert.equal(validarCelda('0', 'tasa'), null);
    assert.equal(validarCelda('100', 'tasa'), null);
    assert.match(validarCelda('100,5', 'tasa')!, /100/);
    assert.match(validarCelda('-1', 'tasa')!, /negativa/);
    assert.match(validarCelda('1,1234567', 'tasa')!, /6 decimales/);
    assert.match(validarCelda('x', 'tasa')!, /número/);
    assert.match(validarCelda('', 'tasa')!, /Escribe/);
  });
  it('factor', () => {
    assert.equal(validarCelda('1,25', 'factor'), null);
    assert.equal(validarCelda('150', 'factor'), null);
    assert.match(validarCelda('0', 'factor')!, /mayor que 0/);
  });
});

describe('construcción', () => {
  it('grupos y matriz', () => {
    const g = gruposDe(tasas);
    assert.equal(g.length, 2);
    const m = m0();
    assert.equal(m.filas.length, 3);
    assert.equal(m.columnas.length, 3);
    assert.equal(m.filas[0].etiqueta, 'Rango 1 · 1.000 – 10.000');
    assert.match(m.filas[2].etiqueta, /45\.001 en adelante/);
    assert.equal(m.actual[0][0], '4');
    assert.equal(m.llaves[0][0]!.ctipo, '3');
  });
  it('celda inexistente no se edita', () => {
    const m = matrizTasas(tasas.filter((t) => !(t.crango === 2 && t.fano === 1)), rangos, 'N|N|3|1');
    assert.equal(m.original[1][1], null);
    assert.equal(rellenar(m, sel(0, 0, 2, 2), '9')[1][1], '');
  });
  it('factores', () => {
    const f = matrizFactores([{ cplan: 'N', ccober: '1', ctipo: '3', cuso: '1', nfactor: 1.1 }]);
    assert.equal(f.actual[0][0], '1,1');
    assert.equal(f.tipo, 'factor');
  });
});

describe('selección', () => {
  it('normaliza y mueve', () => {
    assert.deepEqual(normalizarSeleccion({ f: 2, c: 2 }, { f: 0, c: 1 }), sel(0, 1, 2, 2));
    assert.ok(estaSeleccionada(sel(0, 0, 1, 1), 1, 1));
    assert.ok(!estaSeleccionada(sel(0, 0, 1, 1), 2, 1));
    assert.deepEqual(moverFoco({ f: 0, c: 0 }, 'ArrowUp', 3, 3), { f: 0, c: 0 });
    assert.deepEqual(moverFoco({ f: 0, c: 0 }, 'ArrowRight', 3, 3), { f: 0, c: 1 });
  });
});

describe('ayudas de copia', () => {
  it('rellenar', () => {
    const r = rellenar(m0(), sel(0, 0, 1, 1), '7,5');
    assert.deepEqual([r[0][0], r[0][1], r[1][0], r[1][1], r[2][2]], ['7,5', '7,5', '7,5', '7,5', '6,2']);
  });
  it('copiar abajo repite el primero de cada columna', () => {
    const r = copiarAbajo(m0(), sel(0, 0, 2, 1));
    assert.equal(r[2][0], '4');
    assert.equal(r[2][1], '4,1');
    assert.equal(r[0][2], '4,2');
  });
  it('copiar abajo con una fila toma la de arriba', () => {
    const r = copiarAbajo(m0(), sel(1, 0, 1, 2));
    assert.deepEqual(r[1], r[0]);
    assert.deepEqual(copiarAbajo(m0(), sel(0, 0, 0, 2)), m0().actual);
  });
  it('copiar a la derecha', () => {
    const r = copiarDerecha(m0(), sel(0, 0, 1, 2));
    assert.deepEqual(r[0], ['4', '4', '4']);
    assert.deepEqual(r[1], ['5', '5', '5']);
    assert.deepEqual(r[2], m0().actual[2]);
    const u = copiarDerecha(m0(), sel(0, 2, 0, 2));
    assert.equal(u[0][2], '4,1');
  });
  it('copiar fila y columna a otras', () => {
    const r = copiarFilaA(m0(), 0, [1, 2]);
    assert.deepEqual(r[1], m0().actual[0]);
    assert.deepEqual(r[2], m0().actual[0]);
    const c = copiarColumnaA(m0(), 0, [2]);
    assert.deepEqual(c.map((f) => f[2]), m0().actual.map((f) => f[0]));
    assert.deepEqual(copiarColumnaA(m0(), 0, [0]), m0().actual);
  });
  it('copiar grupo solo si coinciden', () => {
    const a = m0();
    const b = matrizTasas(tasas, rangos, 'ALCIL|1|3|1');
    assert.equal(copiarGrupo(a, b), null);
    const otro = matrizTasas(tasas.map((t) => ({ ...t, ctipo: '4' })).filter((t) => t.cplan === 'N'), rangos, 'N|N|4|1');
    const editada = conActual(a, rellenar(a, sel(0, 0, 2, 2), '9'));
    const r = copiarGrupo(editada, otro)!;
    assert.ok(r.every((f) => f.every((v) => v === '9')));
  });
  it('porcentaje solo en la selección, 6 decimales', () => {
    const m = m0();
    const r = ajustarPorcentaje(m, sel(0, 0, 0, 1), 10, 'subir');
    assert.equal(r[0][0], '4,4');
    assert.equal(r[0][1], '4,51');
    assert.equal(r[0][2], '4,2');
    assert.equal(r[1][0], '5');
    assert.equal(ajustarPorcentaje(m, sel(0, 0, 0, 0), 33.3333, 'bajar')[0][0], '2,666668');
  });
});

describe('portapapeles', () => {
  it('copia y lee bloques de Excel', () => {
    assert.equal(textoDeSeleccion(m0(), sel(0, 0, 1, 1)), '4\t4,1\n5\t5,1');
    assert.deepEqual(leerBloque('1,5\t2.5\r\n3\t4\r\n'), [['1,5', '2.5'], ['3', '4']]);
  });
  it('pega un bloque y normaliza decimales', () => {
    const r = pegar(m0(), sel(1, 1, 1, 1), leerBloque('1,5\t2.5\n3\t1.234,5'));
    assert.deepEqual([r.valores[1][1], r.valores[1][2], r.valores[2][1], r.valores[2][2]], ['1,5', '2,5', '3', '1234,5']);
    assert.equal(r.pegadas, 4);
    assert.equal(r.recortadas, false);
  });
  it('recorta lo que no cabe y un valor rellena la selección', () => {
    const r = pegar(m0(), sel(2, 2, 2, 2), [['1', '2'], ['3', '4']]);
    assert.equal(r.recortadas, true);
    assert.equal(r.pegadas, 1);
    const u = pegar(m0(), sel(0, 0, 1, 1), [['8']]);
    assert.equal(u.pegadas, 4);
    assert.equal(u.valores[1][1], '8');
  });
});

describe('cambios y errores', () => {
  it('detecta cambios, ignora iguales escritos distinto', () => {
    const m = m0();
    const e = conActual(m, rellenar(m, sel(0, 0, 0, 0), '4,0'));
    assert.equal(cambios(e).length, 0);
    const e2 = conActual(m, rellenar(m, sel(0, 0, 0, 1), '9'));
    const c = cambios(e2);
    assert.equal(c.length, 2);
    assert.deepEqual(c[0], { fila: 0, columna: 0, antes: 4, despues: 9 });
  });
  it('errores por celda', () => {
    const m = m0();
    const e = erroresMatriz(conActual(m, rellenar(m, sel(0, 0, 0, 0), '500')));
    assert.equal(e.size, 1);
    assert.match(e.get('0:0')!, /100/);
  });
  it('motivo y usuario', () => {
    assert.deepEqual(errorMotivo('corto', 'x'), { motivo: 'Explica el motivo (mínimo 10 caracteres).', cusuario: 'Tu usuario de Sis2000 (número).' });
    assert.deepEqual(errorMotivo('ajuste aprobado en comité', '28002498'), {});
  });
});

describe('deshacer / rehacer', () => {
  it('recorre el historial', () => {
    let h = nuevoHistorial(1);
    h = registrar(registrar(h, 2), 3);
    h = deshacer(h);
    assert.equal(h.presente, 2);
    h = rehacer(h);
    assert.equal(h.presente, 3);
    assert.equal(rehacer(h), h);
    h = deshacer(deshacer(deshacer(h)));
    assert.equal(h.presente, 1);
    h = registrar(deshacer(registrar(h, 5)), 7);
    assert.deepEqual(h.futuro, []);
  });
});

describe('cuerpo de la propuesta', () => {
  it('solo las celdas que cambian, sin espacios', () => {
    const m = m0();
    const e = conActual(m, rellenar(m, sel(0, 0, 0, 1), '9,25'));
    const f = matrizFactores([{ cplan: 'N ', ccober: '1', ctipo: '3 ', cuso: '1', nfactor: 1.1 }, { cplan: 'N', ccober: '2', ctipo: '3', cuso: '1', nfactor: 1 }]);
    const fe = conActual(f, [['1,2'], ['1']]);
    const b = cuerpoEdicion('28002498', '  Ajuste de comité  ', [e], fe);
    assert.deepEqual(b, {
      cusuario: 28002498,
      motivo: 'Ajuste de comité',
      celdas: {
        marangoano: [
          { cplan: 'N', ccober: 'N', ctipo: '3', cuso: '1', crango: '1', fano: '0', ntasa: 9.25 },
          { cplan: 'N', ccober: 'N', ctipo: '3', cuso: '1', crango: '1', fano: '1', ntasa: 9.25 },
        ],
        macobtipo: [{ cplan: 'N', ccober: '1', ctipo: '3', cuso: '1', nfactor: 1.2 }],
      },
    });
  });
});
