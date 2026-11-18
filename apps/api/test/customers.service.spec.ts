import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CouponApplicableType, CouponDiscountType, StaffRole } from '@autonex/shared';
import { AuthenticatedPrincipal } from '../src/common/decorators/current-user.decorator';
import { TenantContextService } from '../src/common/context/tenant-context.service';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { CustomersService } from '../src/modules/customers/customers.service';
import { LoyaltyTransactionType } from '@prisma/client';

describe('Customers & Loyalty Service (Phase 10)', () => {
  let service: CustomersService;

  const mockTenantId = '69af7e31-7e90-46c7-b8a9-78c97e0ebddf';
  const otherTenantId = '11111111-2222-3333-4444-555555555555';
  const mockOutletId = '299e8892-02c1-4a32-97cb-5caeb46e3b2e';
  const mockUserId = '388fcdbe-82b1-4dd1-b645-7495780f7994';

  const ownerPrincipal: AuthenticatedPrincipal = {
    userId: mockUserId,
    tenantId: mockTenantId,
    role: StaffRole.OWNER,
    isSuperAdmin: false,
  };

  const cashierPrincipal: AuthenticatedPrincipal = {
    userId: 'cashier-user-1',
    tenantId: mockTenantId,
    role: StaffRole.CASHIER,
    isSuperAdmin: false,
  };

  // In-memory mock database state
  let customers: any[] = [];
  let loyaltyConfigs: any[] = [];
  let loyaltyLedgers: any[] = [];
  let coupons: any[] = [];
  let couponRedemptions: any[] = [];
  let feedbacks: any[] = [];
  let bills: any[] = [];
  let menuItems: any[] = [];
  let auditLogs: any[] = [];

  const resetMockDb = () => {
    customers = [];
    loyaltyConfigs = [
      {
        id: 'cfg-1',
        tenantId: mockTenantId,
        isEnabled: true,
        pointsPerHundredRupees: 5,
        minOrderValuePaise: 10000, // Rs 100
        redemptionValuePaisePerPoint: 100, // 1 point = Rs 1
        maxRedemptionPercent: 50,
        minPointsToRedeem: 20,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];
    loyaltyLedgers = [];
    coupons = [];
    couponRedemptions = [];
    feedbacks = [];
    bills = [];
    menuItems = [];
    auditLogs = [];
  };

  const mockPrismaService: any = {
    customer: {
      findUnique: jest.fn(async (args: any) => {
        if (args.where?.tenantId_phone) {
          const { tenantId, phone } = args.where.tenantId_phone;
          return customers.find((c) => c.tenantId === tenantId && c.phone === phone) || null;
        }
        if (args.where?.id) {
          return customers.find((c) => c.id === args.where.id) || null;
        }
        return null;
      }),
      findFirst: jest.fn(async (args: any) => {
        return (
          customers.find((c) => {
            if (args.where?.id && c.id !== args.where.id) return false;
            if (args.where?.tenantId && c.tenantId !== args.where.tenantId) return false;
            if (args.where?.phone && c.phone !== args.where.phone) return false;
            return true;
          }) || null
        );
      }),
      findMany: jest.fn(async (args: any) => {
        return customers.filter((c) => {
          if (args.where?.tenantId && c.tenantId !== args.where.tenantId) return false;
          if (args.where?.OR) {
            const term = args.where.OR[0]?.name?.contains?.toLowerCase();
            if (term && !c.name.toLowerCase().includes(term) && !c.phone.includes(term)) {
              return false;
            }
          }
          return true;
        });
      }),
      count: jest.fn(async (args: any) => {
        return customers.filter((c) => {
          if (args.where?.tenantId && c.tenantId !== args.where.tenantId) return false;
          if (args.where?.totalVisits?.gt !== undefined && c.totalVisits <= args.where.totalVisits.gt) return false;
          return true;
        }).length;
      }),
      create: jest.fn(async (args: any) => {
        const cust = {
          id: `cust-${Date.now()}-${Math.random()}`,
          ...args.data,
          loyaltyPointsBalance: args.data.loyaltyPointsBalance ?? 0,
          totalVisits: args.data.totalVisits ?? 0,
          totalSpentPaise: args.data.totalSpentPaise ?? 0n,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        customers.push(cust);
        return cust;
      }),
      update: jest.fn(async (args: any) => {
        const cust = customers.find((c) => c.id === args.where.id);
        if (!cust) throw new NotFoundException('Customer not found');
        if (args.data.loyaltyPointsBalance?.increment !== undefined) {
          cust.loyaltyPointsBalance += args.data.loyaltyPointsBalance.increment;
        } else if (args.data.loyaltyPointsBalance?.decrement !== undefined) {
          cust.loyaltyPointsBalance -= args.data.loyaltyPointsBalance.decrement;
        } else if (typeof args.data.loyaltyPointsBalance === 'number') {
          cust.loyaltyPointsBalance = args.data.loyaltyPointsBalance;
        }
        if (args.data.totalVisits?.increment !== undefined) {
          cust.totalVisits += args.data.totalVisits.increment;
        } else if (args.data.totalVisits?.decrement !== undefined) {
          cust.totalVisits = Math.max(0, cust.totalVisits - args.data.totalVisits.decrement);
        }
        if (args.data.totalSpentPaise?.increment !== undefined) {
          cust.totalSpentPaise = BigInt(cust.totalSpentPaise) + BigInt(args.data.totalSpentPaise.increment);
        } else if (args.data.totalSpentPaise?.decrement !== undefined) {
          cust.totalSpentPaise = BigInt(cust.totalSpentPaise) - BigInt(args.data.totalSpentPaise.decrement);
        }
        const restData = { ...args.data };
        delete restData.loyaltyPointsBalance;
        delete restData.totalVisits;
        delete restData.totalSpentPaise;
        Object.assign(cust, restData, { updatedAt: new Date() });
        return cust;
      }),
    },
    loyaltyProgramConfig: {
      findUnique: jest.fn(async (args: any) => {
        return loyaltyConfigs.find((cfg) => cfg.tenantId === args.where.tenantId) || null;
      }),
      findFirst: jest.fn(async (args: any) => {
        return loyaltyConfigs.find((cfg) => cfg.tenantId === args.where.tenantId) || null;
      }),
      upsert: jest.fn(async (args: any) => {
        let cfg = loyaltyConfigs.find((c) => c.tenantId === args.where.tenantId);
        if (cfg) {
          Object.assign(cfg, args.update, { updatedAt: new Date() });
        } else {
          cfg = {
            id: `cfg-${Date.now()}`,
            ...args.create,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          loyaltyConfigs.push(cfg);
        }
        return cfg;
      }),
    },
    customerLoyaltyLedger: {
      create: jest.fn(async (args: any) => {
        // Enforce uniqueness
        if (args.data.billId && args.data.transactionType) {
          const duplicate = loyaltyLedgers.find(
            (l) =>
              l.tenantId === args.data.tenantId &&
              l.customerId === args.data.customerId &&
              l.billId === args.data.billId &&
              l.transactionType === args.data.transactionType,
          );
          if (duplicate) {
            const err: any = new Error('Unique constraint failed');
            err.code = 'P2002';
            throw err;
          }
        }
        const record = {
          id: `ledg-${Date.now()}-${Math.random()}`,
          ...args.data,
          createdAt: new Date(),
        };
        loyaltyLedgers.push(record);
        return record;
      }),
      findFirst: jest.fn(async (args: any) => {
        return (
          loyaltyLedgers.find((l) => {
            if (args.where?.tenantId && l.tenantId !== args.where.tenantId) return false;
            if (args.where?.customerId && l.customerId !== args.where.customerId) return false;
            if (args.where?.billId && l.billId !== args.where.billId) return false;
            if (args.where?.transactionType && l.transactionType !== args.where.transactionType) return false;
            return true;
          }) || null
        );
      }),
      findMany: jest.fn(async (args: any) => {
        return loyaltyLedgers.filter((l) => {
          if (args.where?.tenantId && l.tenantId !== args.where.tenantId) return false;
          if (args.where?.customerId && l.customerId !== args.where.customerId) return false;
          return true;
        });
      }),
      aggregate: jest.fn(async (args: any) => {
        const filtered = loyaltyLedgers.filter((l) => {
          if (args.where?.tenantId && l.tenantId !== args.where.tenantId) return false;
          if (args.where?.transactionType && l.transactionType !== args.where.transactionType) return false;
          return true;
        });
        const sum = filtered.reduce((acc, curr) => acc + (curr.points || 0), 0);
        return { _sum: { points: sum } };
      }),
    },
    coupon: {
      findUnique: jest.fn(async (args: any) => {
        if (args.where?.tenantId_code) {
          const { tenantId, code } = args.where.tenantId_code;
          return coupons.find((c) => c.tenantId === tenantId && c.code === code) || null;
        }
        if (args.where?.id) {
          return coupons.find((c) => c.id === args.where.id) || null;
        }
        return null;
      }),
      findFirst: jest.fn(async (args: any) => {
        return (
          coupons.find((c) => {
            if (args.where?.id && c.id !== args.where.id) return false;
            if (args.where?.tenantId && c.tenantId !== args.where.tenantId) return false;
            if (args.where?.code && c.code !== args.where.code) return false;
            return true;
          }) || null
        );
      }),
      findMany: jest.fn(async (args: any) => {
        return coupons.filter((c) => {
          if (args.where?.tenantId && c.tenantId !== args.where.tenantId) return false;
          return true;
        });
      }),
      create: jest.fn(async (args: any) => {
        const existing = coupons.find(
          (c) => c.tenantId === args.data.tenantId && c.code === args.data.code,
        );
        if (existing) {
          throw new ConflictException('Coupon code already exists for this tenant');
        }
        const c = {
          id: `coup-${Date.now()}-${Math.random()}`,
          ...args.data,
          currentUsageCount: 0,
          timesUsed: 0,
          isActive: args.data.isActive ?? true,
          validFrom: args.data.validFrom ?? new Date(Date.now() - 3600000),
          validUntil: args.data.validUntil ?? new Date(Date.now() + 86400000 * 30),
          minBillAmountPaise: args.data.minBillAmountPaise ?? 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        coupons.push(c);
        return c;
      }),
      update: jest.fn(async (args: any) => {
        const c = coupons.find((item) => item.id === args.where.id);
        if (!c) throw new NotFoundException('Coupon not found');
        if (args.data.currentUsageCount?.increment !== undefined) {
          c.currentUsageCount += args.data.currentUsageCount.increment;
        }
        const rest = { ...args.data };
        delete rest.currentUsageCount;
        Object.assign(c, rest, { updatedAt: new Date() });
        return c;
      }),
      count: jest.fn(async (args: any) => {
        return coupons.filter((c) => {
          if (args.where?.tenantId && c.tenantId !== args.where.tenantId) return false;
          if (args.where?.isActive !== undefined && c.isActive !== args.where.isActive) return false;
          return true;
        }).length;
      }),
    },
    couponRedemption: {
      create: jest.fn(async (args: any) => {
        const red = {
          id: `cred-${Date.now()}-${Math.random()}`,
          ...args.data,
          createdAt: new Date(),
        };
        couponRedemptions.push(red);
        return red;
      }),
      count: jest.fn(async (args: any) => {
        return couponRedemptions.filter((r) => {
          if (args.where.couponId && r.couponId !== args.where.couponId) return false;
          if (args.where.customerId && r.customerId !== args.where.customerId) return false;
          return true;
        }).length;
      }),
      aggregate: jest.fn(async (_args: any) => {
        return { _count: { id: couponRedemptions.length }, _sum: { discountPaise: 0 } };
      }),
    },
    customerFeedback: {
      create: jest.fn(async (args: any) => {
        const fb = {
          id: `fb-${Date.now()}-${Math.random()}`,
          ...args.data,
          createdAt: new Date(),
        };
        feedbacks.push(fb);
        return fb;
      }),
      findFirst: jest.fn(async (args: any) => {
        return (
          feedbacks.find((f) => {
            if (args.where?.tenantId && f.tenantId !== args.where.tenantId) return false;
            if (args.where?.sessionId && f.sessionId !== args.where.sessionId) return false;
            if (args.where?.billId && f.billId !== args.where.billId) return false;
            if (args.where?.customerPhone && f.customerPhone !== args.where.customerPhone) return false;
            return true;
          }) || null
        );
      }),
      findMany: jest.fn(async (args: any) => {
        return feedbacks.filter((f) => {
          if (args.where?.tenantId && f.tenantId !== args.where.tenantId) return false;
          return true;
        });
      }),
    },
    bill: {
      update: jest.fn(async (args: any) => {
        const b = bills.find((item) => item.id === args.where.id);
        if (b) Object.assign(b, args.data);
        return b;
      }),
      findUnique: jest.fn(async (args: any) => {
        if (args.where?.id) {
          const b = bills.find((item) => item.id === args.where.id);
          if (!b) return null;
          return {
            ...b,
            customer: customers.find((c) => c.id === b.customerId) || null,
          };
        }
        return null;
      }),
      findFirst: jest.fn(async (args: any) => {
        return (
          bills.find((b) => {
            if (args.where?.id && b.id !== args.where.id) return false;
            if (args.where?.tenantId && b.tenantId !== args.where.tenantId) return false;
            return true;
          }) || null
        );
      }),
      findMany: jest.fn(async (args: any) => {
        return bills.filter((b) => {
          if (args.where?.tenantId && b.tenantId !== args.where.tenantId) return false;
          if (args.where?.customerId && b.customerId !== args.where.customerId) return false;
          return true;
        });
      }),
    },
    menuItem: {
      findMany: jest.fn(async (args: any) => {
        return menuItems.filter((m) => {
          if (args.where?.tenantId && m.tenantId !== args.where.tenantId) return false;
          return true;
        });
      }),
    },
    auditLog: {
      create: jest.fn(async (args: any) => {
        const log = { id: `audit-${Date.now()}`, ...args.data, createdAt: new Date() };
        auditLogs.push(log);
        return log;
      }),
    },
    runInTenantTx: jest.fn(async (callback: any) => {
      return callback(mockPrismaService);
    }),
    $transaction: jest.fn(async (callback: any) => {
      return callback(mockPrismaService);
    }),
  };

  beforeEach(async () => {
    resetMockDb();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomersService,
        { provide: PrismaService, useValue: mockPrismaService },
        {
          provide: TenantContextService,
          useValue: {
            getTenantIdOrThrow: jest.fn(() => mockTenantId),
            setTenantId: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<CustomersService>(CustomersService);
  });

  // ==========================================================================
  // 1. CUSTOMER CREATION & PHONE NORMALIZATION
  // ==========================================================================
  describe('Customer Creation & Phone Normalization', () => {
    it('normalizes various Indian phone formats (+91, spaces, 10-digit) to E.164 (+91...)', async () => {
      const created = await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '+91 98765 43210',
        name: 'Aarav Sharma',
      });

      expect(created.phone).toBe('+919876543210');
      expect(created.name).toBe('Aarav Sharma');
      expect(created.maskedPhone).toBe('+9198765*****');
    });

    it('rejects invalid phone numbers with bad lengths or non-digit chars', async () => {
      await expect(
        service.findOrCreateCustomer(cashierPrincipal, {
          phone: '12345',
          name: 'Invalid User',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('finds existing customer on duplicate phone and idempotently updates optional fields', async () => {
      // First call: create
      const cust1 = await service.findOrCreateCustomer(cashierPrincipal, {
        phone: '9876543210',
        name: 'Aarav',
      });

      // Second call: same phone, new email and full name
      const cust2 = await service.findOrCreateCustomer(cashierPrincipal, {
        phone: '+91 9876543210',
        name: 'Aarav Sharma',
        email: 'aarav@example.com',
      });

      expect(cust2.id).toBe(cust1.id);
      expect(cust2.name).toBe('Aarav Sharma');
      expect(cust2.email).toBe('aarav@example.com');
      // Should not create duplicate records
      expect(customers.length).toBe(1);
    });
  });

  // ==========================================================================
  // 2. MASKED PHONE BEHAVIOR & CONSENT
  // ==========================================================================
  describe('Privacy & Marketing Consent', () => {
    it('masks phone numbers for staff view but owner receives full phone as well as masked helper', async () => {
      const cust = await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '9812345678',
        name: 'Pooja Gupta',
      });

      const profile = await service.getCustomerProfile(ownerPrincipal, cust.id);
      expect(profile.maskedPhone).toBe('+9198123*****');
      expect(profile.phone).toBe('+919812345678');
      expect(profile.marketingConsent).toBe(true);
    });

    it('allows customer to opt out or opt in to marketing consent', async () => {
      const cust = await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '9812345678',
        name: 'Pooja Gupta',
      });

      const updated = await service.updateCustomerConsent(ownerPrincipal, cust.id, {
        marketingConsent: false,
      });

      expect(updated.marketingConsent).toBe(false);
      expect(auditLogs.some((l) => l.action === 'CUSTOMER_CONSENT_CHANGED')).toBe(true);
    });
  });

  // ==========================================================================
  // 3. LOYALTY PROGRAM & POINTS CALCULATION
  // ==========================================================================
  describe('Loyalty Program & Points Processing', () => {
    it('correctly calculates points earned (5 points per Rs 100) on settlement', async () => {
      const cust = await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '9876500001',
        name: 'Vikram Singh',
      });

      const billId = 'bill-test-101';
      bills.push({
        id: billId,
        tenantId: mockTenantId,
        outletId: mockOutletId,
        customerId: cust.id,
        billNumber: 'BILL-101',
        subtotalPaise: 100000, // Rs 1,000 subtotal => 50 points
        totalPaise: 105000,
        finalAmountPaise: 105000,
        loyaltyPointsEarned: 0,
        loyaltyPointsRedeemed: 0,
        couponId: null,
      });

      await service.processBillLoyaltyAndCouponOnSettlement(
        mockPrismaService,
        mockTenantId,
        billId,
      );

      const profile = await service.getCustomerProfile(ownerPrincipal, cust.id);
      expect(profile.loyaltyPointsBalance).toBe(50);
      expect(profile.totalVisits).toBe(1);
      expect(loyaltyLedgers.length).toBe(1);
      expect(loyaltyLedgers[0].transactionType).toBe(LoyaltyTransactionType.EARN);
      expect(loyaltyLedgers[0].points).toBe(50);
    });

    it('enforces idempotency on settlement point credit (prevents duplicate points)', async () => {
      const cust = await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '9876500002',
        name: 'Rohan Mehra',
      });

      const billId = 'bill-test-102';
      bills.push({
        id: billId,
        tenantId: mockTenantId,
        outletId: mockOutletId,
        customerId: cust.id,
        billNumber: 'BILL-102',
        subtotalPaise: 50000, // Rs 500 => 25 points
        totalPaise: 52500,
        finalAmountPaise: 52500,
        loyaltyPointsEarned: 0,
        loyaltyPointsRedeemed: 0,
        couponId: null,
      });

      // First settlement attempt
      await service.processBillLoyaltyAndCouponOnSettlement(
        mockPrismaService,
        mockTenantId,
        billId,
      );

      let profile = await service.getCustomerProfile(ownerPrincipal, cust.id);
      expect(profile.loyaltyPointsBalance).toBe(25);

      // Second settlement attempt (e.g. webhook retry or duplicate call)
      await service.processBillLoyaltyAndCouponOnSettlement(
        mockPrismaService,
        mockTenantId,
        billId,
      );

      // Should maintain 25 points without double crediting
      profile = await service.getCustomerProfile(ownerPrincipal, cust.id);
      expect(profile.loyaltyPointsBalance).toBe(25);
      expect(loyaltyLedgers.length).toBe(1);
    });

    it('handles refund or bill voiding by reversing credited points', async () => {
      const cust = await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '9876500003',
        name: 'Sunita Rao',
      });

      const billId = 'bill-test-103';
      bills.push({
        id: billId,
        tenantId: mockTenantId,
        outletId: mockOutletId,
        customerId: cust.id,
        billNumber: 'BILL-103',
        subtotalPaise: 100000,
        totalPaise: 105000,
        finalAmountPaise: 105000,
        loyaltyPointsEarned: 50,
        loyaltyPointsRedeemed: 0,
        couponId: null,
      });

      // Simulate prior settlement
      const stored = customers.find((c) => c.id === cust.id);
      stored.loyaltyPointsBalance = 50;
      stored.totalVisits = 1;
      stored.totalSpentPaise = 105000n;

      // Bill is refunded / voided
      await service.processBillLoyaltyReversal(
        mockPrismaService,
        mockTenantId,
        billId,
      );

      const profile = await service.getCustomerProfile(ownerPrincipal, cust.id);
      expect(profile.loyaltyPointsBalance).toBe(0);
      expect(
        loyaltyLedgers.some((l) => l.transactionType === LoyaltyTransactionType.REVERSAL),
      ).toBe(true);
    });

    it('supports manual points adjustment by owner with audit log', async () => {
      const cust = await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '9876500005',
        name: 'Deepak Kumar',
      });

      await service.adjustLoyaltyPoints(ownerPrincipal, cust.id, {
        points: 25,
        reason: 'Goodwill bonus for waiting delay',
      });

      const profile = await service.getCustomerProfile(ownerPrincipal, cust.id);
      expect(profile.loyaltyPointsBalance).toBe(25);
      expect(auditLogs.some((l) => l.action === 'LOYALTY_POINTS_ADJUSTED')).toBe(true);
    });
  });

  // ==========================================================================
  // 4. COUPONS & OFFERS
  // ==========================================================================
  describe('Coupons & Offers Engine', () => {
    it('creates flat and percentage coupons and validates correctly', async () => {
      const flatCoupon = await service.createCoupon(ownerPrincipal, {
        code: 'WELCOME50',
        title: 'Flat Rs 50 Off',
        discountType: CouponDiscountType.FLAT_AMOUNT,
        discountValue: 5000, // Rs 50 in paise
        minBillAmountPaise: 20000, // Rs 200 min
        applicableType: CouponApplicableType.ALL,
        validUntil: new Date(Date.now() + 86400000 * 30).toISOString(),
      });

      expect(flatCoupon.code).toBe('WELCOME50');

      // Validate on Rs 300 bill
      const validation = await service.validateCoupon(
        ownerPrincipal,
        {
          code: 'WELCOME50',
          subtotalPaise: 30000,
        },
      );

      expect(validation.valid).toBe(true);
      expect(validation.discountPaise).toBe(5000);
    });

    it('enforces percentage coupon maxDiscountPaise cap', async () => {
      await service.createCoupon(ownerPrincipal, {
        code: 'TASTY20',
        title: '20% Off up to Rs 100',
        discountType: CouponDiscountType.PERCENTAGE,
        discountValue: 2000, // 20% in basis points (2000 bps)
        minBillAmountPaise: 10000,
        maxDiscountPaise: 10000, // Max Rs 100 cap (10000 paise)
        applicableType: CouponApplicableType.ALL,
        validUntil: new Date(Date.now() + 86400000 * 30).toISOString(),
      });

      // Rs 1,000 bill: 20% of 1000 is Rs 200, but cap is Rs 100
      const validation = await service.validateCoupon(
        ownerPrincipal,
        {
          code: 'TASTY20',
          subtotalPaise: 100000,
        },
      );

      expect(validation.valid).toBe(true);
      expect(validation.discountPaise).toBe(10000); // Capped at Rs 100
    });

    it('enforces FIRST_ORDER_ONLY coupon restriction', async () => {
      await service.createCoupon(ownerPrincipal, {
        code: 'FIRSTBITE',
        title: 'First Order Discount',
        discountType: CouponDiscountType.FLAT_AMOUNT,
        discountValue: 3000,
        minBillAmountPaise: 10000,
        applicableType: CouponApplicableType.FIRST_ORDER_ONLY,
        validUntil: new Date(Date.now() + 86400000 * 30).toISOString(),
      });

      const repeatCust = await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '9876500010',
        name: 'Regular Customer',
      });
      const stored = customers.find((c) => c.id === repeatCust.id);
      stored.totalVisits = 3;

      await expect(
        service.validateCoupon(
          ownerPrincipal,
          {
            code: 'FIRSTBITE',
            subtotalPaise: 20000,
            customerId: repeatCust.id,
          },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('enforces usage limit per customer', async () => {
      const coup = await service.createCoupon(ownerPrincipal, {
        code: 'ONCEONLY',
        title: 'One Time Coupon',
        discountType: CouponDiscountType.FLAT_AMOUNT,
        discountValue: 5000,
        minBillAmountPaise: 10000,
        usageLimitPerCustomer: 1,
        applicableType: CouponApplicableType.ALL,
        validUntil: new Date(Date.now() + 86400000 * 30).toISOString(),
      });

      const cust = await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '9876500011',
        name: 'Single Use User',
      });

      // Simulate prior redemption
      couponRedemptions.push({
        id: 'red-1',
        couponId: coup.id,
        customerId: cust.id,
      });

      await expect(
        service.validateCoupon(
          ownerPrincipal,
          {
            code: 'ONCEONLY',
            subtotalPaise: 20000,
            customerId: cust.id,
          },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ==========================================================================
  // 5. CUSTOMER FEEDBACK & ANTI-SPAM
  // ==========================================================================
  describe('Customer Feedback System', () => {
    it('submits feedback and aggregates rating summary', async () => {
      const fb1 = await service.submitFeedback(mockTenantId, mockOutletId, {
        sessionId: 'session-1',
        customerPhone: '9876500020',
        customerName: 'Kavita',
        overallRating: 5,
        foodRating: 5,
        serviceRating: 4,
        ambienceRating: 4,
        comments: 'Delicious paneer tikka!',
      });

      expect(fb1.overallRating).toBe(5);

      const summary = await service.getFeedbackSummary(ownerPrincipal);
      expect(summary.totalReviews).toBe(1);
      expect(summary.averageOverall).toBe(5);
      expect(summary.distribution[5]).toBe(1);
    });

    it('prevents spam by blocking duplicate reviews for the same session or bill', async () => {
      await service.submitFeedback(mockTenantId, mockOutletId, {
        sessionId: 'session-spam-1',
        overallRating: 5,
        foodRating: 5,
        serviceRating: 5,
        ambienceRating: 5,
      });

      // Second submission with same session id
      await expect(
        service.submitFeedback(mockTenantId, mockOutletId, {
          sessionId: 'session-spam-1',
          overallRating: 1,
          foodRating: 1,
          serviceRating: 1,
          ambienceRating: 1,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ==========================================================================
  // 6. ORDER HISTORY & REPEAT ORDER AVAILABILITY
  // ==========================================================================
  describe('Order History & Repeat Order Availability', () => {
    it('checks current availability and price of past ordered items', async () => {
      const cust = await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '9876500030',
        name: 'Gaurav',
      });

      menuItems.push(
        {
          id: 'item-dal',
          tenantId: mockTenantId,
          name: 'Dal Makhani',
          basePricePaise: 24000,
          isActive: true,
        },
        {
          id: 'item-roti',
          tenantId: mockTenantId,
          name: 'Butter Roti',
          basePricePaise: 2500,
          isActive: false, // Currently sold out
        },
      );

      bills.push({
        id: 'bill-repeat-1',
        tenantId: mockTenantId,
        customerId: cust.id,
        billNumber: 'B-2026-001',
        outletId: mockOutletId,
        lines: [
          { description: 'Dal Makhani', quantity: 1, unitAmountPaise: 22000, lineType: 'ITEM' },
          { description: 'Butter Roti', quantity: 4, unitAmountPaise: 2000, lineType: 'ITEM' },
        ],
      });

      const repeatItems = await service.getCustomerRepeatOrderItems(
        ownerPrincipal,
        cust.id,
        'bill-repeat-1',
      );

      expect(repeatItems.items.length).toBe(2);
      const dal = repeatItems.items.find((i) => i.itemName === 'Dal Makhani');
      const roti = repeatItems.items.find((i) => i.itemName === 'Butter Roti');

      expect(dal?.isAvailable).toBe(true);
      expect(dal?.currentPricePaise).toBe(24000); // Updated price
      expect(roti?.isAvailable).toBe(false); // Sold out
      expect(repeatItems.allAvailable).toBe(false);
    });
  });

  // ==========================================================================
  // 7. CROSS-TENANT ISOLATION
  // ==========================================================================
  describe('Cross-Tenant Data Isolation', () => {
    it('does not leak customers across different tenants', async () => {
      // Customer in tenant 1
      await service.findOrCreateCustomer(ownerPrincipal, {
        phone: '9876599999',
        name: 'Tenant 1 Customer',
      });

      // Principal from tenant 2
      const tenant2Principal: AuthenticatedPrincipal = {
        userId: 't2-user',
        tenantId: otherTenantId,
        role: StaffRole.OWNER,
        isSuperAdmin: false,
      };

      const result = await service.listCustomers(tenant2Principal, {});
      expect(result.items.length).toBe(0);
      expect(result.total).toBe(0);
    });
  });
});
