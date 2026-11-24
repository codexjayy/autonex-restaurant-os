/* eslint-disable @typescript-eslint/no-explicit-any */
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  CommunicationChannel,
  CommunicationProviderType,
  CommunicationStatus,
  CommunicationType,
} from '@autonex/shared';
import { CommunicationService } from '../src/modules/communication/communication.service';
import { MockSandboxCommunicationAdapter } from '../src/modules/communication/adapters/mock-sandbox.adapter';
import { WatiWhatsAppAdapter } from '../src/modules/communication/adapters/wati-whatsapp.adapter';
import { TwilioCommunicationAdapter } from '../src/modules/communication/adapters/twilio.adapter';
import { Msg91SmsAdapter } from '../src/modules/communication/adapters/msg91-sms.adapter';
import { MetaCloudWhatsAppAdapter } from '../src/modules/communication/adapters/meta-cloud.adapter';

describe('Customer Communication & WhatsApp Engine (Phase 4B)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';

  let service: CommunicationService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      subscription: {
        findUnique: jest.fn().mockResolvedValue({
          plan: { code: 'GROWTH' },
          status: 'ACTIVE',
        }),
      },
      communicationConfig: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'cfg-1',
          tenantId,
          outletId,
          provider: CommunicationProviderType.MOCK_SANDBOX,
          isEnabled: true,
          isSandbox: true,
          autoSendDigitalBill: true,
          autoSendOrderReady: true,
          autoSendFeedback: false,
        }),
        create: jest.fn().mockImplementation((args: any) => ({
          id: 'cfg-created',
          ...args.data,
        })),
        update: jest.fn().mockImplementation((args: any) => ({
          id: args.where.id,
          ...args.data,
        })),
      },
      customerConsent: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockImplementation((args: any) => ({
          id: 'consent-1',
          ...args.create,
        })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      communicationLog: {
        create: jest.fn().mockImplementation((args: any) => ({
          id: 'log-101',
          ...args.data,
        })),
        update: jest.fn().mockImplementation((args: any) => ({
          id: args.where.id,
          ...args.data,
        })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockImplementation((args: any) => ({
          id: args.where.id,
          status: CommunicationStatus.SENT,
          recipientPhone: '+919876543210',
          recipientPhoneMasked: '+91XXXXXX3210',
        })),
        findMany: jest.fn().mockResolvedValue([]),
      },
      bill: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'bill-1',
          tenantId,
          outletId,
          billNumber: 'INV-2026-001',
          totalPaise: 45000,
          outlet: { name: 'Spice Haven' },
        }),
      },
      order: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ord-1',
          tenantId,
          outletId,
          tokenNumber: 42,
          customerName: 'Rohit Verma',
          outlet: { name: 'Spice Haven' },
        }),
      },
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: tenantId,
          name: 'Spice Group',
        }),
      },
    };

    service = new CommunicationService(
      mockPrisma,
      new MockSandboxCommunicationAdapter(),
      new WatiWhatsAppAdapter(),
      new TwilioCommunicationAdapter(),
      new Msg91SmsAdapter(),
      new MetaCloudWhatsAppAdapter(),
    );
  });

  test('enforces plan feature gating: STARTER plan cannot use WhatsApp automation', async () => {
    mockPrisma.subscription.findUnique.mockResolvedValueOnce({
      plan: { code: 'STARTER' },
      status: 'ACTIVE',
    });

    await expect(
      service.sendDirectMessage(tenantId, outletId, {
        channel: CommunicationChannel.WHATSAPP,
        type: CommunicationType.DIGITAL_RECEIPT,
        recipientPhone: '9876543210',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  test('allows WhatsApp automation on GROWTH or PRO plan', async () => {
    const res = await service.sendDirectMessage(tenantId, outletId, {
      channel: CommunicationChannel.WHATSAPP,
      type: CommunicationType.DIGITAL_RECEIPT,
      recipientPhone: '9876543210',
      variables: {
        customerName: 'Vikram',
        restaurantName: 'Spice Haven',
        billNumber: 'INV-001',
        billAmount: '450.00',
        receiptUrl: 'https://ordino.in/b/1',
      },
    });

    expect(res).toBeDefined();
    expect(mockPrisma.communicationLog.create).toHaveBeenCalled();
    const createCall = mockPrisma.communicationLog.create.mock.calls[0][0];
    expect(createCall.data.recipientPhone).toBe('+919876543210');
    expect(createCall.data.recipientPhoneMasked).toBe('+91XXXXXX3210');
  });

  test('validates phone number and rejects invalid input', async () => {
    await expect(
      service.sendDirectMessage(tenantId, outletId, {
        channel: CommunicationChannel.SMS,
        type: CommunicationType.ORDER_READY,
        recipientPhone: '12345', // invalid
      }),
    ).rejects.toThrow(BadRequestException);
  });

  test('respects customer consent: aborts and logs OPTED_OUT if customer unsubscribed', async () => {
    mockPrisma.customerConsent.findUnique.mockResolvedValueOnce({
      tenantId,
      phone: '+919876543210',
      whatsappOptIn: false,
      smsOptIn: false,
    });

    const res = await service.sendDirectMessage(tenantId, outletId, {
      channel: CommunicationChannel.WHATSAPP,
      type: CommunicationType.DIGITAL_RECEIPT,
      recipientPhone: '9876543210',
    });

    expect(mockPrisma.communicationLog.create).toHaveBeenCalled();
    const createCall = mockPrisma.communicationLog.create.mock.calls[0][0];
    expect(createCall.data.status).toBe(CommunicationStatus.OPTED_OUT);
    expect(res).toBeDefined();
  });

  test('sendBillReceipt queries bill, builds digital receipt URL, and dispatches message', async () => {
    await service.sendBillReceipt(tenantId, outletId, {
      billId: 'bill-1',
      recipientPhone: '9876543210',
    });

    expect(mockPrisma.bill.findUnique).toHaveBeenCalledWith({
      where: { id: 'bill-1' },
      include: { outlet: { select: { name: true } } },
    });
    expect(mockPrisma.communicationLog.create).toHaveBeenCalled();
    const createCall = mockPrisma.communicationLog.create.mock.calls[0][0];
    expect(createCall.data.messageBody).toContain('INV-2026-001');
    expect(createCall.data.messageBody).toContain('450.00');
  });

  test('sendOrderReady queries order, formats token number, and dispatches notification', async () => {
    await service.sendOrderReady(tenantId, outletId, {
      orderId: 'ord-1',
      recipientPhone: '9876543210',
    });

    expect(mockPrisma.order.findUnique).toHaveBeenCalledWith({
      where: { id: 'ord-1' },
      include: { outlet: { select: { name: true } } },
    });
    const createCall = mockPrisma.communicationLog.create.mock.calls[0][0];
    expect(createCall.data.messageBody).toContain('#042');
  });

  test('simulates downstream failure when test number 9999999999 is used', async () => {
    await service.sendDirectMessage(tenantId, outletId, {
      channel: CommunicationChannel.SMS,
      type: CommunicationType.ORDER_READY,
      recipientPhone: '9999999999',
    });

    expect(mockPrisma.communicationLog.update).toHaveBeenCalled();
    const updateCall = mockPrisma.communicationLog.update.mock.calls[0][0];
    expect(updateCall.data.status).toBe(CommunicationStatus.FAILED);
    expect(updateCall.data.errorDetails).toContain('carrier rejection');
  });

  test('handleInboundWebhook parses delivery receipt and STOP opt-out keywords', async () => {
    const webhookRes = await service.handleInboundWebhook(
      CommunicationProviderType.MOCK_SANDBOX,
      {},
      {
        messageId: 'MOCK-WA-12345',
        status: CommunicationStatus.DELIVERED,
        text: 'STOP',
        phone: '9876543210',
      },
    );

    expect(webhookRes.received).toBe(true);
    expect(mockPrisma.customerConsent.updateMany).toHaveBeenCalledWith({
      where: { phone: '+919876543210' },
      data: expect.objectContaining({
        whatsappOptIn: false,
        smsOptIn: false,
      }),
    });
    expect(mockPrisma.communicationLog.updateMany).toHaveBeenCalledWith({
      where: { providerMessageId: 'MOCK-WA-12345' },
      data: expect.objectContaining({
        status: CommunicationStatus.DELIVERED,
      }),
    });
  });
});
