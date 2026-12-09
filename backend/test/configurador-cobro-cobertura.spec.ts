// Cobro por cobertura (auto): el configurador reenvía a nest-api v1/configurador y valida lo básico.
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { BadRequestException } from '@nestjs/common';
import { ConfiguradorFase2Service } from '../src/core/configurador-fase2.service';
import type { PartnerBridgeService } from '../src/partner-bridge/partner-bridge.service';

const llamadas: Array<{ metodo: string; ruta: string; cuerpo?: unknown }> = [];
const bridge = {
  isConfigured: () => true,
  leerConfigurador: async (ruta: string) => {
    llamadas.push({ metodo: 'GET', ruta });
    return { ok: true };
  },
  escribirConfiguradorSobre: async (metodo: string, ruta: string, cuerpo?: unknown) => {
    llamadas.push({ metodo, ruta, cuerpo });
    return { ok: true };
  },
} as unknown as PartnerBridgeService;
const servicio = new ConfiguradorFase2Service(bridge, {} as never, {} as never);

describe('cobro por cobertura', () => {
  it('lee como-se-cobra del plan con el código codificado', async () => {
    llamadas.length = 0;
    await servicio.leerComoSeCobra('18-AUT NEW');
    assert.equal(llamadas[0].ruta, 'planes/18/AUT%20NEW/auto/como-se-cobra');
  });
  it('PUT sin-prima manda la lista completa y la nota recortada', async () => {
    llamadas.length = 0;
    await servicio.guardarSinPrima('18-AUTNEW', { coberturas: [' 8 ', '10', ''], nota: ' x ' });
    assert.deepEqual(llamadas[0], { metodo: 'PUT', ruta: 'planes/18/AUTNEW/auto/sin-prima', cuerpo: { coberturas: ['8', '10'], nota: 'x' } });
    await assert.rejects(async () => servicio.guardarSinPrima('18-AUTNEW', {}), BadRequestException);
  });
  it('factores de casco: solo 1, 2 y 28 y entre 0 y 150 %', async () => {
    llamadas.length = 0;
    await servicio.guardarFactoresCasco({ factores: [{ ccober: '2', factor: 0.65 }] });
    assert.deepEqual(llamadas[0].cuerpo, { factores: [{ ccober: '2', factor: 0.65 }] });
    await assert.rejects(async () => servicio.guardarFactoresCasco({ factores: [{ ccober: '3', factor: 0.5 }] }), BadRequestException);
    await assert.rejects(async () => servicio.guardarFactoresCasco({ factores: [{ ccober: '1', factor: 0 }] }), BadRequestException);
    await assert.rejects(async () => servicio.guardarFactoresCasco({ factores: [{ ccober: '1', factor: 1.6 }] }), BadRequestException);
    await assert.rejects(async () => servicio.guardarFactoresCasco({}), BadRequestException);
  });
  it('historial: límite entre 1 y 500, 50 por defecto', async () => {
    llamadas.length = 0;
    await servicio.historialCobro(undefined);
    await servicio.historialCobro('9999');
    assert.deepEqual(llamadas.map((l) => l.ruta), ['auto/cobro-historial?limite=50', 'auto/cobro-historial?limite=500']);
  });
});
