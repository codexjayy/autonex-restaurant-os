import {
  CommunicationChannel,
  CommunicationProviderType,
  CommunicationStatus,
  CommunicationType,
} from './enums';

export interface CommunicationTemplate {
  type: CommunicationType;
  name: string;
  defaultText: string;
  requiredVariables: string[];
}

export const DEFAULT_COMMUNICATION_TEMPLATES: Record<CommunicationType, CommunicationTemplate> = {
  [CommunicationType.DIGITAL_RECEIPT]: {
    type: CommunicationType.DIGITAL_RECEIPT,
    name: 'Digital GST Receipt',
    defaultText:
      'Namaste {{customerName}}! 🙏 Thank you for dining with {{restaurantName}}. Your bill #{{billNumber}} of ₹{{billAmount}} has been settled. View your digital GST tax invoice: {{receiptUrl}}. See you again soon!',
    requiredVariables: ['customerName', 'restaurantName', 'billNumber', 'billAmount', 'receiptUrl'],
  },
  [CommunicationType.ORDER_READY]: {
    type: CommunicationType.ORDER_READY,
    name: 'Order Ready Notification',
    defaultText:
      'Hi {{customerName}}! 🍽️ Your order #{{orderToken}} at {{restaurantName}} is piping hot and ready for pickup. Please collect it from the counter.',
    requiredVariables: ['customerName', 'orderToken', 'restaurantName'],
  },
  [CommunicationType.FEEDBACK_REQUEST]: {
    type: CommunicationType.FEEDBACK_REQUEST,
    name: 'Dining Feedback Request',
    defaultText:
      'Hi {{customerName}}, thank you for visiting {{restaurantName}}! ✨ We would love to hear about your experience today: {{feedbackUrl}}',
    requiredVariables: ['customerName', 'restaurantName', 'feedbackUrl'],
  },
  [CommunicationType.LOYALTY_UPDATE]: {
    type: CommunicationType.LOYALTY_UPDATE,
    name: 'Loyalty Points Earned',
    defaultText:
      '🎉 Great news {{customerName}}! You earned {{pointsEarned}} reward points at {{restaurantName}}. Your total balance is now {{totalPoints}} points.',
    requiredVariables: ['customerName', 'pointsEarned', 'restaurantName', 'totalPoints'],
  },
  [CommunicationType.RESERVATION_CONFIRMATION]: {
    type: CommunicationType.RESERVATION_CONFIRMATION,
    name: 'Table Reservation Confirmed',
    defaultText:
      'Namaste {{customerName}}! Your table reservation at {{restaurantName}} for {{guestsCount}} guests on {{reservationTime}} is confirmed. See you soon!',
    requiredVariables: ['customerName', 'restaurantName', 'guestsCount', 'reservationTime'],
  },
  [CommunicationType.STAFF_ALERT]: {
    type: CommunicationType.STAFF_ALERT,
    name: 'Operational Staff Alert',
    defaultText: 'Alert for {{outletName}}: {{alertMessage}}. Triggered at {{timestamp}}.',
    requiredVariables: ['outletName', 'alertMessage', 'timestamp'],
  },
};

/**
 * Normalizes an Indian mobile phone number into E.164 format (+91XXXXXXXXXX).
 * Strips whitespace, hyphens, and leading zeros.
 * Returns null if invalid 10-digit Indian mobile.
 */
export function normalizeIndianPhoneNumber(input: string | null | undefined): string | null {
  if (!input) return null;

  // Remove non-numeric characters except leading plus
  let cleaned = input.trim().replace(/[\s\-()]/g, '');

  if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  // Handle leading zero: e.g. 09876543210 -> 9876543210
  if (cleaned.startsWith('0') && cleaned.length === 11) {
    cleaned = cleaned.slice(1);
  }

  // If 10 digits starting with 6, 7, 8, or 9
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }

  // If 12 digits starting with 91 followed by valid 10-digit mobile
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }

  return null;
}

/**
 * Masks a phone number for privacy preservation in audit logs and public screens.
 * e.g. "+919876543210" -> "+91XXXXXX3210"
 */
export function maskPhoneNumber(phone: string | null | undefined): string {
  if (!phone) return 'N/A';
  const clean = phone.trim();
  if (clean.length <= 4) return '****';
  const lastFour = clean.slice(-4);
  const prefix = clean.startsWith('+91') ? '+91' : '';
  return `${prefix}XXXXXX${lastFour}`;
}

/**
 * Replaces mustache-style {{variables}} with supplied values.
 */
export function formatCommunicationMessage(
  type: CommunicationType,
  variables: Record<string, string | number>,
  customTemplateText?: string,
): string {
  const template = customTemplateText || DEFAULT_COMMUNICATION_TEMPLATES[type]?.defaultText || '';

  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) => {
    return variables[key] !== undefined ? String(variables[key]) : match;
  });
}

/**
 * Detects standard Indian / international opt-out keywords.
 */
export function isOptOutKeyword(text: string | null | undefined): boolean {
  if (!text) return false;
  const normalized = text.trim().toUpperCase();
  return ['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'CANCEL', 'ROKO', 'END'].includes(normalized);
}

/**
 * Channel and Status styling helper for POS & Dashboard UI badges.
 */
export function getCommunicationBadgeStyle(
  channel: CommunicationChannel,
  status: CommunicationStatus,
): {
  channelBg: string;
  channelText: string;
  statusBg: string;
  statusText: string;
  label: string;
} {
  let channelBg = 'bg-gray-100 dark:bg-gray-800';
  let channelText = 'text-gray-700 dark:text-gray-300';

  switch (channel) {
    case CommunicationChannel.WHATSAPP:
      channelBg =
        'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20';
      channelText = 'text-emerald-700 dark:text-emerald-300';
      break;
    case CommunicationChannel.SMS:
      channelBg =
        'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-500/20';
      channelText = 'text-blue-700 dark:text-blue-300';
      break;
    case CommunicationChannel.EMAIL:
      channelBg =
        'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-500/20';
      channelText = 'text-amber-700 dark:text-amber-300';
      break;
  }

  let statusBg = 'bg-gray-100 dark:bg-gray-800';
  let statusText = 'text-gray-700 dark:text-gray-300';

  switch (status) {
    case CommunicationStatus.DELIVERED:
    case CommunicationStatus.READ:
      statusBg = 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400';
      statusText = 'text-emerald-600 dark:text-emerald-400';
      break;
    case CommunicationStatus.SENT:
      statusBg = 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400';
      statusText = 'text-blue-600 dark:text-blue-400';
      break;
    case CommunicationStatus.QUEUED:
    case CommunicationStatus.SENDING:
      statusBg = 'bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400';
      statusText = 'text-amber-600 dark:text-amber-400';
      break;
    case CommunicationStatus.FAILED:
    case CommunicationStatus.OPTED_OUT:
      statusBg = 'bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400';
      statusText = 'text-rose-600 dark:text-rose-400';
      break;
  }

  return {
    channelBg,
    channelText,
    statusBg,
    statusText,
    label: `${channel} • ${status}`,
  };
}
