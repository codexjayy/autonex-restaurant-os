import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { Prisma } from '@autonex/database';
import {
  CommunicationChannel,
  CommunicationProviderType,
  CommunicationStatus,
  CommunicationType,
  formatCommunicationMessage,
  maskPhoneNumber,
  normalizeIndianPhoneNumber,
} from '@autonex/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  COMMUNICATION_JOB_DISPATCH,
  COMMUNICATION_QUEUE,
  CommunicationJobPayload,
} from '../../common/queue/queue.constants';
import {
  CustomerConsentDto,
  QueryCommunicationLogsDto,
  SendBillReceiptDto,
  SendDirectMessageDto,
  SendOrderReadyDto,
  UpdateCommunicationConfigDto,
} from './dto/communication.dto';
import {
  ICommunicationAdapter,
  SendMessagePayload,
} from './adapters/communication-adapter.interface';
import { MockSandboxCommunicationAdapter } from './adapters/mock-sandbox.adapter';
import { WatiWhatsAppAdapter } from './adapters/wati-whatsapp.adapter';
import { TwilioCommunicationAdapter } from './adapters/twilio.adapter';
import { Msg91SmsAdapter } from './adapters/msg91-sms.adapter';
import { MetaCloudWhatsAppAdapter } from './adapters/meta-cloud.adapter';

@Injectable()
export class CommunicationService {
  private readonly logger = new Logger(CommunicationService.name);
  private readonly adapters: Map<string, ICommunicationAdapter> = new Map();

  constructor(
    private readonly prisma: PrismaService,
    private readonly mockAdapter: MockSandboxCommunicationAdapter,
    private readonly watiAdapter: WatiWhatsAppAdapter,
    private readonly twilioAdapter: TwilioCommunicationAdapter,
    private readonly msg91Adapter: Msg91SmsAdapter,
    private readonly metaAdapter: MetaCloudWhatsAppAdapter,
    @Optional()
    @InjectQueue(COMMUNICATION_QUEUE)
    private readonly commQueue?: Queue<CommunicationJobPayload>,
  ) {
    this.adapters.set(CommunicationProviderType.MOCK_SANDBOX, this.mockAdapter);
    this.adapters.set(CommunicationProviderType.WATI, this.watiAdapter);
    this.adapters.set(CommunicationProviderType.TWILIO, this.twilioAdapter);
    this.adapters.set(CommunicationProviderType.MSG91, this.msg91Adapter);
    this.adapters.set(CommunicationProviderType.META_CLOUD_API, this.metaAdapter);
  }

  getAdapter(provider: string): ICommunicationAdapter {
    return this.adapters.get(provider) || this.mockAdapter;
  }

  /**
   * Enforces subscription plan gating:
   * STARTER: Mock sandbox & basic SMS
   * GROWTH / PRO: Full WhatsApp Business BSP (WATI, Twilio, Meta) automation
   */
  private async enforcePlanFeature(tenantId: string, channel: CommunicationChannel): Promise<void> {
    if (channel !== CommunicationChannel.WHATSAPP) return;

    const sub = await this.prisma.subscription.findUnique({
      where: { tenantId },
      include: { plan: true },
    });

    const planCode = (
      sub?.plan?.code ||
      (typeof sub?.plan === 'string' ? sub.plan : '') ||
      'STARTER'
    ).toUpperCase();
    const isGrowthOrPro = planCode === 'GROWTH' || planCode === 'PRO';
    const isTrial = sub?.status === 'TRIAL';

    if (!isGrowthOrPro && !isTrial && sub) {
      throw new ForbiddenException(
        `WhatsApp automation requires a GROWTH or PRO plan. Your current plan: ${planCode}. Please upgrade your subscription to connect WhatsApp Business.`,
      );
    }
  }

  async getConfig(tenantId: string, outletId?: string) {
    let config = await this.prisma.communicationConfig.findFirst({
      where: {
        tenantId,
        outletId: outletId || null,
      },
    });

    if (!config && outletId) {
      // Fallback to tenant-level config
      config = await this.prisma.communicationConfig.findFirst({
        where: { tenantId, outletId: null },
      });
    }

    if (!config) {
      // Create initial default config in MOCK_SANDBOX mode
      config = await this.prisma.communicationConfig.create({
        data: {
          tenantId,
          outletId: outletId || null,
          provider: CommunicationProviderType.MOCK_SANDBOX,
          isEnabled: true,
          isSandbox: true,
          autoSendDigitalBill: true,
          autoSendOrderReady: true,
          autoSendFeedback: false,
        },
      });
    }

    return config;
  }

  async updateConfig(
    tenantId: string,
    outletId: string | undefined,
    dto: UpdateCommunicationConfigDto,
  ) {
    if (dto.provider && dto.provider !== CommunicationProviderType.MOCK_SANDBOX) {
      await this.enforcePlanFeature(tenantId, CommunicationChannel.WHATSAPP);
    }

    const existing = await this.prisma.communicationConfig.findFirst({
      where: { tenantId, outletId: outletId || null },
    });

    if (existing) {
      return this.prisma.communicationConfig.update({
        where: { id: existing.id },
        data: {
          provider: dto.provider,
          isEnabled: dto.isEnabled,
          isSandbox: dto.isSandbox,
          whatsappProvider: dto.whatsappProvider,
          smsProvider: dto.smsProvider,
          emailProvider: dto.emailProvider,
          apiKey: dto.apiKey,
          apiEndpoint: dto.apiEndpoint,
          senderNumber: dto.senderNumber,
          autoSendDigitalBill: dto.autoSendDigitalBill,
          autoSendOrderReady: dto.autoSendOrderReady,
          autoSendFeedback: dto.autoSendFeedback,
          templatesConfig: dto.templatesConfig
            ? (dto.templatesConfig as unknown as Prisma.InputJsonValue)
            : undefined,
        },
      });
    }

    return this.prisma.communicationConfig.create({
      data: {
        tenantId,
        outletId: outletId || null,
        provider: dto.provider || CommunicationProviderType.MOCK_SANDBOX,
        isEnabled: dto.isEnabled ?? true,
        isSandbox: dto.isSandbox ?? true,
        whatsappProvider: dto.whatsappProvider,
        smsProvider: dto.smsProvider,
        emailProvider: dto.emailProvider,
        apiKey: dto.apiKey,
        apiEndpoint: dto.apiEndpoint,
        senderNumber: dto.senderNumber,
        autoSendDigitalBill: dto.autoSendDigitalBill ?? true,
        autoSendOrderReady: dto.autoSendOrderReady ?? true,
        autoSendFeedback: dto.autoSendFeedback ?? false,
        templatesConfig: dto.templatesConfig
          ? (dto.templatesConfig as unknown as Prisma.InputJsonValue)
          : undefined,
      },
    });
  }

  async recordConsent(tenantId: string, dto: CustomerConsentDto) {
    const normalizedPhone = normalizeIndianPhoneNumber(dto.phone);
    if (!normalizedPhone) {
      throw new BadRequestException('Invalid Indian mobile phone number');
    }

    return this.prisma.customerConsent.upsert({
      where: {
        tenantId_phone: {
          tenantId,
          phone: normalizedPhone,
        },
      },
      update: {
        whatsappOptIn: dto.whatsappOptIn ?? true,
        smsOptIn: dto.smsOptIn ?? true,
        optInSource: dto.optInSource || 'QR_MENU',
        optedOutAt: dto.whatsappOptIn === false ? new Date() : null,
      },
      create: {
        tenantId,
        phone: normalizedPhone,
        whatsappOptIn: dto.whatsappOptIn ?? true,
        smsOptIn: dto.smsOptIn ?? true,
        optInSource: dto.optInSource || 'QR_MENU',
      },
    });
  }

  async hasCustomerConsent(
    tenantId: string,
    phone: string,
    channel: CommunicationChannel,
  ): Promise<boolean> {
    const normalized = normalizeIndianPhoneNumber(phone);
    if (!normalized) return false;

    const consent = await this.prisma.customerConsent.findUnique({
      where: {
        tenantId_phone: {
          tenantId,
          phone: normalized,
        },
      },
    });

    if (!consent) return true; // Default opt-in upon ordering
    if (channel === CommunicationChannel.WHATSAPP) return consent.whatsappOptIn;
    if (channel === CommunicationChannel.SMS) return consent.smsOptIn;
    return true;
  }

  async sendDirectMessage(
    tenantId: string,
    outletId: string | undefined,
    dto: SendDirectMessageDto,
  ) {
    await this.enforcePlanFeature(tenantId, dto.channel);

    const config = await this.getConfig(tenantId, outletId);
    if (!config.isEnabled) {
      throw new BadRequestException('Communication engine is disabled for this outlet');
    }

    let normalizedPhone: string | null = null;
    if (dto.recipientPhone) {
      normalizedPhone = normalizeIndianPhoneNumber(dto.recipientPhone);
      if (!normalizedPhone) {
        throw new BadRequestException('Invalid Indian phone number. Expected 10 digits.');
      }

      const hasConsent = await this.hasCustomerConsent(tenantId, normalizedPhone, dto.channel);
      if (!hasConsent) {
        this.logger.warn(
          `Customer ${maskPhoneNumber(normalizedPhone)} has opted out of ${dto.channel}. Aborting dispatch.`,
        );

        return this.prisma.communicationLog.create({
          data: {
            tenantId,
            outletId: outletId || null,
            channel: dto.channel,
            type: dto.type,
            recipientPhone: normalizedPhone,
            recipientPhoneMasked: maskPhoneNumber(normalizedPhone),
            status: CommunicationStatus.OPTED_OUT,
            templateName: dto.type,
            messageBody: dto.customMessage || '',
            errorDetails: 'Customer previously opted out (STOP keyword)',
          },
        });
      }
    }

    const messageBody =
      dto.customMessage || formatCommunicationMessage(dto.type, dto.variables || {});

    // Create persistent communication log
    const log = await this.prisma.communicationLog.create({
      data: {
        tenantId,
        outletId: outletId || null,
        channel: dto.channel,
        type: dto.type,
        recipientPhone: normalizedPhone,
        recipientPhoneMasked: maskPhoneNumber(normalizedPhone),
        recipientEmail: dto.recipientEmail,
        status: CommunicationStatus.QUEUED,
        templateName: dto.type,
        messageBody,
        metadataJson: dto.variables
          ? (dto.variables as unknown as Prisma.InputJsonValue)
          : undefined,
      },
    });

    // Enqueue or execute dispatch
    const providerName =
      dto.channel === CommunicationChannel.WHATSAPP
        ? config.whatsappProvider || config.provider
        : config.smsProvider || config.provider;

    const payload: SendMessagePayload = {
      tenantId,
      outletId,
      recipientPhone: normalizedPhone || undefined,
      recipientEmail: dto.recipientEmail,
      channel: dto.channel,
      type: dto.type,
      messageBody,
      templateName: dto.type,
      variables: dto.variables || {},
    };

    if (this.commQueue) {
      try {
        await this.commQueue.add(
          COMMUNICATION_JOB_DISPATCH,
          {
            logId: log.id,
            tenantId,
            outletId,
            channel: dto.channel,
            type: dto.type,
            recipientPhone: normalizedPhone || undefined,
            recipientEmail: dto.recipientEmail,
            messageBody,
            templateName: dto.type,
            provider: providerName,
          },
          { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
        );
      } catch {
        // Fallback to synchronous execution if queue client fails
        await this.executeDispatch(log.id, payload, config, providerName);
      }
    } else {
      await this.executeDispatch(log.id, payload, config, providerName);
    }

    return this.prisma.communicationLog.findUnique({ where: { id: log.id } });
  }

  private async executeDispatch(
    logId: string,
    payload: SendMessagePayload,
    config: {
      apiKey?: string | null;
      apiEndpoint?: string | null;
      senderNumber?: string | null;
      isSandbox?: boolean;
    },
    providerName: string,
  ) {
    const adapter = this.getAdapter(providerName);
    const result = await adapter.send(payload, config);

    await this.prisma.communicationLog.update({
      where: { id: logId },
      data: {
        status: result.status,
        providerMessageId: result.providerMessageId,
        errorDetails: result.error,
        sentAt: result.success ? new Date() : null,
      },
    });
  }

  async sendBillReceipt(tenantId: string, outletId: string, dto: SendBillReceiptDto) {
    const bill = await this.prisma.bill.findUnique({
      where: { id: dto.billId },
      include: {
        outlet: { select: { name: true } },
      },
    });

    if (!bill || bill.tenantId !== tenantId) {
      throw new NotFoundException('Bill not found');
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true },
    });

    const restaurantName = bill.outlet.name || tenant?.name || 'ORDINO Restaurant';
    const billAmount = (bill.totalPaise / 100).toFixed(2);
    const receiptUrl = `https://ordino.autonextechnologies.in/receipt/${bill.id}`;

    return this.sendDirectMessage(tenantId, outletId, {
      channel: CommunicationChannel.WHATSAPP,
      type: CommunicationType.DIGITAL_RECEIPT,
      recipientPhone: dto.recipientPhone,
      recipientEmail: dto.recipientEmail,
      variables: {
        customerName: 'Valued Guest',
        restaurantName,
        billNumber: bill.billNumber,
        billAmount,
        receiptUrl,
      },
    });
  }

  async sendOrderReady(tenantId: string, outletId: string, dto: SendOrderReadyDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: dto.orderId },
      include: {
        outlet: { select: { name: true } },
      },
    });

    if (!order || order.tenantId !== tenantId) {
      throw new NotFoundException('Order not found');
    }

    const orderToken = order.tokenNumber
      ? `#${String(order.tokenNumber).padStart(3, '0')}`
      : `#${order.id.slice(0, 5).toUpperCase()}`;

    return this.sendDirectMessage(tenantId, outletId, {
      channel: CommunicationChannel.WHATSAPP,
      type: CommunicationType.ORDER_READY,
      recipientPhone: dto.recipientPhone,
      variables: {
        customerName: order.customerName || 'Guest',
        orderToken,
        restaurantName: order.outlet.name,
      },
    });
  }

  async handleInboundWebhook(
    provider: string,
    headers: Record<string, string>,
    body: Record<string, unknown>,
  ) {
    const adapter = this.getAdapter(provider);
    const parsed = adapter.parseInboundWebhook(body);

    if (parsed.isOptOut && parsed.phone) {
      const normalized = normalizeIndianPhoneNumber(parsed.phone);
      if (normalized) {
        this.logger.log(
          `Customer ${maskPhoneNumber(normalized)} requested STOP via inbound webhook`,
        );
        await this.prisma.customerConsent.updateMany({
          where: { phone: normalized },
          data: {
            whatsappOptIn: false,
            smsOptIn: false,
            optedOutAt: new Date(),
          },
        });
      }
    }

    if (parsed.providerMessageId && parsed.status) {
      await this.prisma.communicationLog.updateMany({
        where: { providerMessageId: parsed.providerMessageId },
        data: {
          status: parsed.status,
          deliveredAt: parsed.status === CommunicationStatus.DELIVERED ? new Date() : undefined,
        },
      });
    }

    return { received: true };
  }

  async listLogs(tenantId: string, outletId: string | undefined, query: QueryCommunicationLogsDto) {
    const where: Record<string, unknown> = { tenantId };

    if (outletId) where.outletId = outletId;
    if (query.channel) where.channel = query.channel;
    if (query.type) where.type = query.type;
    if (query.status) where.status = query.status;
    if (query.phone) {
      const normalized = normalizeIndianPhoneNumber(query.phone);
      if (normalized) where.recipientPhone = normalized;
    }

    return this.prisma.communicationLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
}
