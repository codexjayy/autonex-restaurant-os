import { KitchenStatus, ServiceRequestStatus, ServiceRequestType } from './enums';

export interface ServiceRequestTypeInfo {
  type: ServiceRequestType;
  labelEn: string;
  labelHi: string;
  labelGu: string;
  iconName: string;
  requiresSession: boolean;
}

export const SERVICE_REQUEST_CATALOG: Record<ServiceRequestType, ServiceRequestTypeInfo> = {
  [ServiceRequestType.CALL_WAITER]: {
    type: ServiceRequestType.CALL_WAITER,
    labelEn: 'Call Waiter',
    labelHi: 'वेटर को बुलाएं',
    labelGu: 'વેઇટરને બોલાવો',
    iconName: 'UserCheck',
    requiresSession: false,
  },
  [ServiceRequestType.WATER]: {
    type: ServiceRequestType.WATER,
    labelEn: 'Water Please',
    labelHi: 'पानी चाहिए',
    labelGu: 'પાણી આપો',
    iconName: 'Droplet',
    requiresSession: false,
  },
  [ServiceRequestType.BILL]: {
    type: ServiceRequestType.BILL,
    labelEn: 'Request Bill',
    labelHi: 'बिल चाहिए',
    labelGu: 'બિલ આપો',
    iconName: 'Receipt',
    requiresSession: true,
  },
  [ServiceRequestType.EXTRA_PLATES]: {
    type: ServiceRequestType.EXTRA_PLATES,
    labelEn: 'Extra Plates',
    labelHi: 'अतिरिक्त प्लेट',
    labelGu: 'વધારાની પ્લેટ',
    iconName: 'Disc',
    requiresSession: false,
  },
  [ServiceRequestType.EXTRA_CUTLERY]: {
    type: ServiceRequestType.EXTRA_CUTLERY,
    labelEn: 'Extra Cutlery',
    labelHi: 'चम्मच / कांटे',
    labelGu: 'ચમચી / કાંટો',
    iconName: 'Utensils',
    requiresSession: false,
  },
  [ServiceRequestType.NAPKINS]: {
    type: ServiceRequestType.NAPKINS,
    labelEn: 'Napkins / Tissues',
    labelHi: 'नेपकिन / टिशू',
    labelGu: 'નેપકિન / ટિશ્યુ',
    iconName: 'Layers',
    requiresSession: false,
  },
  [ServiceRequestType.CLEANING]: {
    type: ServiceRequestType.CLEANING,
    labelEn: 'Clean Table',
    labelHi: 'टेबल साफ करें',
    labelGu: 'ટેબલ સાફ કરો',
    iconName: 'Sparkles',
    requiresSession: false,
  },
  [ServiceRequestType.OTHER]: {
    type: ServiceRequestType.OTHER,
    labelEn: 'Other Assistance',
    labelHi: 'अन्य सहायता',
    labelGu: 'અન્ય સહાય',
    iconName: 'HelpCircle',
    requiresSession: false,
  },
};

export const SERVICE_REQUEST_STATUS_CONFIG: Record<
  ServiceRequestStatus,
  {
    labelEn: string;
    labelHi: string;
    labelGu: string;
    badgeClass: string;
    bgClass: string;
    textClass: string;
  }
> = {
  [ServiceRequestStatus.NEW]: {
    labelEn: 'Request Received',
    labelHi: 'अनुरोध प्राप्त हुआ',
    labelGu: 'વિનંતી મળી ગઈ છે',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-700',
  },
  [ServiceRequestStatus.ACCEPTED]: {
    labelEn: 'Staff Assigned',
    labelHi: 'स्टाफ आ रहा है',
    labelGu: 'સ્ટાફ આવી રહ્યો છે',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-300',
    bgClass: 'bg-sky-50',
    textClass: 'text-sky-700',
  },
  [ServiceRequestStatus.IN_PROGRESS]: {
    labelEn: 'In Progress',
    labelHi: 'काम जारी है',
    labelGu: 'કામ ચાલુ છે',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    bgClass: 'bg-indigo-50',
    textClass: 'text-indigo-700',
  },
  [ServiceRequestStatus.COMPLETED]: {
    labelEn: 'Completed',
    labelHi: 'पूर्ण हुआ',
    labelGu: 'પૂર્ણ થયું',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-700',
  },
  [ServiceRequestStatus.CANCELLED]: {
    labelEn: 'Cancelled',
    labelHi: 'रद्द',
    labelGu: 'રદ',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    bgClass: 'bg-slate-50',
    textClass: 'text-slate-600',
  },
};

export function getServiceRequestTypeLabel(
  type: ServiceRequestType,
  lang: 'en' | 'hi' | 'gu' = 'en',
): string {
  const info = SERVICE_REQUEST_CATALOG[type];
  if (!info) return type;
  return lang === 'hi' ? info.labelHi : lang === 'gu' ? info.labelGu : info.labelEn;
}

export function mapKitchenStatusToCustomerLabel(
  status: KitchenStatus,
  lang: 'en' | 'hi' | 'gu' = 'en',
): string {
  switch (status) {
    case KitchenStatus.NEW:
      return lang === 'hi' ? 'ऑर्डर प्राप्त हुआ' : lang === 'gu' ? 'ઓર્ડર મળી ગયો છે' : 'Order Received';
    case KitchenStatus.ACKNOWLEDGED:
      return lang === 'hi'
        ? 'रसोई ने स्वीकार किया'
        : lang === 'gu'
          ? 'રસોડા દ્વારા સ્વીકારાયેલ'
          : 'Accepted by Kitchen';
    case KitchenStatus.PREPARING:
      return lang === 'hi'
        ? 'रसोई में बन रहा है'
        : lang === 'gu'
          ? 'રસોડામાં બની રહ્યું છે'
          : 'Preparing Fresh';
    case KitchenStatus.READY:
      return lang === 'hi'
        ? 'परोसने के लिए तैयार'
        : lang === 'gu'
          ? 'પીરસવા માટે તૈયાર'
          : 'Ready to Serve';
    case KitchenStatus.SERVED:
      return lang === 'hi' ? 'परोसा गया' : lang === 'gu' ? 'પીરસવામાં આવ્યું' : 'Served at Table';
    case KitchenStatus.CANCELLED:
      return lang === 'hi' ? 'रद्द' : lang === 'gu' ? 'રદ' : 'Cancelled';
    default:
      return status;
  }
}

export function mapServiceRequestStatusToCustomerLabel(
  status: ServiceRequestStatus,
  lang: 'en' | 'hi' | 'gu' = 'en',
): string {
  const cfg = SERVICE_REQUEST_STATUS_CONFIG[status];
  if (!cfg) return status;
  return lang === 'hi' ? cfg.labelHi : lang === 'gu' ? cfg.labelGu : cfg.labelEn;
}
