import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { ErrorCode, StaffRole, TableStatus, TenantStatus } from '@autonex/shared';
import { TenantContextService } from '../src/common/context/tenant-context.service';
import { AuthenticatedPrincipal } from '../src/common/decorators/current-user.decorator';
import { PrismaService } from '../src/common/prisma/prisma.service';
import {
  decryptQrToken,
  encryptQrToken,
  generateQrToken,
  sha256Hex,
} from '../src/common/security/crypto.util';
import { AssignWaiterDto, UpdateTableDto } from '../src/modules/tables/dto/table.dto';
import { QrPdfService } from '../src/modules/tables/qr-pdf.service';
import { TablesService } from '../src/modules/tables/tables.service';

describe('Table QR Security, Resolution & Bulk PDF (Phase 2)', () => {
  const secret = 'test_qr_signing_secret_min_32_characters_long_003';
  const appUrl = 'http://localhost:3000';
  const principal: AuthenticatedPrincipal = {
    userId: '11111111-1111-4111-8111-111111111111',
    tenantId: '22222222-2222-4222-8222-222222222222',
    outletId: '33333333-3333-4333-8333-333333333333',
    role: StaffRole.OWNER,
    isSuperAdmin: false,
    tenantStatus: TenantStatus.ACTIVE,
  };

  function createTablesHarness() {
    let createdQrData: Record<string, unknown> | null = null;
    const mockTx = {
      restaurantTable: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      tableQrToken: {
        create: jest.fn(async (args: { data: Record<string, unknown> }) => {
          createdQrData = args.data;
          return {
            id: 'qr-id-1',
            createdAt: new Date(),
            ...args.data,
          };
        }),
        aggregate: jest.fn(async () => ({ _max: { qrVersion: 1 } })),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      outlet: {
        findFirst: jest.fn(async () => ({ id: principal.outletId, name: 'Gujju Spice Kitchen' })),
      },
      category: {
        findMany: jest.fn(),
      },
      diningSession: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      auditLog: {
        create: jest.fn(async () => ({})),
      },
    };

    const mockPrisma = {
      runInTenantTx: jest.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx)),
      appClient: {
        $queryRaw: jest.fn(),
      },
    } as unknown as PrismaService;

    const mockConfig = {
      get: jest.fn((key: string) => {
        if (key === 'QR_SIGNING_SECRET') return secret;
        if (key === 'APP_URL') return appUrl;
        return undefined;
      }),
    } as unknown as ConfigService;

    const mockContext = {
      get: jest.fn(() => ({ ipAddress: '127.0.0.1' })),
    } as unknown as TenantContextService;

    const qrPdfService = new QrPdfService();
    const tablesService = new TablesService(mockPrisma, mockConfig, mockContext, qrPdfService);

    return {
      tablesService,
      qrPdfService,
      mockTx,
      mockPrisma,
      getCreatedQrData: () => createdQrData,
    };
  }

  it('generates cryptographically random opaque QR tokens with AES-256-GCM encryption', () => {
    const tokens = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      const token = generateQrToken();
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      tokens.add(token);
    }
    expect(tokens.size).toBe(100);

    const sampleToken = generateQrToken();
    const enc1 = encryptQrToken(sampleToken, secret);
    const enc2 = encryptQrToken(sampleToken, secret);

    // Random IV ensures repeated encryption never produces identical ciphertext
    expect(enc1).not.toBe(enc2);
    expect(decryptQrToken(enc1, secret)).toBe(sampleToken);
    expect(decryptQrToken(enc2, secret)).toBe(sampleToken);

    // Wrong secret or tampered tag must fail authentication
    expect(() => decryptQrToken(enc1, 'wrong_secret_min_32_characters_long_999')).toThrow();
  });

  it('creates table with URL-only opaque token hash & zero menu data inside QR payload', async () => {
    const { tablesService, mockTx, getCreatedQrData } = createTablesHarness();
    mockTx.restaurantTable.create.mockResolvedValue({
      id: 'table-id-1',
      tableNumber: 'T1',
      label: 'Window',
      capacity: 4,
      status: 'AVAILABLE',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const created = await tablesService.createTable(principal, {
      tableNumber: 'T1',
      label: 'Window',
      capacity: 4,
    });

    expect(created.activeQr).not.toBeNull();
    const qrUrl = created.activeQr!.qrUrl;
    expect(qrUrl.startsWith(`${appUrl}/t/`)).toBe(true);

    // Extract token and verify QR URL contains NO table number, tenant id, or menu data
    const rawToken = qrUrl.slice(`${appUrl}/t/`.length);
    expect(rawToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(rawToken).not.toBe('T1');
    expect(rawToken).not.toContain(principal.tenantId!);

    const qrData = getCreatedQrData() as { tokenHash: string; tokenEnc: string; qrVersion: number };
    expect(qrData.qrVersion).toBe(1);
    expect(qrData.tokenHash).toBe(sha256Hex(rawToken));
    expect(qrData.tokenEnc).not.toContain(rawToken);
    expect(decryptQrToken(qrData.tokenEnc, secret)).toBe(rawToken);
  });

  it('rejects duplicate table numbers cleanly with ConflictException', async () => {
    const { tablesService, mockTx } = createTablesHarness();
    mockTx.restaurantTable.create.mockRejectedValue({ code: 'P2002' });

    await expect(tablesService.createTable(principal, { tableNumber: 'T1' })).rejects.toThrow(
      ConflictException,
    );
  });

  it('blocks deleting a table that has an active session or historical dining records', async () => {
    const { tablesService, mockTx } = createTablesHarness();
    mockTx.restaurantTable.findFirst.mockResolvedValue({
      id: 'table-id-1',
      tableNumber: 'T1',
    });
    mockTx.diningSession.findFirst.mockResolvedValueOnce({ id: 'session-1' });

    await expect(tablesService.deleteTable(principal, 'table-id-1')).rejects.toThrow(
      ConflictException,
    );

    mockTx.diningSession.findFirst.mockResolvedValueOnce(null);
    mockTx.restaurantTable.delete.mockRejectedValueOnce({ code: 'P2003' });
    await expect(tablesService.deleteTable(principal, 'table-id-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('rotates QR token by revoking previous tokens and bumping qrVersion', async () => {
    const { tablesService, mockTx, getCreatedQrData } = createTablesHarness();
    const oldToken = generateQrToken();

    mockTx.restaurantTable.findFirst.mockResolvedValue({
      id: 'table-id-1',
      tableNumber: 'T1',
      label: null,
      capacity: 4,
      status: 'AVAILABLE',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockTx.tableQrToken.aggregate.mockResolvedValue({ _max: { qrVersion: 2 } });

    const rotated = await tablesService.rotateQrToken(principal, 'table-id-1');

    expect(mockTx.tableQrToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tableId: 'table-id-1', isActive: true, revokedAt: null },
        data: expect.objectContaining({ isActive: false }),
      }),
    );

    const qrData = getCreatedQrData() as { tokenHash: string; qrVersion: number };
    expect(qrData.qrVersion).toBe(3);
    expect(qrData.tokenHash).not.toBe(sha256Hex(oldToken));
    expect(rotated.activeQr?.qrVersion).toBe(3);
  });

  it('rejects malformed or revoked tokens cleanly on public resolution', async () => {
    const { tablesService, mockPrisma } = createTablesHarness();

    // Malformed token fails immediately without DB query
    await expect(tablesService.resolvePublicQr('bad')).rejects.toThrow(NotFoundException);
    expect(mockPrisma.appClient.$queryRaw).not.toHaveBeenCalled();

    // Valid-looking token revoked or unknown triggers INVALID_QR_TOKEN
    (mockPrisma.appClient.$queryRaw as jest.Mock).mockResolvedValueOnce([]);
    try {
      await tablesService.resolvePublicQr(generateQrToken());
      fail('Expected NotFoundException');
    } catch (err) {
      expect(err).toBeInstanceOf(NotFoundException);
      expect((err as NotFoundException).getResponse()).toMatchObject({
        code: ErrorCode.INVALID_QR_TOKEN,
      });
    }
  });

  it('QR resolution reflects menu & price updates without regenerating QR and never creates a dining session', async () => {
    const { tablesService, mockPrisma, mockTx } = createTablesHarness();
    const permanentToken = generateQrToken();

    (mockPrisma.appClient.$queryRaw as jest.Mock).mockResolvedValue([
      {
        tenant_id: principal.tenantId,
        tenant_name: 'Gujju Spice',
        tenant_status: 'ACTIVE',
        outlet_id: principal.outletId,
        outlet_name: 'Gujju Spice Kitchen',
        outlet_address: 'C.G. Road, Ahmedabad',
        outlet_logo_url: null,
        table_id: 'table-id-1',
        table_number: 'T1',
        table_label: 'Window',
        qr_version: 1,
        require_waiter_approval: true,
        table_pin_enabled: false,
      },
    ]);

    mockTx.category.findMany
      .mockResolvedValueOnce([
        {
          id: 'cat-1',
          name: 'Curries',
          sortOrder: 0,
          menuItems: [
            {
              id: 'item-1',
              name: 'Paneer Tikka Masala',
              description: null,
              dietaryType: 'VEG',
              basePricePaise: 24000,
              imageUrl: null,
              inStock: true,
              sortOrder: 0,
              modifierGroups: [],
            },
          ],
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'cat-1',
          name: 'Curries',
          sortOrder: 0,
          menuItems: [
            {
              id: 'item-1',
              name: 'Paneer Tikka Masala',
              description: null,
              dietaryType: 'VEG',
              basePricePaise: 26500, // Price updated without regenerating QR
              imageUrl: null,
              inStock: true,
              sortOrder: 0,
              modifierGroups: [],
            },
          ],
        },
      ]);

    const firstScan = await tablesService.resolvePublicQr(permanentToken);
    const secondScan = await tablesService.resolvePublicQr(permanentToken);

    expect(firstScan.sessionPolicy.sessionCreatedOnScan).toBe(false);
    expect(firstScan.categories[0]?.menuItems[0]?.basePricePaise).toBe(24000);
    expect(secondScan.categories[0]?.menuItems[0]?.basePricePaise).toBe(26500);
    expect(secondScan.table.tableNumber).toBe('T1');
  });

  it('generates valid single-table and multi-page bulk QR PDFs', async () => {
    const { tablesService, mockTx } = createTablesHarness();

    const tables = Array.from({ length: 8 }, (_, idx) => {
      const token = generateQrToken();
      return {
        id: `table-${idx + 1}`,
        tableNumber: `T${idx + 1}`,
        label: idx === 0 ? 'AC Hall' : null,
        qrTokens: [
          {
            qrVersion: 1,
            tokenEnc: encryptQrToken(token, secret),
          },
        ],
      };
    });

    mockTx.restaurantTable.findFirst.mockResolvedValue(tables[0]);
    mockTx.restaurantTable.findMany.mockResolvedValue(tables);

    const singlePdf = await tablesService.getSingleTableQrPdf(principal, 'table-1');
    expect(singlePdf.filename).toBe('ordino-table-T1-qr.pdf');
    expect(singlePdf.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(singlePdf.buffer.length).toBeGreaterThan(1000);

    const bulkPdf = await tablesService.getBulkTableQrPdf(principal);
    expect(bulkPdf.filename).toBe('ordino-all-table-qr-codes.pdf');
    expect(bulkPdf.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(bulkPdf.buffer.length).toBeGreaterThan(singlePdf.buffer.length);
  }, 20000);

  it('persists floorSection & Reserved status, rejects manual BILL_REQUESTED, and blocks status override during open sessions', async () => {
    const { tablesService, mockTx } = createTablesHarness();

    mockTx.restaurantTable.findFirst.mockResolvedValueOnce(null);
    mockTx.restaurantTable.create.mockResolvedValueOnce({
      id: 'table-reserved-1',
      tableNumber: 'R1',
      label: 'VIP Booth',
      floorSection: 'Patio',
      capacity: 6,
      status: TableStatus.RESERVED,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const created = await tablesService.createTable(principal, {
      tableNumber: 'R1',
      label: 'VIP Booth',
      floorSection: 'Patio',
      capacity: 6,
      status: TableStatus.RESERVED,
    });

    expect(created.floorSection).toBe('Patio');
    expect(created.status).toBe(TableStatus.RESERVED);
    expect(mockTx.restaurantTable.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          floorSection: 'Patio',
          status: TableStatus.RESERVED,
        }),
      }),
    );

    await expect(
      tablesService.createTable(principal, {
        tableNumber: 'R2',
        status: TableStatus.BILL_REQUESTED,
      }),
    ).rejects.toThrow(BadRequestException);

    mockTx.restaurantTable.findFirst.mockResolvedValueOnce({
      id: 'table-live-1',
      tableNumber: 'T1',
      floorSection: 'Main Hall',
      capacity: 4,
      status: TableStatus.OCCUPIED,
      isActive: true,
    });
    mockTx.diningSession.findFirst.mockResolvedValueOnce({ id: 'session-live-1' });

    await expect(
      tablesService.updateTable(principal, 'table-live-1', {
        status: TableStatus.AVAILABLE,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects cross-outlet assignedWaiterId in updateTable and validates UUID format in DTOs', async () => {
    const { tablesService, mockTx } = createTablesHarness();
    (mockTx as any).membership = {
      findFirst: jest.fn().mockResolvedValue(null),
    };

    mockTx.restaurantTable.findFirst.mockResolvedValueOnce({
      id: 'table-live-2',
      tableNumber: 'T2',
      floorSection: 'Main',
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: true,
    });

    await expect(
      tablesService.updateTable(principal, 'table-live-2', {
        assignedWaiterId: '99999999-9999-4999-8999-999999999999',
      }),
    ).rejects.toThrow(NotFoundException);

    const badUpdateDto = plainToInstance(UpdateTableDto, { assignedWaiterId: 'not-a-uuid' });
    expect((await validate(badUpdateDto)).length).toBeGreaterThan(0);

    const badAssignDto = plainToInstance(AssignWaiterDto, { waiterMembershipId: 'invalid-id' });
    expect((await validate(badAssignDto)).length).toBeGreaterThan(0);
  });

  it('enforces Plan.maxTables quota on createTable & table reactivation with advisory lock', async () => {
    const { tablesService, mockTx } = createTablesHarness();
    const executeRaw = jest.fn(async () => 1);
    const count = jest.fn(async () => 10);
    const findSubscription = jest.fn(async () => ({
      plan: { maxTables: 10, name: 'Starter' },
    }));

    (mockTx as Record<string, unknown>).$executeRaw = executeRaw;
    (mockTx.restaurantTable as Record<string, unknown>).count = count;
    (mockTx as Record<string, unknown>).subscription = { findUnique: findSubscription };

    // 10/10 active tables used -> createTable (active by default) rejected with ForbiddenException
    mockTx.restaurantTable.findFirst.mockResolvedValueOnce(null);
    await expect(
      tablesService.createTable(principal, {
        tableNumber: 'T11',
        capacity: 4,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(executeRaw).toHaveBeenCalledTimes(1);
    expect(count).toHaveBeenCalledWith({
      where: { tenantId: principal.tenantId, isActive: true },
    });
    expect(mockTx.restaurantTable.create).not.toHaveBeenCalled();

    // Creating an inactive table skips active quota check
    mockTx.restaurantTable.findFirst.mockResolvedValueOnce(null);
    mockTx.restaurantTable.create.mockResolvedValueOnce({
      id: 'table-inactive-11',
      tableNumber: 'T11',
      label: null,
      floorSection: null,
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const inactiveCreated = await tablesService.createTable(principal, {
      tableNumber: 'T11',
      capacity: 4,
      isActive: false,
    });
    expect(inactiveCreated.isActive).toBe(false);

    // Reactivating an inactive table at 10/10 active count is also rejected
    mockTx.restaurantTable.findFirst.mockResolvedValueOnce({
      id: 'table-inactive-11',
      tableNumber: 'T11',
      floorSection: null,
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: false,
    });
    await expect(
      tablesService.updateTable(principal, 'table-inactive-11', {
        isActive: true,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(executeRaw).toHaveBeenCalledTimes(2);

    // When active count drops below limit, createTable succeeds cleanly
    count.mockResolvedValueOnce(9);
    mockTx.restaurantTable.findFirst.mockResolvedValueOnce(null);
    mockTx.restaurantTable.create.mockResolvedValueOnce({
      id: 'table-allowed-10',
      tableNumber: 'T10',
      label: null,
      floorSection: null,
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const allowedCreated = await tablesService.createTable(principal, {
      tableNumber: 'T10',
      capacity: 4,
    });
    expect(allowedCreated.tableNumber).toBe('T10');
    expect(allowedCreated.activeQr?.qrVersion).toBe(1);
  });

  it('revokes active QR tokens and recovers via rotateQrToken with incremented qrVersion', async () => {
    const { tablesService, mockTx } = createTablesHarness();

    mockTx.restaurantTable.findFirst.mockResolvedValueOnce({
      id: 'table-rec-1',
      tableNumber: 'T1',
      label: 'Main',
      floorSection: 'Hall',
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockTx.tableQrToken.updateMany.mockResolvedValueOnce({ count: 1 });

    const revoked = await tablesService.revokeQrToken(principal, 'table-rec-1');
    expect(revoked).toEqual({
      revoked: true,
      tableId: 'table-rec-1',
      revokedCount: 1,
    });

    mockTx.restaurantTable.findFirst.mockResolvedValueOnce({
      id: 'table-rec-1',
      tableNumber: 'T1',
      label: 'Main',
      floorSection: 'Hall',
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockTx.tableQrToken.aggregate.mockResolvedValueOnce({ _max: { qrVersion: 1 } });

    const recovered = await tablesService.rotateQrToken(principal, 'table-rec-1');
    expect(recovered.activeQr?.qrVersion).toBe(2);
    expect(recovered.activeQr?.qrUrl).toContain(`${appUrl}/t/`);
    expect(mockTx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'TABLE_QR_ROTATED',
          afterJson: expect.objectContaining({ qrVersion: 2 }),
        }),
      }),
    );
  });

  it('embeds ORDINO branding and footer text inside bulk QR PDF output', async () => {
    const { qrPdfService } = createTablesHarness();
    const { default: PDFDocument } = await import('pdfkit');
    const renderedTexts: string[] = [];
    const originalText = PDFDocument.prototype.text;
    const textSpy = jest.spyOn(PDFDocument.prototype, 'text').mockImplementation(function (
      this: InstanceType<typeof PDFDocument>,
      ...args: unknown[]
    ) {
      if (typeof args[0] === 'string') {
        renderedTexts.push(args[0]);
      }
      return originalText.apply(this, args as Parameters<typeof originalText>);
    });

    try {
      const pdfBuffer = await qrPdfService.buildBulkTableQrPdf([
        {
          outletName: 'Spice Garden',
          tableNumber: 'T1',
          label: 'Window',
          qrVersion: 3,
          qrUrl: `${appUrl}/t/${generateQrToken()}`,
        },
      ]);

      expect(pdfBuffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(renderedTexts).toContain('ORDINO — Spice Garden • Table QR Print Sheet');
      expect(renderedTexts).toContain('ORDINO — Powered by AutoNex Technologies • QR v3');
    } finally {
      textSpy.mockRestore();
    }
  }, 15000);

  it('initializes exact Table 1..Table 12 with unique QR tokens idempotently and adds only missing tables', async () => {
    const { tablesService, mockTx } = createTablesHarness();
    const storedTables: Array<{ id: string; tableNumber: string; isActive: boolean }> = [];
    const createdQrUrls: string[] = [];

    mockTx.restaurantTable.findMany.mockImplementation(async () => [...storedTables]);
    (mockTx.restaurantTable as Record<string, unknown>).count = jest.fn(
      async () => storedTables.filter((t) => t.isActive).length,
    );
    mockTx.restaurantTable.create.mockImplementation(
      async ({ data }: { data: { tableNumber: string; isActive?: boolean } }) => {
        const rec = {
          id: `tbl-${storedTables.length + 1}`,
          tableNumber: data.tableNumber,
          label: null,
          floorSection: null,
          capacity: 4,
          status: TableStatus.AVAILABLE,
          isActive: data.isActive ?? true,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        storedTables.push({
          id: rec.id,
          tableNumber: rec.tableNumber,
          isActive: rec.isActive,
        });
        return rec;
      },
    );
    mockTx.tableQrToken.create.mockImplementation(
      async (args: { data: Record<string, unknown> }) => {
        const token = decryptQrToken(String(args.data.tokenEnc), secret);
        createdQrUrls.push(`${appUrl}/t/${token}`);
        return {
          id: `qr-${createdQrUrls.length}`,
          createdAt: new Date(),
          ...args.data,
        };
      },
    );

    // Empty outlet -> creates exactly Table 1 .. Table 12
    const first = await tablesService.initializeDefaultTables(principal);
    expect(first.status).toBe('INITIALIZED');
    expect(first.createdCount).toBe(12);
    expect(first.totalCount).toBe(12);
    expect(first.tables.map((t) => t.tableNumber)).toEqual([
      'Table 1',
      'Table 2',
      'Table 3',
      'Table 4',
      'Table 5',
      'Table 6',
      'Table 7',
      'Table 8',
      'Table 9',
      'Table 10',
      'Table 11',
      'Table 12',
    ]);
    expect(new Set(createdQrUrls).size).toBe(12);

    // Repeating initializeDefaultTables is strictly idempotent
    const second = await tablesService.initializeDefaultTables(principal);
    expect(second.status).toBe('ALREADY_COMPLETE');
    expect(second.createdCount).toBe(0);
    expect(second.totalCount).toBe(12);

    // Partial outlet (5 tables exist) -> adds only the 7 missing tables cleanly
    storedTables.length = 0;
    for (let i = 1; i <= 5; i += 1) {
      storedTables.push({ id: `pre-${i}`, tableNumber: `Table ${i}`, isActive: true });
    }
    const partial = await tablesService.initializeDefaultTables(principal);
    expect(partial.status).toBe('INITIALIZED');
    expect(partial.existingCount).toBe(5);
    expect(partial.createdCount).toBe(7);
    expect(partial.totalCount).toBe(12);
    expect(partial.tables.map((t) => t.tableNumber)).toEqual([
      'Table 6',
      'Table 7',
      'Table 8',
      'Table 9',
      'Table 10',
      'Table 11',
      'Table 12',
    ]);

    // Outlet with >12 existing tables -> adds 0 and does not delete extras
    storedTables.push({ id: 'extra-13', tableNumber: 'VIP 1', isActive: true });
    const over = await tablesService.initializeDefaultTables(principal);
    expect(over.status).toBe('EXCEEDS_DEFAULT');
    expect(over.createdCount).toBe(0);
    expect(over.totalCount).toBe(13);
    expect(mockTx.restaurantTable.delete).not.toHaveBeenCalled();
  });

  it('formats "Table N" without double "Table Table N" in single/bulk QR PDF output', async () => {
    const { qrPdfService } = createTablesHarness();
    const { default: PDFDocument } = await import('pdfkit');
    const renderedTexts: string[] = [];
    const originalText = PDFDocument.prototype.text;
    const textSpy = jest.spyOn(PDFDocument.prototype, 'text').mockImplementation(function (
      this: InstanceType<typeof PDFDocument>,
      ...args: unknown[]
    ) {
      if (typeof args[0] === 'string') {
        renderedTexts.push(args[0]);
      }
      return originalText.apply(this, args as Parameters<typeof originalText>);
    });

    try {
      await qrPdfService.buildSingleTableQrPdf({
        outletName: 'Ordino Bistro',
        tableNumber: 'Table 1',
        label: null,
        qrVersion: 1,
        qrUrl: `${appUrl}/t/${generateQrToken()}`,
      });
      expect(renderedTexts).toContain('Table 1');
      expect(renderedTexts).not.toContain('Table Table 1');
    } finally {
      textSpy.mockRestore();
    }
  }, 15000);
});
