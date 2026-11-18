export type SupportedLanguage = 'en' | 'hi' | 'gu';

export interface TranslationDictionary {
  brandTagline: string;
  table: string;
  all: string;
  vegOnly: string;
  searchDishes: string;
  searchPlaceholder: string;
  add: string;
  customise: string;
  itemOutOfStock: string;
  cart: string;
  emptyCart: string;
  emptyCartPrompt: string;
  items: string;
  item: string;
  subtotal: string;
  gst: string;
  roundOff: string;
  grandTotal: string;
  placeOrder: string;
  placingOrder: string;
  orderNotes: string;
  orderNotesPlaceholder: string;
  callWaiter: string;
  waterPlease: string;
  requestBill: string;
  serviceRequests: string;
  selectServiceRequest: string;
  sendRequest: string;
  sendingRequest: string;
  requestSentSuccess: string;
  requestPending: string;
  customNoteOptional: string;
  customNotePlaceholder: string;
  viewOrders: string;
  yourOrders: string;
  round: string;
  orderPlacedAt: string;
  totalBill: string;
  billPendingCheckout: string;
  settleBillNotice: string;
  sessionClosedNotice: string;
  noActiveRequests: string;
  rateLimitWarning: string;
  qrOrderingDisabledMsg: string;
  serviceRequestsDisabledMsg: string;
  languageEn: string;
  languageHi: string;
  languageGu: string;
  bestseller: string;
  chefSpecial: string;
  recommended: string;
  todaySpecial: string;
  allergens: string;
  pureVeg: string;
  multiCuisine: string;
  openingHours: string;
  contact: string;
  featured: string;
  save: string;
  off: string;
}

export const I18N_TRANSLATIONS: Record<SupportedLanguage, TranslationDictionary> = {
  en: {
    brandTagline: 'Smart Restaurant Management. Made Simple.',
    table: 'Table',
    all: 'All',
    vegOnly: 'Veg Only',
    searchDishes: 'Search dishes...',
    searchPlaceholder: 'Search dishes by name or category...',
    add: 'ADD',
    customise: 'Customise',
    itemOutOfStock: 'Out of Stock',
    cart: 'Cart',
    emptyCart: 'Your cart is empty',
    emptyCartPrompt: 'Add tasty items from the menu to place your order.',
    items: 'items',
    item: 'item',
    subtotal: 'Subtotal',
    gst: 'GST',
    roundOff: 'Round Off',
    grandTotal: 'Total Payable',
    placeOrder: 'Place Order',
    placingOrder: 'Placing Order...',
    orderNotes: 'Special Cooking Instructions',
    orderNotesPlaceholder: 'e.g. Less spicy, extra sauce, no onions...',
    callWaiter: 'Call Waiter',
    waterPlease: 'Water Please',
    requestBill: 'Request Bill',
    serviceRequests: 'Service Requests',
    selectServiceRequest: 'How can we help you?',
    sendRequest: 'Send Request',
    sendingRequest: 'Sending...',
    requestSentSuccess: 'Service request sent! Our staff is attending to your table.',
    requestPending: 'A staff member is attending to this request.',
    customNoteOptional: 'Special Note (Optional)',
    customNotePlaceholder: 'Add any specific detail or preference...',
    viewOrders: 'Track Orders',
    yourOrders: 'Your Table Orders',
    round: 'Round',
    orderPlacedAt: 'Placed at',
    totalBill: 'Current Bill Total',
    billPendingCheckout: 'Bill has been requested. Staff will present your bill shortly.',
    settleBillNotice: 'Please pay with cash or UPI at your table or counter.',
    sessionClosedNotice: 'Thank you for dining with us! Have a wonderful day.',
    noActiveRequests: 'No pending requests',
    rateLimitWarning: 'Please wait a moment before sending another request.',
    qrOrderingDisabledMsg: 'Digital QR ordering is currently disabled by restaurant staff.',
    serviceRequestsDisabledMsg: 'Digital service requests are currently turned off.',
    languageEn: 'English',
    languageHi: 'हिंदी',
    languageGu: 'ગુજરાતી',
    bestseller: 'Bestseller',
    chefSpecial: "Chef's Special",
    recommended: 'Recommended',
    todaySpecial: "Today's Special",
    allergens: 'Allergens',
    pureVeg: '100% Pure Veg',
    multiCuisine: 'Multi-Cuisine',
    openingHours: 'Hours',
    contact: 'Contact',
    featured: 'Specials & Recommended',
    save: 'Save',
    off: 'OFF',
  },
  hi: {
    brandTagline: 'स्मार्ट रेस्टोरेंट मैनेजमेंट। सरल और सुगम।',
    table: 'टेबल',
    all: 'सभी',
    vegOnly: 'केवल शाकाहारी',
    searchDishes: 'व्यंजन खोजें...',
    searchPlaceholder: 'व्यंजन का नाम या श्रेणी खोजें...',
    add: 'जोड़ें',
    customise: 'पसंद अनुसार चुनें',
    itemOutOfStock: 'उपलब्ध नहीं है',
    cart: 'थाली (कार्ट)',
    emptyCart: 'आपकी थाली खाली है',
    emptyCartPrompt: 'ऑर्डर करने के लिए मेनू से स्वादिष्ट व्यंजन जोड़ें।',
    items: 'सामग्री',
    item: 'सामग्री',
    subtotal: 'उप-योग',
    gst: 'जीएसटी (GST)',
    roundOff: 'राउंड ऑफ',
    grandTotal: 'कुल देय राशि',
    placeOrder: 'ऑर्डर भेजें',
    placingOrder: 'ऑर्डर भेजा जा रहा है...',
    orderNotes: 'विशेष रसोई निर्देश',
    orderNotesPlaceholder: 'उदा. कम तीखा, प्याज न डालें, अधिक चटनी...',
    callWaiter: 'वेटर को बुलाएं',
    waterPlease: 'पानी चाहिए',
    requestBill: 'बिल चाहिए',
    serviceRequests: 'टेबल सेवा अनुरोध',
    selectServiceRequest: 'हम आपकी क्या सहायता कर सकते हैं?',
    sendRequest: 'अनुरोध भेजें',
    sendingRequest: 'भेजा जा रहा है...',
    requestSentSuccess: 'अनुरोध भेज दिया गया है! हमारा स्टाफ आपकी टेबल पर आ रहा है।',
    requestPending: 'स्टाफ सदस्य इस अनुरोध को पूरा कर रहा है।',
    customNoteOptional: 'विशेष विवरण (वैकल्पिक)',
    customNotePlaceholder: 'कोई विशेष आवश्यकता लिखें...',
    viewOrders: 'ऑर्डर स्थिति देखें',
    yourOrders: 'आपकी टेबल के ऑर्डर',
    round: 'राउंड',
    orderPlacedAt: 'ऑर्डर समय',
    totalBill: 'वर्तमान कुल बिल',
    billPendingCheckout: 'बिल का अनुरोध भेजा जा चुका है। स्टाफ जल्द बिल प्रस्तुत करेगा।',
    settleBillNotice: 'कृपया टेबल पर या काउंटर पर नकद या UPI द्वारा भुगतान करें।',
    sessionClosedNotice: 'हमारे रेस्टोरेंट में पधारने के लिए धन्यवाद! आपका दिन शुभ हो।',
    noActiveRequests: 'कोई लंबित अनुरोध नहीं है',
    rateLimitWarning: 'कृपया नया अनुरोध भेजने से पहले कुछ क्षण प्रतीक्षा करें।',
    qrOrderingDisabledMsg: 'डिजिटल क्यूआर ऑर्डरिंग वर्तमान में बंद है।',
    serviceRequestsDisabledMsg: 'डिजिटल सेवा अनुरोध वर्तमान में बंद हैं।',
    languageEn: 'English',
    languageHi: 'हिंदी',
    languageGu: 'ગુજરાતી',
    bestseller: 'बेस्टसेलर',
    chefSpecial: 'शेफ स्पेशल',
    recommended: 'सुझाया गया',
    todaySpecial: 'आज का खास',
    allergens: 'एलर्जी सामग्री',
    pureVeg: '100% शुद्ध शाकाहारी',
    multiCuisine: 'मल्टी-कुजीन',
    openingHours: 'समय',
    contact: 'संपर्क',
    featured: 'खास और लोकप्रिय व्यंजन',
    save: 'बचत',
    off: 'छूट',
  },
  gu: {
    brandTagline: 'સ્માર્ટ રેસ્ટોરન્ટ મેનેજમેન્ટ. સરળ અને ઝડપી.',
    table: 'ટેબલ',
    all: 'બધું',
    vegOnly: 'માત્ર શાકાહારી',
    searchDishes: 'વાનગી શોધો...',
    searchPlaceholder: 'વાનગીનું નામ અથવા કેટેગરી શોધો...',
    add: 'ઉમેરો',
    customise: 'પસંદગી મુજબ',
    itemOutOfStock: 'સ્ટોકમાં નથી',
    cart: 'કાર્ટ',
    emptyCart: 'તમારી કાર્ટ ખાલી છે',
    emptyCartPrompt: 'ઓર્ડર આપવા માટે મેનુમાંથી સ્વાદિષ્ટ વાનગીઓ ઉમેરો.',
    items: 'વસ્તુઓ',
    item: 'વસ્તુ',
    subtotal: 'પેટા રકમ',
    gst: 'જીએસટી (GST)',
    roundOff: 'રાઉન્ડ ઓફ',
    grandTotal: 'કુલ ચૂકવવાપાત્ર રકમ',
    placeOrder: 'ઓર્ડર આપો',
    placingOrder: 'ઓર્ડર મોકલાઈ રહ્યો છે...',
    orderNotes: 'રસોઈ અંગે વિશેષ સૂચના',
    orderNotesPlaceholder: 'દા.ત. ઓછું તીખું, ડુંગળી વગર, વધુ ચટણી...',
    callWaiter: 'વેઇટરને બોલાવો',
    waterPlease: 'પાણી આપો',
    requestBill: 'બિલ આપો',
    serviceRequests: 'ટેબલ સેવા વિનંતી',
    selectServiceRequest: 'અમે તમને શું મદદ કરી શકીએ?',
    sendRequest: 'વિનંતી મોકલો',
    sendingRequest: 'મોકલાઈ રહ્યું છે...',
    requestSentSuccess: 'વિનંતી મોકલાઈ ગઈ છે! અમારો સ્ટાફ તમારી સેવા માટે આવી રહ્યો છે.',
    requestPending: 'સ્ટાફ તમારી વિનંતી પર કામ કરી રહ્યો છે.',
    customNoteOptional: 'ખાસ નોંધ (વૈકલ્પિક)',
    customNotePlaceholder: 'કોઈ ચોક્કસ વિગત લખો...',
    viewOrders: 'ઓર્ડર ટ્રેક કરો',
    yourOrders: 'તમારા ટેબલના ઓર્ડર',
    round: 'રાઉન્ડ',
    orderPlacedAt: 'ઓર્ડર સમય',
    totalBill: 'હાલનું કુલ બિલ',
    billPendingCheckout: 'બિલ માટે વિનંતી મોકલી દીધી છે. સ્ટાફ ટૂંક સમયમાં બિલ લાવશે.',
    settleBillNotice: 'કૃપા કરીને ટેબલ પર અથવા કાઉન્ટર પર રોકડ અથવા UPI દ્વારા ચૂકવણી કરો.',
    sessionClosedNotice: 'અમારે ત્યાં પધારવા બદલ આભાર! આપનો દિવસ શુભ રહે.',
    noActiveRequests: 'કોઈ પેન્ડિંગ વિનંતી નથી',
    rateLimitWarning: 'બીજી વિનંતી મોકલતા પહેલા કૃપા કરીને થોડીવાર રાહ જુઓ.',
    qrOrderingDisabledMsg: 'ડિજિટલ ક્યુઆર ઓર્ડરિંગ હાલ પૂરતું બંધ છે.',
    serviceRequestsDisabledMsg: 'ડિજિટલ સેવા વિનંતીઓ હાલ બંધ છે.',
    languageEn: 'English',
    languageHi: 'हिंदी',
    languageGu: 'ગુજરાતી',
    bestseller: 'બેસ્ટસેલર',
    chefSpecial: 'શેફ સ્પેશિયલ',
    recommended: 'ભલામણ કરેલ',
    todaySpecial: 'આજનો ખાસ',
    allergens: 'એલર્જી માહિતી',
    pureVeg: '100% શુદ્ધ શાકાહારી',
    multiCuisine: 'મલ્ટી-ક્યુઝીન',
    openingHours: 'સમય',
    contact: 'સંપર્ક',
    featured: 'ખાસ અને લોકપ્રિય વાનગીઓ',
    save: 'બચત',
    off: 'છૂટ',
  },
};

export function getTranslation(lang: SupportedLanguage, key: keyof TranslationDictionary): string {
  return I18N_TRANSLATIONS[lang]?.[key] || I18N_TRANSLATIONS.en[key] || '';
}

export function resolveLocalizedText(
  baseText: string,
  translationsJson?: unknown,
  lang: SupportedLanguage = 'en',
  field: string = 'name',
): string {
  if (lang === 'en' || !translationsJson || typeof translationsJson !== 'object') {
    return baseText;
  }
  const dict = translationsJson as Record<string, any>;
  const langEntry = dict[lang];
  if (
    langEntry &&
    typeof langEntry === 'object' &&
    typeof langEntry[field] === 'string' &&
    langEntry[field].trim()
  ) {
    return langEntry[field].trim();
  }
  return baseText;
}

