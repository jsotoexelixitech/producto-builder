import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CoreSyncStatus,
  EmissionType,
  Prisma,
  ProductBranch,
  ProductStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  canalesEnPlanHabilitado,
  cobroDiasHabilitado,
  PartnerBridgeService,
  productoEscrituraHabilitada,
} from '../partner-bridge/partner-bridge.service';
import {
  mapProductToPartnerPayload,
  resolveCproducto,
  dtoToPartnerPayload,
  rowToPartnerForm,
} from '../partner-bridge/partner-product.mapper';
import { Sis2000ProductDto } from './dto/sis2000.dto';
import {
  normalizeSis2000Plan,
  normalizeSis2000PlanList,
} from './sis2000-plans';
import {
  BRANCH_CORE_RAMO,
  DEFAULT_CORE_COVERAGES,
  DEFAULT_SUB_BRANCHES,
} from './core.constants';
import { CreateCoreCoverageDto } from './dto/core.dto';
import { aCrearProducto, partirPlanId } from '../partner-bridge/configurador.mapper';
import { Sis2000HistorialService } from './respaldo/sis2000-historial.service';
import type { ContextoCambio } from './respaldo/respaldo.types';

@Injectable()
export class CoreService implements OnModuleInit {
  private readonly logger = new Logger(CoreService.name);
  private readonly coreApiUrl: string;
  private readonly coreApiKey: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly partnerBridge: PartnerBridgeService,
    /** Toda escritura en Sis2000 pasa por aquí: respaldo previo + versión (Postgres del configurador). */
    private readonly historial: Sis2000HistorialService,
  ) {
    this.coreApiUrl = (process.env.CORE_API_URL ?? '').replace(/\/$/, '');
    this.coreApiKey = process.env.CORE_API_KEY ?? '';
  }

  async onModuleInit() {
    await this.ensureCatalogSeed();
  }

  async listSubBranches(branch: ProductBranch) {
    await this.ensureCatalogSeed();
    const remote = await this.fetchRemoteSubBranches(branch).catch(() => null);
    if (remote?.length) return remote;

    return this.prisma.coreSubBranch.findMany({
      where: { branch, isActive: true },
      orderBy: { name: 'asc' },
      select: {
        code: true,
        name: true,
        coreRamoCode: true,
        branch: true,
      },
    });
  }

  async listCoverages(branch: ProductBranch, subBranchCode?: string) {
    await this.ensureCatalogSeed();
    const remote = await this.fetchRemoteCoverages(branch, subBranchCode).catch(
      () => null,
    );
    if (remote?.length) return remote;

    return this.prisma.coreCoverageCatalog.findMany({
      where: {
        branch,
        isActive: true,
        ...(subBranchCode
          ? { OR: [{ subBranchCode }, { subBranchCode: null }] }
          : {}),
      },
      orderBy: { name: 'asc' },
      select: {
        code: true,
        name: true,
        accountingCode: true,
        subBranchCode: true,
        branch: true,
        source: true,
      },
    });
  }

  async createCoverage(dto: CreateCoreCoverageDto) {
    await this.ensureCatalogSeed();
    const ramo = BRANCH_CORE_RAMO[dto.branch];
    const code =
      dto.code?.toUpperCase() ||
      this.slugCode(dto.name, dto.branch);

    const existing = await this.prisma.coreCoverageCatalog.findUnique({
      where: { branch_code: { branch: dto.branch, code } },
    });
    if (existing) {
      throw new BadRequestException(
        `Ya existe la cobertura CORE ${code} en el ramo ${dto.branch}.`,
      );
    }

    const created = await this.prisma.coreCoverageCatalog.create({
      data: {
        branch: dto.branch,
        subBranchCode: dto.subBranchCode || null,
        code,
        name: dto.name.trim(),
        accountingCode: dto.accountingCode || null,
        source: this.coreApiUrl ? 'LOCAL+CORE' : 'LOCAL',
      },
    });

    if (this.coreApiUrl) {
      await this.pushCoverageToRemote({
        cramo: ramo.code,
        subBranchCode: dto.subBranchCode,
        code,
        name: dto.name,
        accountingCode: dto.accountingCode,
      }).catch((err) => {
        this.logger.warn(`CORE remoto no disponible al crear cobertura: ${err}`);
      });
    }

    return {
      code: created.code,
      name: created.name,
      accountingCode: created.accountingCode,
      subBranchCode: created.subBranchCode,
      branch: created.branch,
      source: created.source,
    };
  }

  async listCoreProducts(branch?: ProductBranch) {
    if (this.partnerBridge.isConfigured()) {
      try {
        return await this.partnerBridge.listCoreProductSummaries(branch);
      } catch (err) {
        this.logger.warn(`Partner list no disponible: ${err}`);
      }
    }

    const remote = await this.fetchRemoteProducts(branch).catch(() => null);
    if (remote?.length) return remote;

    return this.prisma.coreProductRegistry.findMany({
      where: branch ? { branch } : undefined,
      orderBy: { syncedAt: 'desc' },
      select: {
        coreCode: true,
        commercialName: true,
        internalCode: true,
        branch: true,
        subBranchCode: true,
        syncedAt: true,
        source: true,
        productId: true,
      },
    });
  }

  async syncProductToCore(productId: string, ctx?: ContextoCambio) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        coverages: { orderBy: { sortOrder: 'asc' } },
        productPlans: { orderBy: { sortOrder: 'asc' } },
        actuarialData: true,
        sisipConfig: true,
        commercialChannels: true,
      },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');

    const ramo = BRANCH_CORE_RAMO[product.branch];
    const legacyCoreCode =
      product.coreProductCode ||
      `${ramo.code}-${product.internalCode}`.toUpperCase();
    const sis2000Code = resolveCproducto(
      product.coreProductCode,
      product.internalCode,
    );

    const payload = this.buildCorePayload(product, ramo.code);
    const partnerPayload = mapProductToPartnerPayload(product, sis2000Code);

    await this.prisma.product.update({
      where: { id: productId },
      data: { coreSyncStatus: CoreSyncStatus.PENDING, coreSyncError: null },
    });

    try {
      let remotePartner = false;
      let remoteCore = false;
      let partnerAction: 'created' | 'updated' | null = null;
      let coreCode = legacyCoreCode;

      if (this.partnerBridge.isConfigured()) {
        partnerAction = await this.historial.escribirProducto(
          partnerPayload.cproducto,
          () => this.partnerBridge.syncProduct(partnerPayload),
          partnerPayload,
          ctx,
        );
        coreCode = sis2000Code;
        remotePartner = true;
      }

      if (this.coreApiUrl) {
        await this.pushProductToRemote(coreCode, payload);
        remoteCore = true;
      }

      const source = remotePartner
        ? 'SIS2000'
        : remoteCore
          ? 'CORE'
          : 'LOCAL';

      await this.prisma.coreProductRegistry.upsert({
        where: { coreCode },
        create: {
          coreCode,
          productId,
          branch: product.branch,
          subBranchCode: product.subBranchCode,
          commercialName: product.commercialName,
          internalCode: product.internalCode,
          payload: {
            ...payload,
            partner: partnerPayload,
          } as unknown as Prisma.InputJsonValue,
          source,
        },
        update: {
          productId,
          branch: product.branch,
          subBranchCode: product.subBranchCode,
          commercialName: product.commercialName,
          internalCode: product.internalCode,
          payload: {
            ...payload,
            partner: partnerPayload,
          } as unknown as Prisma.InputJsonValue,
          syncedAt: new Date(),
          source,
        },
      });

      const updated = await this.prisma.product.update({
        where: { id: productId },
        data: {
          coreProductCode: coreCode,
          coreSyncedAt: new Date(),
          coreSyncStatus: CoreSyncStatus.SYNCED,
          coreSyncError: null,
        },
        include: { coverages: true, productPlans: true },
      });

      return {
        ok: true,
        coreCode,
        product: updated,
        remote: remotePartner || remoteCore,
        partner: remotePartner,
        partnerAction,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Error desconocido al sincronizar';
      await this.prisma.product.update({
        where: { id: productId },
        data: {
          coreSyncStatus: CoreSyncStatus.FAILED,
          coreSyncError: message.slice(0, 500),
        },
      });
      throw new BadGatewayException(message);
    }
  }

  async importProductFromCore(coreCode: string) {
    let entry = await this.prisma.coreProductRegistry.findUnique({
      where: { coreCode },
    });

    if (!entry && this.coreApiUrl) {
      const remote = await this.fetchRemoteProduct(coreCode);
      if (remote) {
        entry = await this.prisma.coreProductRegistry.create({
          data: {
            coreCode,
            branch: remote.branch as ProductBranch,
            subBranchCode: remote.subBranchCode ?? null,
            commercialName: remote.commercialName,
            internalCode: remote.internalCode,
            payload: remote.payload as Prisma.InputJsonValue,
            source: 'CORE',
          },
        });
      }
    }

    if (!entry) {
      throw new NotFoundException(
        `Producto CORE ${coreCode} no encontrado. Sincroniza primero o verifica CORE_API_URL.`,
      );
    }

    if (entry.productId) {
      const linked = await this.prisma.product.findUnique({
        where: { id: entry.productId },
      });
      if (linked) {
        return { imported: false, product: linked, coreCode };
      }
    }

    const payload = entry.payload as Record<string, unknown>;
    const branch = entry.branch;
    const isUniform =
      branch === ProductBranch.RCV_OBLIGATORIO ||
      branch === ProductBranch.INCLUSIVO;

    const internalCode = await this.uniqueInternalCode(entry.internalCode);

    const product = await this.prisma.product.create({
      data: {
        commercialName: entry.commercialName,
        internalCode,
        branch,
        subBranchCode: entry.subBranchCode,
        subBranchName:
          typeof payload.subBranchName === 'string'
            ? payload.subBranchName
            : null,
        currency: (payload.currency as Prisma.ProductCreateInput['currency']) ?? 'VES',
        emissionType:
          (payload.emissionType as EmissionType) ??
          EmissionType.EMISION_GARANTIZADA,
        coreProductCode: coreCode,
        coreSyncedAt: entry.syncedAt,
        coreSyncStatus: CoreSyncStatus.SYNCED,
        simplifiedContract: isUniform,
        uniformConditions: isUniform,
        lockedGeneralConditions: branch === ProductBranch.RCV_OBLIGATORIO,
        stateHistory: {
          create: {
            toStatus: ProductStatus.DRAFT,
            comment: `Importado desde CORE (${coreCode})`,
          },
        },
        coverages: {
          create: this.coveragesFromPayload(payload),
        },
      },
      include: { coverages: true },
    });

    await this.prisma.coreProductRegistry.update({
      where: { coreCode },
      data: { productId: product.id },
    });

    return { imported: true, product, coreCode };
  }

  async listSis2000Products() {
    this.assertPartnerConfigured();
    const rows = await this.partnerBridge.listProducts();
    return rows.map((row) => rowToPartnerForm(row));
  }

  async getSis2000Product(cproducto: string) {
    this.assertPartnerConfigured();
    const row = await this.partnerBridge.getProductDetail(cproducto);
    return rowToPartnerForm(row);
  }

  async createSis2000Product(dto: Sis2000ProductDto, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    const { motivoCambio: _motivo, ...datos } = dto;
    const payload = dtoToPartnerPayload(datos as unknown as Record<string, unknown>);
    await this.historial.escribirProducto(
      payload.cproducto,
      () => this.partnerBridge.createProduct(payload),
      payload,
      ctx,
    );
    const row = await this.partnerBridge.getProductDetail(payload.cproducto);
    return { ok: true, action: 'created' as const, product: rowToPartnerForm(row) };
  }

  async updateSis2000Product(cproducto: string, dto: Sis2000ProductDto, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    const { motivoCambio: _motivo, ...datos } = dto;
    const payload = dtoToPartnerPayload({
      ...(datos as unknown as Record<string, unknown>),
      cproducto,
    });
    await this.historial.escribirProducto(
      cproducto,
      () => this.partnerBridge.updateProduct(cproducto, payload),
      payload,
      ctx,
      true,
    );
    const row = await this.partnerBridge.getProductDetail(cproducto);
    return { ok: true, action: 'updated' as const, product: rowToPartnerForm(row) };
  }

  async listSis2000ProductPlans(
    cproducto: string,
    centidad?: string,
    citem?: string,
  ) {
    this.assertPartnerConfigured();
    const entity = (centidad ?? process.env.SIS2000_CENTIDAD ?? 'P').trim().toUpperCase();
    const item = (citem ?? process.env.SIS2000_CITEM ?? '80080').trim();
    const { plans, mensaje } = await this.partnerBridge.listProductPlans(
      cproducto.trim(),
      entity,
      item,
    );
    return {
      cproducto: cproducto.trim(),
      centidad: entity,
      citem: item,
      mensaje,
      plans: normalizeSis2000PlanList(plans),
    };
  }

  async getSis2000PlanDetail(cramo: number, cplan: string) {
    this.assertPartnerConfigured();
    const rows = await this.partnerBridge.getPlanDetail(cramo, cplan.trim());
    if (!rows.length) {
      throw new NotFoundException(
        `No se encontró detalle para el plan ${cplan} (ramo ${cramo}).`,
      );
    }
    return { plan: normalizeSis2000Plan(rows[0]) };
  }

  // ── nest-api catalog:sis2000 + partner/starter/plan ─────────────────────

  async listSis2000Productores(q = '') {
    this.assertPartnerConfigured();
    return this.partnerBridge.listSis2000Productores(q);
  }

  /** Canales alternos (macanalalt) para el selector del plan. */
  async listSis2000Canales(q = '') {
    this.assertPartnerConfigured();
    return this.partnerBridge.listSis2000Canales(q);
  }

  /** Funciones que dependen de banderas del servidor (el front muestra u oculta según esto). */
  getSis2000Funciones() {
    return {
      canalesEnPlan: canalesEnPlanHabilitado(),
      cobroDias: cobroDiasHabilitado(),
      crearProducto: productoEscrituraHabilitada(),
    };
  }

  // ── Ramos (maramos) y alta de producto (sp_CrearProducto); escritura solo con SIS2000_PRODUCTO_ESCRITURA=1 ──

  async listSis2000Ramos() {
    this.assertPartnerConfigured();
    return this.partnerBridge.listSis2000Ramos();
  }

  async crearSis2000Producto(body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    if (!productoEscrituraHabilitada()) {
      throw new ForbiddenException(
        'Crear productos en Sis2000 está desactivado en este servidor (bandera SIS2000_PRODUCTO_ESCRITURA del builder).',
      );
    }
    const payload = aCrearProducto(body);
    const cproducto = String(payload.cproducto ?? '');
    if (!cproducto || /\s/.test(cproducto)) {
      throw new BadRequestException('El código del producto es obligatorio y no puede tener espacios.');
    }
    if (!(Number(payload.cramo) > 0)) throw new BadRequestException('Elige el ramo del producto.');
    if (!payload.xdescripcion_l) throw new BadRequestException('El nombre del producto es obligatorio.');
    const data = await this.historial.escribirProducto(
      cproducto,
      () => this.partnerBridge.crearSis2000Producto(payload),
      payload,
      ctx,
    );
    const advertencias: string[] = Array.isArray(data.advertencias) ? (data.advertencias as unknown[]).map(String) : [];
    return {
      ok: true,
      cproducto: String(data.cproducto ?? cproducto).trim(),
      cramo: Number(payload.cramo),
      message: String(data.message ?? '').trim() || 'Producto creado.',
      advertencias,
    };
  }

  // ── Tipo de emisión «Cobro por días» (prima diaria × días); solo con SIS2000_PLAN_COBRO_DIAS=1 ──

  private assertCobroDias() {
    this.assertPartnerConfigured();
    if (!cobroDiasHabilitado()) {
      throw new ForbiddenException(
        'El cobro por días está desactivado en este servidor (bandera SIS2000_PLAN_COBRO_DIAS del builder).',
      );
    }
  }

  async leerSis2000CobroDias(id: string) {
    this.assertCobroDias();
    const { cramo, cplan } = partirPlanId(id);
    return { data: await this.partnerBridge.leerSis2000CobroDias(cramo, cplan) };
  }

  async guardarSis2000CobroDias(id: string, body: Record<string, unknown>) {
    this.assertCobroDias();
    const { cramo, cplan } = partirPlanId(id);
    return { data: await this.partnerBridge.guardarSis2000CobroDias(cramo, cplan, body) };
  }

  async cotizarSis2000CobroDias(id: string, body: Record<string, unknown>) {
    this.assertCobroDias();
    const { cramo, cplan } = partirPlanId(id);
    return this.partnerBridge.cotizarSis2000CobroDias(cramo, cplan, body);
  }

  /** Plan completo tal como está en Sis2000 (filas, forma de PlanDto y advertencias). */
  async leerSis2000Plan(id: string) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    const plan = await this.partnerBridge.leerSis2000Plan(cramo, cplan);
    if (!plan) throw new NotFoundException(`No existe el plan ${cplan} en el ramo ${cramo}.`);
    return plan;
  }

  // ── Proveedores del plan (maplprov_per): por plan, aplica a todas sus coberturas ──

  async listSis2000Proveedores(q = '') {
    this.assertPartnerConfigured();
    return this.partnerBridge.listSis2000Proveedores(q);
  }

  async buscarSis2000Clientes(rif: string) {
    return this.partnerBridge.buscarSis2000Clientes(rif);
  }

  async listSis2000TiposServicio() {
    return this.partnerBridge.listSis2000TiposServicio();
  }

  async crearSis2000Cliente(body: Record<string, unknown>) {
    return this.partnerBridge.crearSis2000Cliente(body);
  }

  async listSis2000Estados() {
    return this.partnerBridge.listSis2000Estados();
  }

  async listSis2000Ciudades(cestado: number) {
    return this.partnerBridge.listSis2000Ciudades(cestado);
  }

  async crearSis2000ProveedorCatalogo(body: Record<string, unknown>) {
    return this.partnerBridge.crearSis2000ProveedorCatalogo(body);
  }

  async listSis2000PlanProveedores(id: string) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.partnerBridge.listSis2000PlanProveedores(cramo, cplan);
  }

  async agregarSis2000ProveedorPlan(id: string, body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.historial.agregarProveedorPlan(cramo, cplan, body, ctx);
  }

  async editarSis2000ProveedorPlan(id: string, body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.historial.editarProveedorPlan(cramo, cplan, body, ctx);
  }

  async bajaSis2000ProveedorPlan(id: string, body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.historial.bajaProveedorPlan(cramo, cplan, body, ctx);
  }

  // ── Configurador fase 1 (CONTRATO-CONFIGURADOR-AUTO): proxies 1:1; escrituras con respaldo previo ──

  /** { cramo, xdescripcion_l, familia, secciones }: las secciones de la ficha del plan salen de aquí. */
  async leerSis2000Ramo(cramo: string, cplan?: string) {
    this.assertPartnerConfigured();
    return this.partnerBridge.leerSis2000Ramo(this.ramoValido(cramo), cplan);
  }

  async editarSis2000DetalleTarifa(
    cramo: string,
    ccobertura: string,
    ctarifa: string,
    fdesde: string,
    body: Record<string, unknown>,
    ctx?: ContextoCambio,
  ) {
    this.assertPartnerConfigured();
    return this.historial.editarDetalleTarifa(this.ramoValido(cramo), ccobertura, ctarifa, fdesde, body, ctx);
  }

  async editarSis2000DeducibleCoberturaPlan(id: string, ccobertura: string, body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.historial.editarDeducibleCoberturaPlan(cramo, cplan, ccobertura, body, ctx);
  }

  async listarSis2000Comisiones(id: string) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.partnerBridge.listarSis2000Comisiones(cramo, cplan);
  }

  async agregarSis2000Comision(id: string, body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.historial.agregarComision(cramo, cplan, body, ctx);
  }

  async bajaSis2000Comision(id: string, body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.historial.bajaComision(cramo, cplan, body, ctx);
  }

  async listarSis2000AutoTipos(cramo: string) {
    this.assertPartnerConfigured();
    return this.partnerBridge.listarSis2000AutoTipos(this.ramoValido(cramo));
  }

  async listarSis2000AutoUsos(cramo: string) {
    this.assertPartnerConfigured();
    return this.partnerBridge.listarSis2000AutoUsos(this.ramoValido(cramo));
  }

  async leerSis2000TiposUso(cramo: string) {
    this.assertPartnerConfigured();
    return this.partnerBridge.leerSis2000TiposUso(this.ramoValido(cramo));
  }

  async guardarSis2000TipoUso(cramo: string, ctipo: string, ccategotr: string, body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    return this.historial.guardarTipoUso(this.ramoValido(cramo), ctipo, ccategotr, body, ctx);
  }

  async listarSis2000TarifasExceso() {
    this.assertPartnerConfigured();
    return this.partnerBridge.listarSis2000TarifasExceso();
  }

  async crearSis2000TarifaExceso(body: Record<string, unknown>) {
    this.assertPartnerConfigured();
    return this.partnerBridge.crearSis2000TarifaExceso(body);
  }

  async editarSis2000TarifaExceso(codigo: string, body: Record<string, unknown>) {
    this.assertPartnerConfigured();
    return this.partnerBridge.editarSis2000TarifaExceso(this.codigoTarifaExceso(codigo), body);
  }

  async estadoSis2000TarifaExceso(codigo: string, activo: unknown) {
    this.assertPartnerConfigured();
    if (typeof activo !== 'boolean') throw new BadRequestException('activo debe ser true o false.');
    return this.partnerBridge.estadoSis2000TarifaExceso(this.codigoTarifaExceso(codigo), activo);
  }

  private codigoTarifaExceso(codigo: string): number {
    const n = Number(codigo);
    if (!/^d{1,10}$/.test(String(codigo).trim()) || !(n >= 1 && n <= 2147483647)) {
      throw new BadRequestException('El código de la tarifa de exceso no es válido.');
    }
    return n;
  }

  async listarSis2000TasasAntiguedad(id: string) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.partnerBridge.listarSis2000TasasAntiguedad(cramo, cplan);
  }

  async guardarSis2000TasasAntiguedad(
    id: string,
    ccober: string,
    ctarifa: string,
    body: Record<string, unknown>,
    ctx?: ContextoCambio,
  ) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.historial.guardarTasasAntiguedad(cramo, cplan, ccober, ctarifa, body, ctx);
  }

  async revisarSis2000Plan(id: string) {
    this.assertPartnerConfigured();
    const { cramo, cplan } = partirPlanId(id);
    return this.partnerBridge.revisarSis2000Plan(cramo, cplan);
  }

  private ramoValido(cramo: string): number {
    const n = Number(cramo);
    if (!Number.isInteger(n) || n <= 0) throw new BadRequestException('El ramo debe ser un número entero mayor que 0.');
    return n;
  }

  // ── Tablas de tasas por edad (mapltabedad): sin historial del configurador; nest-api registra el reemplazo ──

  async buscarSis2000TablasEdad(q = '') {
    this.assertPartnerConfigured();
    return this.partnerBridge.buscarSis2000TablasEdad(q);
  }

  async listSis2000Parentescos() {
    this.assertPartnerConfigured();
    return this.partnerBridge.listSis2000Parentescos();
  }

  async leerSis2000TablaEdad(codigo: string) {
    this.assertPartnerConfigured();
    return this.partnerBridge.leerSis2000TablaEdad(codigo);
  }

  async crearSis2000TablaEdad(body: Record<string, unknown>) {
    this.assertPartnerConfigured();
    return this.partnerBridge.crearSis2000TablaEdad(body);
  }

  async reemplazarSis2000TramosEdad(codigo: string, body: Record<string, unknown>) {
    this.assertPartnerConfigured();
    return this.partnerBridge.reemplazarSis2000TramosEdad(codigo, body);
  }

  async listSis2000CatalogMonedas() {
    this.assertPartnerConfigured();
    return this.partnerBridge.listCatalogMonedas();
  }

  async listSis2000CatalogRamosInternos() {
    this.assertPartnerConfigured();
    return this.partnerBridge.listCatalogRamosInternos();
  }

  async listSis2000CatalogCoberturasInternas() {
    this.assertPartnerConfigured();
    return this.partnerBridge.listCatalogCoberturasInternas();
  }

  async listSis2000CatalogTarifasInternas() {
    this.assertPartnerConfigured();
    return this.partnerBridge.listCatalogTarifasInternas();
  }

  async listSis2000CatalogContratosReaseguro() {
    this.assertPartnerConfigured();
    return this.partnerBridge.listCatalogContratosReaseguro();
  }

  async listSis2000CatalogRamosReaseguro() {
    this.assertPartnerConfigured();
    return this.partnerBridge.listCatalogRamosReaseguro();
  }

  async getSis2000CoberturasDefinicion() {
    this.assertPartnerConfigured();
    return this.partnerBridge.getSis2000CoberturasDefinicion();
  }

  async listSis2000CoberturasByRamo(cramo: string) {
    this.assertPartnerConfigured();
    return this.partnerBridge.listSis2000CoberturasByRamo(cramo);
  }

  async getSis2000Cobertura(cramo: string, ccobertura: string) {
    this.assertPartnerConfigured();
    return this.partnerBridge.getSis2000Cobertura(cramo, ccobertura);
  }

  async createSis2000Cobertura(body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    return this.historial.crearCobertura(body, ctx);
  }

  async updateSis2000Cobertura(
    cramo: string,
    ccobertura: string,
    body: Record<string, unknown>,
    ctx?: ContextoCambio,
  ) {
    this.assertPartnerConfigured();
    return this.historial.editarCobertura(Number(cramo), ccobertura, body, ctx);
  }

  async getSis2000TarifasDefinicion() {
    this.assertPartnerConfigured();
    return this.partnerBridge.getSis2000TarifasDefinicion();
  }

  async getSis2000TarifasDetalleDefinicion() {
    this.assertPartnerConfigured();
    return this.partnerBridge.getSis2000TarifasDetalleDefinicion();
  }

  async listSis2000TarifasByRamoCobertura(cramo: string, ccobertura: string) {
    this.assertPartnerConfigured();
    return this.partnerBridge.listSis2000TarifasByRamoCobertura(
      cramo,
      ccobertura,
    );
  }

  async listSis2000TarifaDetalleHistorico(
    cramo: string,
    ccobertura: string,
    ctarifa: string,
  ) {
    this.assertPartnerConfigured();
    return this.partnerBridge.listSis2000TarifaDetalleHistorico(
      cramo,
      ccobertura,
      ctarifa,
    );
  }

  async createSis2000Tarifa(body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    return this.historial.crearTarifa(body, ctx);
  }

  async createSis2000TarifaDetalle(body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    return this.historial.crearDetalleTarifa(body, ctx);
  }

  async updateSis2000Tarifa(
    cramo: string,
    ccobertura: string,
    ctarifa: string,
    body: Record<string, unknown>,
    ctx?: ContextoCambio,
  ) {
    this.assertPartnerConfigured();
    return this.historial.editarTarifa(Number(cramo), ccobertura, ctarifa, body, ctx);
  }

  async listSis2000MasterPlans() {
    this.assertPartnerConfigured();
    return this.partnerBridge.listSis2000MasterPlans();
  }

  async createSis2000MasterPlan(body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    return this.historial.crearPlan(body, ctx);
  }

  async updateSis2000MasterPlan(id: string, body: Record<string, unknown>, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    return this.historial.editarPlan(id, body, ctx);
  }

  async deleteSis2000MasterPlan(id: string, ctx?: ContextoCambio) {
    this.assertPartnerConfigured();
    await this.historial.eliminarPlan(id, ctx);
    return { ok: true };
  }

  async listSis2000PlanFrecuencias(cplan: string, cramo?: number) {
    this.assertPartnerConfigured();
    return this.partnerBridge.listPlanFrecuencias(cplan, cramo);
  }

  /**
   * Cotización de prueba: nest-api POST configurador/planes/:cramo/:cplan/cotizar (spCalculoPer en personas,
   * spCalculoRiesgoGeneral en cosas) con la tasa de mamonedas. Devuelve las filas por cobertura.
   */
  async cotizarSis2000Plan(
    cramo: number,
    cplan: string,
    opciones: { ifrecuencia?: string; cparen?: number; nedad?: number; msumaaseg?: number } = {},
  ) {
    this.assertPartnerConfigured();
    return this.partnerBridge.cotizarPlanConfigurador(cramo, cplan.trim(), { ...opciones, ifrecuencia: opciones.ifrecuencia || 'A' });
  }

  private assertPartnerConfigured() {
    if (!this.partnerBridge.isConfigured()) {
      throw new ServiceUnavailableException(
        'NEST_API_KEY no configurado. Use una key nest-api con scope partner:products.',
      );
    }
  }

  private buildCorePayload(
    product: Prisma.ProductGetPayload<{
      include: {
        coverages: true;
        productPlans: true;
        actuarialData: true;
        sisipConfig: true;
      };
    }>,
    coreRamoCode: string,
  ) {
    return {
      coreRamoCode,
      commercialName: product.commercialName,
      internalCode: product.internalCode,
      branch: product.branch,
      subBranchCode: product.subBranchCode,
      subBranchName: product.subBranchName,
      currency: product.currency,
      emissionType: product.emissionType,
      renewalFrequency: product.renewalFrequency,
      renewalType: product.renewalType,
      catalogVisible: product.catalogVisible,
      coverages: product.coverages.map((c) => ({
        code: c.coberturaInternaCode ?? c.accountingCode,
        name: c.name,
        isBasicMandatory: c.isBasicMandatory,
        insuredSumFixed: c.insuredSumFixed ? Number(c.insuredSumFixed) : null,
        premiumCalculationType: c.premiumCalculationType,
        tariffPremium: c.tariffPremium ? Number(c.tariffPremium) : null,
        tariffRate: c.tariffRate ? Number(c.tariffRate) : null,
        subLimitPercent: c.subLimitPercent ? Number(c.subLimitPercent) : null,
        accountingCode: c.accountingCode,
        dependsOnCoverageName: c.dependsOnCoverageName,
      })),
      plans: product.productPlans.map((p) => ({
        name: p.name,
        priceFactor: Number(p.priceFactor),
        isRecommended: p.isRecommended,
        coverageIds: p.coverageIds,
      })),
      actuarial: product.actuarialData
        ? {
            commercialPremium: Number(product.actuarialData.commercialPremium),
            commissions: Number(product.actuarialData.commissions),
          }
        : null,
      sisip: product.sisipConfig,
    };
  }

  private coveragesFromPayload(payload: Record<string, unknown>) {
    const list = payload.coverages;
    if (!Array.isArray(list) || list.length === 0) {
      return [
        {
          name: 'Cobertura importada',
          isBasicMandatory: true,
          premiumCalculationType: 'PRIMA_FIJA' as const,
          sortOrder: 0,
        },
      ];
    }

    return list.map((raw, index) => {
      const c = raw as Record<string, unknown>;
      return {
        name: String(c.name ?? `Cobertura ${index + 1}`),
        isBasicMandatory: Boolean(c.isBasicMandatory),
        insuredSumFixed:
          c.insuredSumFixed != null ? Number(c.insuredSumFixed) : undefined,
        premiumCalculationType:
          (c.premiumCalculationType as 'PRIMA_FIJA' | 'TASA_PORCENTUAL') ??
          'PRIMA_FIJA',
        tariffPremium:
          c.tariffPremium != null ? Number(c.tariffPremium) : undefined,
        tariffRate: c.tariffRate != null ? Number(c.tariffRate) : undefined,
        subLimitPercent:
          c.subLimitPercent != null ? Number(c.subLimitPercent) : undefined,
        accountingCode:
          typeof c.accountingCode === 'string' ? c.accountingCode : undefined,
        coberturaInternaCode:
          typeof c.code === 'string' ? c.code : undefined,
        dependsOnCoverageName:
          typeof c.dependsOnCoverageName === 'string'
            ? c.dependsOnCoverageName
            : undefined,
        sortOrder: index,
      };
    });
  }

  private async uniqueInternalCode(base: string) {
    let code = base.toUpperCase().replace(/[^A-Z0-9_-]/g, '_').slice(0, 50);
    if (code.length < 2) code = 'CORE_IMPORT';
    let attempt = code;
    let n = 1;
    while (
      await this.prisma.product.findUnique({ where: { internalCode: attempt } })
    ) {
      attempt = `${code}_${n++}`.slice(0, 50);
    }
    return attempt;
  }

  private slugCode(name: string, branch: ProductBranch) {
    const base = name
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    return `${branch.slice(0, 3)}-${base || 'COV'}`.slice(0, 30);
  }

  private async ensureCatalogSeed() {
    const subCount = await this.prisma.coreSubBranch.count();
    if (subCount === 0) {
      for (const row of DEFAULT_SUB_BRANCHES) {
        const ramo = BRANCH_CORE_RAMO[row.branch];
        await this.prisma.coreSubBranch.create({
          data: {
            branch: row.branch,
            coreRamoCode: ramo.code,
            code: row.code,
            name: row.name,
          },
        });
      }
    }

    const covCount = await this.prisma.coreCoverageCatalog.count();
    if (covCount === 0) {
      for (const row of DEFAULT_CORE_COVERAGES) {
        await this.prisma.coreCoverageCatalog.create({
          data: {
            branch: row.branch,
            subBranchCode: row.subBranchCode ?? null,
            code: row.code,
            name: row.name,
            accountingCode: row.accountingCode ?? null,
          },
        });
      }
    }
  }

  private coreHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.coreApiKey) headers['x-api-key'] = this.coreApiKey;
    return headers;
  }

  private async fetchRemoteSubBranches(branch: ProductBranch) {
    if (!this.coreApiUrl) return null;
    const ramo = BRANCH_CORE_RAMO[branch];
    const res = await fetch(
      `${this.coreApiUrl}/catalog/subramos?cramo=${encodeURIComponent(ramo.code)}`,
      { headers: this.coreHeaders() },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{
      code: string;
      name: string;
      coreRamoCode?: string;
    }>;
    return data.map((row) => ({
      code: row.code,
      name: row.name,
      coreRamoCode: row.coreRamoCode ?? ramo.code,
      branch,
    }));
  }

  private async fetchRemoteCoverages(
    branch: ProductBranch,
    subBranchCode?: string,
  ) {
    if (!this.coreApiUrl) return null;
    const ramo = BRANCH_CORE_RAMO[branch];
    const qs = new URLSearchParams({ cramo: ramo.code });
    if (subBranchCode) qs.set('subramo', subBranchCode);
    const res = await fetch(`${this.coreApiUrl}/catalog/coverages?${qs}`, {
      headers: this.coreHeaders(),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{
      code: string;
      name: string;
      accountingCode?: string;
      subBranchCode?: string;
    }>;
    return data.map((row) => ({
      code: row.code,
      name: row.name,
      accountingCode: row.accountingCode ?? null,
      subBranchCode: row.subBranchCode ?? subBranchCode ?? null,
      branch,
      source: 'CORE',
    }));
  }

  private async pushCoverageToRemote(body: Record<string, unknown>) {
    const res = await fetch(`${this.coreApiUrl}/catalog/coverages`, {
      method: 'POST',
      headers: this.coreHeaders(),
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`CORE catalog/coverages HTTP ${res.status}`);
    }
  }

  private async fetchRemoteProducts(branch?: ProductBranch) {
    if (!this.coreApiUrl) return null;
    const qs = branch
      ? `?branch=${encodeURIComponent(branch)}`
      : '';
    const res = await fetch(`${this.coreApiUrl}/products${qs}`, {
      headers: this.coreHeaders(),
    });
    if (!res.ok) return null;
    return (await res.json()) as Array<Record<string, unknown>>;
  }

  private async fetchRemoteProduct(coreCode: string) {
    const res = await fetch(
      `${this.coreApiUrl}/products/${encodeURIComponent(coreCode)}`,
      { headers: this.coreHeaders() },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    return {
      branch: String(data.branch ?? 'PATRIMONIAL') as ProductBranch,
      subBranchCode:
        typeof data.subBranchCode === 'string' ? data.subBranchCode : undefined,
      commercialName: String(data.commercialName ?? coreCode),
      internalCode: String(data.internalCode ?? coreCode),
      payload: data.payload ?? data,
    };
  }

  private async pushProductToRemote(
    coreCode: string,
    payload: Record<string, unknown>,
  ) {
    const res = await fetch(`${this.coreApiUrl}/products`, {
      method: 'POST',
      headers: this.coreHeaders(),
      body: JSON.stringify({ coreCode, ...payload }),
    });
    if (!res.ok) {
      throw new Error(`CORE products HTTP ${res.status}`);
    }
  }
}
