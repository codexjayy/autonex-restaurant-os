import {
  applyTenantQueryGuard as applySharedTenantQueryGuard,
  createTenantScopedExtension as createSharedTenantScopedExtension,
  Prisma,
  PrismaClient,
  TENANT_SCOPED_MODELS,
  type TenantQueryParams as SharedTenantQueryParams,
} from '@autonex/database';
import { ForbiddenException, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode } from '@autonex/shared';
import { TenantContextService } from '../context/tenant-context.service';
import { isValidUuid } from '../security/crypto.util';

export { TENANT_SCOPED_MODELS };

export type TenantQueryParams = Omit<SharedTenantQueryParams, 'createError'>;

function forbiddenFactory(code: string, message: string): ForbiddenException {
  return new ForbiddenException({ code, message });
}

export async function applyTenantQueryGuard(params: TenantQueryParams): Promise<unknown> {
  return applySharedTenantQueryGuard({
    ...params,
    createError: forbiddenFactory,
  });
}

export function createTenantScopedExtension(tenantId: string) {
  if (!isValidUuid(tenantId)) {
    throw new ForbiddenException({
      code: ErrorCode.TENANT_CONTEXT_MISSING,
      message: 'Valid tenantId UUID is required for tenant-scoped queries',
    });
  }

  return createSharedTenantScopedExtension(tenantId, forbiddenFactory);
}

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  public readonly appClient: PrismaClient;
  public readonly adminClient: PrismaClient;

  constructor(
    configService: ConfigService,
    private readonly tenantContext: TenantContextService,
  ) {
    const appUrl = configService.get<string>('DATABASE_URL');
    const adminUrl = configService.get<string>('DATABASE_ADMIN_URL') ?? appUrl;

    this.appClient = new PrismaClient({ datasources: { db: { url: appUrl } } });
    this.adminClient = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  }

  async onModuleInit(): Promise<void> {
    if (process.env.SKIP_DB_CONNECT === 'true') return;
    await this.appClient.$connect();
    await this.adminClient.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.appClient.$disconnect();
    await this.adminClient.$disconnect();
  }

  // Delegating getters for direct model access on appClient
  get inventoryCategory() {
    return this.appClient.inventoryCategory;
  }
  get inventoryItem() {
    return this.appClient.inventoryItem;
  }
  get outletStock() {
    return this.appClient.outletStock;
  }
  get stockMovement() {
    return this.appClient.stockMovement;
  }
  get stockTransfer() {
    return this.appClient.stockTransfer;
  }
  get stockTransferItem() {
    return this.appClient.stockTransferItem;
  }
  get recipe() {
    return this.appClient.recipe;
  }
  get recipeItem() {
    return this.appClient.recipeItem;
  }
  get recipeHistory() {
    return this.appClient.recipeHistory;
  }
  get orderStockDeduction() {
    return this.appClient.orderStockDeduction;
  }
  get outlet() {
    return this.appClient.outlet;
  }
  get membership() {
    return this.appClient.membership;
  }
  get user() {
    return this.appClient.user;
  }
  get tenant() {
    return this.appClient.tenant;
  }
  get order() {
    return this.appClient.order;
  }
  get orderItem() {
    return this.appClient.orderItem;
  }
  get menuItem() {
    return this.appClient.menuItem;
  }
  get category() {
    return this.appClient.category;
  }
  get serviceRequest() {
    return this.appClient.serviceRequest;
  }
  get outletSettings() {
    return this.appClient.outletSettings;
  }
  get bill() {
    return this.appClient.bill;
  }
  get billLine() {
    return this.appClient.billLine;
  }
  get restaurantTable() {
    return this.appClient.restaurantTable;
  }
  get diningSession() {
    return this.appClient.diningSession;
  }
  get auditLog() {
    return this.appClient.auditLog;
  }
  get outboxEvent() {
    return this.appClient.outboxEvent;
  }
  get dailyTokenSequence() {
    return this.appClient.dailyTokenSequence;
  }
  get managerApproval() {
    return this.appClient.managerApproval;
  }
  get foodWasteLog() {
    return this.appClient.foodWasteLog;
  }
  get printerDevice() {
    return this.appClient.printerDevice;
  }
  get channelIntegration() {
    return this.appClient.channelIntegration;
  }
  get communicationConfig() {
    return this.appClient.communicationConfig;
  }
  get communicationLog() {
    return this.appClient.communicationLog;
  }
  get customerConsent() {
    return this.appClient.customerConsent;
  }
  get customer() {
    return this.appClient.customer;
  }
  get reservation() {
    return this.appClient.reservation;
  }
  get waitlistEntry() {
    return this.appClient.waitlistEntry;
  }
  get centralKitchenIndent() {
    return this.appClient.centralKitchenIndent;
  }
  get centralKitchenIndentItem() {
    return this.appClient.centralKitchenIndentItem;
  }
  get productionBatch() {
    return this.appClient.productionBatch;
  }
  get outletMenuOverride() {
    return this.appClient.outletMenuOverride;
  }
  get franchiseSettlement() {
    return this.appClient.franchiseSettlement;
  }
  get subscription() {
    return this.appClient.subscription;
  }
  get plan() {
    return this.appClient.plan;
  }

  get $transaction() {
    return this.appClient.$transaction.bind(this.appClient);
  }
  get $executeRaw() {
    return this.appClient.$executeRaw.bind(this.appClient);
  }
  get $queryRaw() {
    return this.appClient.$queryRaw.bind(this.appClient);
  }

  /**
   * Executes work inside a PostgreSQL transaction with BOTH:
   * 1. Layer 2 DB RLS (`SET LOCAL app.current_tenant_id = '<uuid>'`)
   * 2. Layer 1 Prisma `$extends` tenant filter & cross-tenant write rejection
   */
  async runInTenantTx<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    explicitTenantId?: string,
  ): Promise<T> {
    const tenantId = explicitTenantId ?? this.tenantContext.getTenantIdOrThrow();
    if (!isValidUuid(tenantId)) {
      throw new ForbiddenException({
        code: ErrorCode.TENANT_CONTEXT_MISSING,
        message: 'Invalid or missing tenantId in tenant context',
      });
    }

    const scopedClient = this.appClient.$extends(
      createTenantScopedExtension(tenantId),
    ) as unknown as PrismaClient;

    return scopedClient.$transaction(async (scopedTx) => {
      await scopedTx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      return fn(scopedTx as unknown as Prisma.TransactionClient);
    });
  }

  /**
   * Audited system/admin helper for Super Admin routes and pre-tenant auth lookup.
   */
  async runAsSystemAdmin<T>(fn: (adminDb: PrismaClient) => Promise<T>): Promise<T> {
    return fn(this.adminClient);
  }
}
