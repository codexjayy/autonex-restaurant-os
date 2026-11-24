'use strict';
'use client';

import * as React from 'react';
import {
  CommunicationChannel,
  CommunicationProviderType,
  CommunicationStatus,
  CommunicationType,
  DEFAULT_COMMUNICATION_TEMPLATES,
  formatCommunicationMessage,
  getCommunicationBadgeStyle,
} from '@autonex/shared';
import {
  MessageSquare,
  Send,
  Smartphone,
  RefreshCw,
  CheckCircle2,
  Copy,
  Check,
  ShieldCheck,
  FileText,
  Sliders,
  Radio,
} from 'lucide-react';
import { useToast } from '@autonex/ui';

interface CommConfigState {
  provider: CommunicationProviderType;
  isEnabled: boolean;
  isSandbox: boolean;
  whatsappProvider: string;
  smsProvider: string;
  apiKey: string;
  apiEndpoint: string;
  senderNumber: string;
  autoSendDigitalBill: boolean;
  autoSendOrderReady: boolean;
  autoSendFeedback: boolean;
}

interface CommLogRecord {
  id: string;
  channel: CommunicationChannel;
  type: CommunicationType;
  recipientPhoneMasked: string;
  status: CommunicationStatus;
  templateName: string;
  messageBody: string;
  providerMessageId?: string;
  errorDetails?: string;
  createdAt: string;
}

export default function CommunicationSettingsPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = React.useState<'config' | 'simulator' | 'logs' | 'templates'>(
    'config',
  );
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [sendingTest, setSendingTest] = React.useState(false);

  // Configuration state
  const [config, setConfig] = React.useState<CommConfigState>({
    provider: CommunicationProviderType.MOCK_SANDBOX,
    isEnabled: true,
    isSandbox: true,
    whatsappProvider: CommunicationProviderType.MOCK_SANDBOX,
    smsProvider: CommunicationProviderType.MSG91,
    apiKey: 'sbx_token_984729184',
    apiEndpoint: 'https://live-server-api.wati.io',
    senderNumber: '+919876543210',
    autoSendDigitalBill: true,
    autoSendOrderReady: true,
    autoSendFeedback: false,
  });

  // Simulator state
  const [simChannel, setSimChannel] = React.useState<CommunicationChannel>(
    CommunicationChannel.WHATSAPP,
  );
  const [simType, setSimType] = React.useState<CommunicationType>(
    CommunicationType.DIGITAL_RECEIPT,
  );
  const [simPhone, setSimPhone] = React.useState('9876543210');
  const [simCustomMsg, setSimCustomMsg] = React.useState('');

  // Sample initial logs
  const [logs, setLogs] = React.useState<CommLogRecord[]>([
    {
      id: 'log-1',
      channel: CommunicationChannel.WHATSAPP,
      type: CommunicationType.DIGITAL_RECEIPT,
      recipientPhoneMasked: '+91XXXXXX3210',
      status: CommunicationStatus.DELIVERED,
      templateName: 'DIGITAL_RECEIPT',
      messageBody:
        'Namaste Rahul! 🙏 Thank you for dining with Spice Garden. Your bill #INV-2026-089 of ₹1,450.00 has been settled. View receipt: https://ordino.in/b/r-101',
      providerMessageId: 'WATI-MSG-9847192',
      createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    },
    {
      id: 'log-2',
      channel: CommunicationChannel.WHATSAPP,
      type: CommunicationType.ORDER_READY,
      recipientPhoneMasked: '+91XXXXXX8942',
      status: CommunicationStatus.SENT,
      templateName: 'ORDER_READY',
      messageBody:
        'Hi Priya! 🍽️ Your order #042 at Spice Garden is piping hot and ready for pickup. Please collect it from the counter.',
      providerMessageId: 'WATI-MSG-9847155',
      createdAt: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
    },
    {
      id: 'log-3',
      channel: CommunicationChannel.SMS,
      type: CommunicationType.ORDER_READY,
      recipientPhoneMasked: '+91XXXXXX9999',
      status: CommunicationStatus.FAILED,
      templateName: 'ORDER_READY',
      messageBody: 'Your order #040 is ready for pickup.',
      errorDetails: 'Simulated downstream carrier rejection in sandbox mode',
      createdAt: new Date(Date.now() - 1000 * 60 * 80).toISOString(),
    },
  ]);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
    toast.info('Copied to clipboard');
  };

  const handleSaveConfig = () => {
    setSaving(true);
    setTimeout(() => {
      setSaving(false);
      toast.success(
        `Provider set to ${config.provider} (${config.isSandbox ? 'Sandbox' : 'Live'}).`,
        'Communication Settings Saved',
      );
    }, 600);
  };

  const handleSendSimulator = () => {
    setSendingTest(true);
    setTimeout(() => {
      const isSimFail = simPhone.includes('9999999999');
      const newLog: CommLogRecord = {
        id: `log-${Date.now()}`,
        channel: simChannel,
        type: simType,
        recipientPhoneMasked: `+91XXXXXX${simPhone.slice(-4) || '3210'}`,
        status: isSimFail ? CommunicationStatus.FAILED : CommunicationStatus.SENT,
        templateName: simType,
        messageBody:
          simCustomMsg ||
          formatCommunicationMessage(simType, {
            customerName: 'Rahul Sharma',
            restaurantName: 'ORDINO Bistro',
            billNumber: 'INV-2026-104',
            billAmount: '780.00',
            receiptUrl: 'https://ordino.in/b/demo-1',
            orderToken: '#088',
            feedbackUrl: 'https://ordino.in/feedback/demo-1',
            pointsEarned: 50,
            totalPoints: 250,
          }),
        providerMessageId: isSimFail ? undefined : `MOCK-${simChannel}-${Date.now()}`,
        errorDetails: isSimFail
          ? 'Simulated downstream carrier rejection in sandbox mode'
          : undefined,
        createdAt: new Date().toISOString(),
      };

      setLogs((prev) => [newLog, ...prev]);
      setSendingTest(false);

      if (isSimFail) {
        toast.error(
          'Carrier simulated failure for test number containing 9999999999.',
          'Simulation: Delivery Failed',
        );
      } else {
        toast.success(
          `Sent ${simType} via ${simChannel} in sandbox mode.`,
          'Message Dispatched Successfully',
        );
      }
    }, 800);
  };

  const previewMessage =
    simCustomMsg ||
    formatCommunicationMessage(simType, {
      customerName: 'Rahul Sharma',
      restaurantName: 'ORDINO Bistro',
      billNumber: 'INV-2026-104',
      billAmount: '780.00',
      receiptUrl: 'https://ordino.in/b/demo-1',
      orderToken: '#088',
      feedbackUrl: 'https://ordino.in/feedback/demo-1',
      pointsEarned: 50,
      totalPoints: 250,
    });

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-zinc-900 dark:text-white">
                Customer Communication & WhatsApp Engine
              </h1>
              {config.isSandbox ? (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                  SANDBOX MODE
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                  LIVE READY
                </span>
              )}
            </div>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Automated digital GST invoices, kitchen order-ready alerts, and live messaging with
              WATI, Twilio, and MSG91.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('simulator')}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2 transition"
          >
            <Send className="w-4 h-4" />
            Message Simulator
          </button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex border-b border-zinc-200 dark:border-zinc-800 gap-2">
        <button
          onClick={() => setActiveTab('config')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition flex items-center gap-2 ${
            activeTab === 'config'
              ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
              : 'border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
          }`}
        >
          <Sliders className="w-4 h-4" />
          Provider Settings
        </button>
        <button
          onClick={() => setActiveTab('simulator')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition flex items-center gap-2 ${
            activeTab === 'simulator'
              ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
              : 'border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
          }`}
        >
          <Radio className="w-4 h-4" />
          Interactive Simulator
        </button>
        <button
          onClick={() => setActiveTab('logs')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition flex items-center gap-2 ${
            activeTab === 'logs'
              ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
              : 'border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
          }`}
        >
          <FileText className="w-4 h-4" />
          Delivery Logs ({logs.length})
        </button>
        <button
          onClick={() => setActiveTab('templates')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition flex items-center gap-2 ${
            activeTab === 'templates'
              ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
              : 'border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          Approved Templates
        </button>
      </div>

      {/* Tab 1: Provider Settings */}
      {activeTab === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {/* Primary Provider Selector */}
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-emerald-500" />
                Select Primary Communication Gateway
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    id: CommunicationProviderType.MOCK_SANDBOX,
                    name: 'Mock Sandbox Gateway',
                    desc: 'Safe offline simulation without carrier credentials',
                    badge: 'RECOMMENDED FOR DEV',
                  },
                  {
                    id: CommunicationProviderType.WATI,
                    name: 'WATI WhatsApp BSP',
                    desc: 'India WhatsApp Business partner with verified tick',
                    badge: 'INDIAN F&B LEADER',
                  },
                  {
                    id: CommunicationProviderType.TWILIO,
                    name: 'Twilio Cloud API',
                    desc: 'Global WhatsApp and international SMS routes',
                    badge: 'GLOBAL STANDARD',
                  },
                  {
                    id: CommunicationProviderType.MSG91,
                    name: 'MSG91 Indian DLT SMS',
                    desc: 'TRAI-compliant transactional SMS with headers',
                    badge: 'DLT READY',
                  },
                  {
                    id: CommunicationProviderType.META_CLOUD_API,
                    name: 'Meta WhatsApp Cloud',
                    desc: 'Direct Meta Graph API without intermediary fees',
                    badge: 'ZERO MARKUP',
                  },
                ].map((item) => (
                  <label
                    key={item.id}
                    onClick={() => setConfig({ ...config, provider: item.id })}
                    className={`p-4 rounded-xl border cursor-pointer transition flex flex-col justify-between ${
                      config.provider === item.id
                        ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
                        : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-sm text-zinc-900 dark:text-white">
                          {item.name}
                        </span>
                        <input
                          type="radio"
                          name="provider"
                          checked={config.provider === item.id}
                          onChange={() => setConfig({ ...config, provider: item.id })}
                          className="accent-emerald-600"
                        />
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">{item.desc}</p>
                    </div>
                    <span className="mt-3 text-[10px] font-semibold tracking-wider text-emerald-700 dark:text-emerald-400">
                      {item.badge}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* Provider Credentials Card */}
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                API Credentials & Endpoint
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    API Key / Secret Token
                  </label>
                  <input
                    type="password"
                    value={config.apiKey}
                    onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
                    placeholder="Enter provider API token"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Sender Number / Phone Number ID
                  </label>
                  <input
                    type="text"
                    value={config.senderNumber}
                    onChange={(e) => setConfig({ ...config, senderNumber: e.target.value })}
                    placeholder="+919876543210 or 10482910"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    API Endpoint Host
                  </label>
                  <input
                    type="text"
                    value={config.apiEndpoint}
                    onChange={(e) => setConfig({ ...config, apiEndpoint: e.target.value })}
                    placeholder="https://live-server-api.wati.io"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            {/* Inbound Webhook Card */}
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                Inbound Delivery & Opt-out Webhook
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Register this URL in your BSP dashboard (WATI/Twilio/Meta) to receive live delivery
                ticks and STOP opt-out events.
              </p>

              <div className="flex items-center gap-2 p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-mono text-zinc-700 dark:text-zinc-300">
                <span className="truncate flex-1">
                  https://api.ordino.autonextechnologies.in/api/v1/communication/webhooks/
                  {config.provider.toLowerCase()}
                </span>
                <button
                  onClick={() =>
                    copyToClipboard(
                      `https://api.ordino.autonextechnologies.in/api/v1/communication/webhooks/${config.provider.toLowerCase()}`,
                      'webhook-url',
                    )
                  }
                  className="p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded transition"
                >
                  {copiedId === 'webhook-url' ? (
                    <Check className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Automation Triggers & Actions */}
          <div className="space-y-6">
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                Automated Triggers
              </h2>

              <div className="space-y-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.autoSendDigitalBill}
                    onChange={(e) =>
                      setConfig({ ...config, autoSendDigitalBill: e.target.checked })
                    }
                    className="mt-1 w-4 h-4 accent-emerald-600 rounded"
                  />
                  <div>
                    <span className="text-sm font-medium text-zinc-900 dark:text-white block">
                      Auto-Send WhatsApp Bill
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      Dispatches digital GST tax receipt link upon cashier settlement.
                    </span>
                  </div>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.autoSendOrderReady}
                    onChange={(e) => setConfig({ ...config, autoSendOrderReady: e.target.checked })}
                    className="mt-1 w-4 h-4 accent-emerald-600 rounded"
                  />
                  <div>
                    <span className="text-sm font-medium text-zinc-900 dark:text-white block">
                      Auto-Send Food Ready Alert
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      Alerts counter and takeaway guests immediately when kitchen bumps ticket.
                    </span>
                  </div>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.autoSendFeedback}
                    onChange={(e) => setConfig({ ...config, autoSendFeedback: e.target.checked })}
                    className="mt-1 w-4 h-4 accent-emerald-600 rounded"
                  />
                  <div>
                    <span className="text-sm font-medium text-zinc-900 dark:text-white block">
                      Auto-Send Feedback Survey
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      Dispatches a 5-star rating survey link 2 hours after settlement.
                    </span>
                  </div>
                </label>
              </div>

              <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-sm font-medium text-zinc-900 dark:text-white">
                    Sandbox Simulation
                  </span>
                  <input
                    type="checkbox"
                    checked={config.isSandbox}
                    onChange={(e) => setConfig({ ...config, isSandbox: e.target.checked })}
                    className="w-4 h-4 accent-amber-600 rounded"
                  />
                </label>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  When enabled, all messages run through mock adapters with 0 carrier costs.
                </p>
              </div>

              <button
                onClick={handleSaveConfig}
                disabled={saving}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-medium bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-white transition flex items-center justify-center gap-2"
              >
                {saving ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                Save Configuration
              </button>
            </div>

            {/* Compliance Badge */}
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-500/20 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold text-xs">
                <ShieldCheck className="w-4 h-4" />
                DPDP Act & TRAI DLT Compliant
              </div>
              <p className="text-xs text-emerald-700/80 dark:text-emerald-400/80">
                Respects customer opt-out keywords (STOP/UNSUBSCRIBE) and masks all personal mobile
                numbers in operational logs.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Interactive Simulator */}
      {activeTab === 'simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Dispatch Form */}
          <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-5">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
              <Radio className="w-5 h-5 text-emerald-500" />
              Interactive Message Dispatcher
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Communication Channel
                </label>
                <div className="flex gap-2">
                  <button
                    onClick={() => setSimChannel(CommunicationChannel.WHATSAPP)}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition ${
                      simChannel === CommunicationChannel.WHATSAPP
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    WhatsApp Business
                  </button>
                  <button
                    onClick={() => setSimChannel(CommunicationChannel.SMS)}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition ${
                      simChannel === CommunicationChannel.SMS
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30 text-blue-600'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Transactional SMS
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Template Scenario
                </label>
                <select
                  value={simType}
                  onChange={(e) => setSimType(e.target.value as CommunicationType)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white"
                >
                  <option value={CommunicationType.DIGITAL_RECEIPT}>Digital GST Receipt</option>
                  <option value={CommunicationType.ORDER_READY}>Order Ready Notification</option>
                  <option value={CommunicationType.FEEDBACK_REQUEST}>
                    Dining Feedback Request
                  </option>
                  <option value={CommunicationType.LOYALTY_UPDATE}>Loyalty Points Earned</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Recipient Indian Mobile Number
                </label>
                <div className="flex items-center rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                  <span className="px-3 py-2 text-sm bg-zinc-100 dark:bg-zinc-800 text-zinc-500 border-r border-zinc-200 dark:border-zinc-700">
                    +91
                  </span>
                  <input
                    type="text"
                    value={simPhone}
                    onChange={(e) => setSimPhone(e.target.value)}
                    placeholder="9876543210"
                    className="flex-1 px-3 py-2 text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-zinc-500 mt-1">
                  Tip: Use number containing 9999999999 to test simulated carrier failure.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Custom Message Override (Optional)
                </label>
                <textarea
                  rows={3}
                  value={simCustomMsg}
                  onChange={(e) => setSimCustomMsg(e.target.value)}
                  placeholder="Leave empty to use pre-approved template with sample data"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white"
                />
              </div>

              <button
                onClick={handleSendSimulator}
                disabled={sendingTest}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition flex items-center justify-center gap-2"
              >
                {sendingTest ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Dispatch Test Message
              </button>
            </div>
          </div>

          {/* Live Mobile Screen Preview */}
          <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col items-center justify-center">
            <div className="w-full max-w-sm rounded-3xl border-4 border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-950 p-4 shadow-xl">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800 mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-xs">
                    OR
                  </div>
                  <div>
                    <span className="text-xs font-bold text-zinc-900 dark:text-white block">
                      ORDINO Bistro
                    </span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                      Official Business Account
                    </span>
                  </div>
                </div>
                <span className="text-[10px] text-zinc-400">Today</span>
              </div>

              {/* Message Bubble */}
              <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/20 rounded-2xl p-4 shadow-sm text-xs text-zinc-800 dark:text-zinc-200 space-y-2">
                <p className="whitespace-pre-wrap leading-relaxed">{previewMessage}</p>
                <div className="flex items-center justify-end gap-1 text-[10px] text-zinc-400 pt-1">
                  <span>14:30</span>
                  <Check className="w-3.5 h-3.5 text-blue-500" />
                </div>
              </div>
            </div>

            <p className="text-xs text-zinc-500 mt-4 text-center">
              Realtime preview rendered using official WhatsApp typography tokens.
            </p>
          </div>
        </div>
      )}

      {/* Tab 3: Delivery Logs Table */}
      {activeTab === 'logs' && (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-500" />
              Live Communication Dispatch History
            </h2>
            <button
              onClick={() => toast.info('Logs refreshed')}
              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 transition"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="py-3 px-4 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium">Recipient</th>
                  <th className="py-3 px-4 font-medium">Channel & Type</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Provider ID</th>
                  <th className="py-3 px-4 font-medium">Message Body</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {logs.map((log) => {
                  const style = getCommunicationBadgeStyle(log.channel, log.status);
                  return (
                    <tr key={log.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                      <td className="py-3 px-4 text-zinc-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4 font-mono font-medium text-zinc-900 dark:text-white whitespace-nowrap">
                        {log.recipientPhoneMasked}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${style.channelBg}`}
                        >
                          {log.channel}
                        </span>
                        <span className="ml-1.5 text-zinc-600 dark:text-zinc-400 text-[11px]">
                          {log.type}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${style.statusBg}`}
                        >
                          {log.status}
                        </span>
                        {log.errorDetails && (
                          <div className="text-[10px] text-rose-500 truncate max-w-xs mt-0.5">
                            {log.errorDetails}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-500 whitespace-nowrap">
                        {log.providerMessageId || '—'}
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-300 max-w-md truncate">
                        {log.messageBody}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Pre-Approved Templates Reference */}
      {activeTab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {Object.entries(DEFAULT_COMMUNICATION_TEMPLATES).map(([type, tmpl]) => (
            <div
              key={type}
              className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-zinc-900 dark:text-white">
                  {tmpl.name}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                  {tmpl.type}
                </span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800/40 p-3 rounded-xl border border-zinc-200/60 dark:border-zinc-800 leading-relaxed font-sans">
                {tmpl.defaultText}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {tmpl.requiredVariables.map((v) => (
                  <span
                    key={v}
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
                  >
                    &#123;&#123;{v}&#125;&#125;
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
