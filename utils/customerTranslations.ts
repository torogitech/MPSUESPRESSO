export type CustomerLanguage = 'en' | 'tl';

export interface CustomerTranslations {
  languageName: string;
  switchLabel: string;
  restaurantName: string;
  walkInCounter: string;
  tableLabel: (n: number) => string;
  qrSelfOrder: string;
  staffCustomerMode: string;
  howToOrder: string;
  back: string;
  orderNow: string;
  takeAnotherOrder: string;
  newOrder: string;
  dismiss: string;
  // Reserved table view
  reservedBadge: string;
  reservationActive: string;
  tableReservedTitle: (tableTitle: string) => string;
  tableReservedDesc: string;
  tableField: string;
  statusField: string;
  seatingField: string;
  seatsOf: (occupied: number, total: number) => string;
  reservedSeatingFallback: string;
  reservationRef: (id: string) => string;
  preOrderedItems: (count: number) => string;
  currentlyAvailableTables: string;
  seatsCount: (count: number) => string;
  reservedFooterHint: string;
  reservationNoticeFooter: string;
  // Splash view
  dineInAndTakeout: string;
  kitchenDirect: string;
  heroTitle: string;
  heroDescription: (tableNumber: number | null) => string;
  activeOrderNotice: (orderId: string, statusLabel: string, tableLabel: string) => string;
  statusInReview: string;
  viewActiveOrder: string;
  getStartedToOrder: string;
  guestFavoritesToday: string;
  menuItemsCount: (count: number) => string;
  popularRank: (rank: number, category: string) => string;
  freshDishesFallback: string;
  liveStatus: string;
  featureBrowseTitle: string;
  featureBrowseDesc: string;
  featureTrackingTitle: string;
  featureTrackingDesc: string;
  featurePaymentTitle: string;
  featurePaymentDesc: string;
  selfOrderingPortal: (tableNumber: number) => string;
  // How to order view
  orderingGuide: string;
  howToOrderTitle: string;
  howToOrderDesc: string;
  dineTakeoutBadge: string;
  stepPrefix: (step: string) => string;
  orderingSteps: Array<{
    step: string;
    title: string;
    description: (tableNumber: number) => string;
    hint: string;
  }>;
  customKitchenRequestsTitle: string;
  customKitchenRequestsDesc: string;
  transparentBillTitle: string;
  transparentBillDesc: string;
  readyToOrderTitle: string;
  readyToOrderDesc: (tableLabel: string) => string;
  backToWelcome: string;
  // Privacy Policy view
  privacyPolicy: string;
  privacyPolicySubtitle: string;
  privacyPolicyBannerDesc: string;
  privacyPolicyUpdated: string;
  privacyHighlights: string[];
  privacySections: Array<{
    title: string;
    summary: string;
    bullets: string[];
  }>;
  privacyContactTitle: string;
  privacyContactDesc: string;
  // Promo & Menu catalog
  mostOrdered: (rank: number) => string;
  ordersCount: (count: number) => string;
  promoTopDrink: (name: string) => string;
  promoTopFood: (name: string) => string;
  promoDrinkFallback: (name: string, desc?: string) => string;
  promoFoodFallback: (name: string, rank: number, desc?: string) => string;
  availableMenu: string;
  itemCountLabel: (count: number) => string;
  dineIn: string;
  takeout: string;
  searchPlaceholder: string;
  allCategory: string;
  noMenuMatch: string;
  showAllMenuItems: string;
  inCart: (qty: number) => string;
  addToOrder: string;
  viewOrder: string;
  // Cart drawer
  yourTableOrder: string;
  cartEmpty: string;
  assignTable: string;
  walkInNoTable: string;
  orderType: string;
  yourNameOptional: string;
  enterYourName: string;
  specialInstructionsOptional: string;
  specialInstructionsPlaceholder: string;
  subtotal: string;
  vat12: string;
  totalAmount: string;
  placingOrder: string;
  placeOrderBtn: string;
  // Order review & status tracker
  orderNumber: (id: string) => string;
  reviewConfirmTitle: string;
  orderStatusTrackerTitle: string;
  takeAnotherCustomerOrder: string;
  confirmWindowTitle: string;
  confirmWindowDesc: string;
  autoCancelsIn: string;
  cancelling: string;
  cancelOrder: string;
  sendingToKitchen: string;
  proceedToOrder: string;
  step1Pending: string;
  step1Sub: string;
  step2Confirmed: string;
  step2Ready: string;
  step2SubPreparing: string;
  step2SubReady: string;
  step3Delivered: string;
  step3Sub: string;
  orderedItems: string;
  additionalCharge: string;
  // Payment & Completion
  deliveredThankYouTitle: string;
  deliveredThankYouDesc: (tableStr: string) => string;
  proceedToPayment: string;
  selectPaymentMethod: string;
  gcashAccountName: string;
  gcashMobileNumber: string;
  processingPayment: string;
  payAmountNow: (amount: string) => string;
  settleCashTitle: string;
  settleCashDesc: (amount: string) => string;
  waitingCounterConfirm: string;
  confirmWindowFooterHint: string;
  paymentUnlockHint: string;
  cancelledExpiredNotice: string;
  cancelledManualNotice: string;
  orderSettledVia: (id: string, method: string) => string;
  thankYouDiningTitle: string;
  thankYouDiningDesc: (name: string, amount: string) => string;
  orderAgain: string;
  digitalReceiptTitle: string;
  customerField: string;
  typeField: string;
  paymentField: string;
  discountField: string;
  moneyReceivedField: string;
  changeField: string;
  // Additional order after delivery
  wantSomethingElse: string;
  wantSomethingElseDesc: string;
  orderAdditionalItems: string;
  addingToOrderBanner: (id: string) => string;
  addingToOrderSub: string;
  backToOrder: string;
  additionalOrderTitle: string;
  currentOrderBalance: string;
  additionalItemsTotal: string;
  newCombinedTotal: string;
  additionalNotesPlaceholder: string;
  addToExistingOrderBtn: string;
  addingToOrderBtn: string;
  // Default names & notes
  defaultTableGuest: (tableNum: number) => string;
  defaultWalkInGuest: string;
  categories: Record<string, string>;
}

export const CATEGORY_TRANSLATIONS_TL: Record<string, string> = {
  All: 'Lahat',
  Appetizers: 'Pampagana',
  Soups: 'Sabaw',
  Salads: 'Ensalada',
  Seafood: 'Pagkaing-Dagat',
  Poultry: 'Manok',
  Pork: 'Baboy',
  'Beef & Specialty': 'Baka at Espesyal',
  'Rice & Noodles': 'Kanin at Pansit',
  Desserts: 'Panghimagas',
  Beverages: 'Inumin',
};

export const CUSTOMER_TRANSLATIONS: Record<CustomerLanguage, CustomerTranslations> = {
  en: {
    languageName: 'English',
    switchLabel: 'Language',
    restaurantName: 'MPSU Espresso',
    walkInCounter: 'Walk-in / Counter',
    tableLabel: (n) => `Table ${n}`,
    qrSelfOrder: 'QR Self-Order',
    staffCustomerMode: 'Staff Customer Mode',
    howToOrder: 'How to Order',
    back: 'Back',
    orderNow: 'Order Now',
    takeAnotherOrder: 'Take Another Order',
    newOrder: 'New Order',
    dismiss: 'Dismiss',
    reservedBadge: 'Reserved',
    reservationActive: 'Reservation Active',
    tableReservedTitle: (tableTitle) => `${tableTitle} Has Been Reserved`,
    tableReservedDesc:
      'This table is currently held for an upcoming or active reservation. Please check with our restaurant host or staff if you need assistance finding an open table.',
    tableField: 'Table',
    statusField: 'Status',
    seatingField: 'Seating',
    seatsOf: (occupied, total) => `${occupied} of ${total} seats`,
    reservedSeatingFallback: 'Reserved Seating',
    reservationRef: (id) => `Reservation Reference #${id}`,
    preOrderedItems: (count) => `${count} pre-ordered item(s) linked to this reservation.`,
    currentlyAvailableTables: 'Currently Available Tables',
    seatsCount: (count) => `${count} seats`,
    reservedFooterHint:
      'Please speak with our restaurant host or staff if you need seating assistance or updates on this reservation.',
    reservationNoticeFooter: 'Reservation Notice',
    dineInAndTakeout: 'Dine In & Takeout',
    kitchenDirect: 'Kitchen Direct',
    heroTitle: 'Crafted Fresh in Our Kitchen, Ordered Right From Your Table',
    heroDescription: (tableNumber) =>
      `Browse today's best-selling dishes, add special instructions for our chefs, and track your meal live${tableNumber !== null ? ` to Table ${tableNumber}` : ''}.`,
    activeOrderNotice: (orderId, statusLabel, tableLabel) =>
      `Active Order #${orderId} is currently ${statusLabel} for ${tableLabel}.`,
    statusInReview: 'in review (5-min confirmation window)',
    viewActiveOrder: 'View Active Order',
    getStartedToOrder: 'Get Started to Order',
    guestFavoritesToday: 'Guest Favorites Today',
    menuItemsCount: (count) => `${count} menu items`,
    popularRank: (rank, category) => `#${rank} Popular · ${category}`,
    freshDishesFallback: 'Fresh dishes ready to explore in our menu',
    liveStatus: 'Live Status',
    featureBrowseTitle: 'Browse & Customize',
    featureBrowseDesc: 'Slide categories, pick Dine In or Takeout, and add kitchen notes.',
    featureTrackingTitle: 'Live Order Tracking',
    featureTrackingDesc: 'Watch real-time updates from Pending to Ready and Delivered.',
    featurePaymentTitle: 'GCash or Cash',
    featurePaymentDesc: 'Pay conveniently once your freshly cooked food arrives.',
    selfOrderingPortal: (tableNumber) => `Table ${tableNumber} Self-Ordering Portal`,
    orderingGuide: 'Ordering Guide',
    howToOrderTitle: 'How to Order From Your Table in 6 Easy Steps',
    howToOrderDesc:
      'Browse our menu, send custom notes directly to the kitchen, and pay seamlessly after your food is served.',
    dineTakeoutBadge: 'Dine / Takeout',
    stepPrefix: (step) => `Step ${step}`,
    orderingSteps: [
      {
        step: '01',
        title: 'Choose Dine In or Takeout',
        description: (tableNumber) =>
          `Tap "Get Started to Order" and select whether you are dining at Table ${tableNumber} or packing your meal to go.`,
        hint: 'Available inside cart & checkout',
      },
      {
        step: '02',
        title: 'Browse & Slide Categories',
        description: () =>
          'Slide horizontally across Appetizers, Beef & Specialty, Desserts, and Beverages, or search directly by dish name.',
        hint: 'Swipeable menu filter bar',
      },
      {
        step: '03',
        title: 'Add Dishes & Special Notes',
        description: () =>
          'Tap Add on any item, adjust quantities inside your cart, and enter your name plus any special kitchen instructions.',
        hint: 'Allergies, spice level & extras',
      },
      {
        step: '04',
        title: 'Confirm Within 5 Minutes',
        description: () =>
          'Review your order and tap "Proceed to Order" before the 5-minute countdown ends so it is sent to the kitchen.',
        hint: 'Direct kitchen & cashier sync',
      },
      {
        step: '05',
        title: 'Track Live Order Status',
        description: () =>
          'Follow your Order Status Tracker in real time as it moves from Pending to Confirmed / Ready and Delivered.',
        hint: 'Live 3-stage progress updates',
      },
      {
        step: '06',
        title: 'Pay via GCash or Cash',
        description: () =>
          'Once your order is marked Delivered, settle your bill conveniently right from your table using GCash or Cash.',
        hint: 'Fast, contactless or table cash',
      },
    ],
    customKitchenRequestsTitle: 'Custom Kitchen Requests',
    customKitchenRequestsDesc:
      'Have allergies or spice preferences? Add them inside the Special Instructions box before submitting your cart.',
    transparentBillTitle: 'Transparent Bill Updates',
    transparentBillDesc:
      'If you ask our staff for extra add-ons at your table, any additional charge updates clearly inside your Order Status Tracker.',
    readyToOrderTitle: 'Ready to place your order?',
    readyToOrderDesc: (tableLabel) => `Explore our freshly cooked favorites for ${tableLabel}.`,
    backToWelcome: 'Back to Welcome',
    privacyPolicy: 'Privacy Policy',
    privacyPolicySubtitle: 'System & Guest Data Privacy',
    privacyPolicyBannerDesc:
      'How MPSU Espresso handles the details you provide when browsing the menu, confirming orders, and settling payments through our table self-ordering portal.',
    privacyPolicyUpdated: 'System Policy · Active Dining Session Notice',
    privacyHighlights: [
      'No Mandatory Account',
      '5-Min Review Protection',
      'Staff-Only Admin Access',
    ],
    privacySections: [
      {
        title: '1. Information You Provide When Ordering',
        summary: 'We collect only the details needed to prepare, track, and serve your meal accurately.',
        bullets: [
          'Guest Name (Optional): Entering your name is completely optional; if left blank, the system assigns a generic table or walk-in label.',
          'Order & Table Details: Selected dishes, quantities, VAT-inclusive totals (12% VAT), Dine In or Takeout choice, table assignment, and special kitchen instructions.',
          'Additional Items: When adding extra dishes to an active or delivered order, those items are appended to your existing table order.',
        ],
      },
      {
        title: '2. Payment & Receipt Handling',
        summary: 'Payment records are used strictly to verify settlement and issue accurate receipts.',
        bullets: [
          'Cash Settlement: Only records your selection to pay at the counter until staff confirm receipt of payment.',
          'GCash Payment: Your entered GCash account name and mobile number are attached to the order for verification; printed and digital receipt previews mask account numbers to the last 4 digits.',
          'Itemized Receipts: Completed orders display your ordered items, unit prices, subtotal, 12% VAT, any discounts or add-ons, and payment method.',
        ],
      },
      {
        title: '3. 5-Minute Confirmation Window & Auto-Cancel',
        summary: 'Every new self-order starts with a 5-minute review period before reaching the kitchen.',
        bullets: [
          'During the 5-minute window, you may cancel your order at any time or tap Proceed to Order to send it to staff.',
          'If Proceed to Order is not clicked before the countdown ends, the system automatically cancels the order and releases any reserved inventory or table occupancy.',
        ],
      },
      {
        title: '4. Browser Storage & Language Preferences',
        summary: 'No advertising trackers or third-party behavioral cookies are used in this portal.',
        bullets: [
          'Active Order Token: Your browser temporarily stores the active order ID for your scanned table so refreshing the page keeps your live order tracker accessible until settled or cancelled.',
          'Language Setting: Your selected language (English or Tagalog) is saved locally in your browser for convenience.',
        ],
      },
      {
        title: '5. Database Security, Staff Access & Retention',
        summary: 'Operational records are protected by role-based access control.',
        bullets: [
          'Database Storage: Orders, table statuses, and transaction totals are synchronized securely to the restaurant database so live kitchen updates work in real time.',
          'Role-Based Permissions: Only authorized restaurant staff and administrators can confirm orders, reconcile cash payments, manage inventory, export backups, or clear system records.',
          'Reserved Tables: Scanning a reserved table displays only general reservation status and nearby available tables without exposing private details of other guests.',
        ],
      },
      {
        title: '6. Corrections, Cancellations & Inquiries',
        summary: 'You remain in control of active orders and can request assistance at any time.',
        bullets: [
          'You may cancel an unconfirmed order directly during the 5-minute confirmation window.',
          'For table changes, merged table billing, reservation updates, or questions about your order record, please speak directly with our MPSU Espresso staff or cashier.',
        ],
      },
    ],
    privacyContactTitle: 'Questions About Your Order Data?',
    privacyContactDesc:
      'Please approach our MPSU Espresso cashier or dining staff anytime if you need help updating, cancelling, or reviewing a table record.',
    mostOrdered: (rank) => `Most Ordered #${rank}`,
    ordersCount: (count) => `${count} orders`,
    promoTopDrink: (name) => `Our #1 most ordered drink! Refresh your meal with freshly crafted ${name}.`,
    promoTopFood: (name) => `Our #1 guest favorite! Don't miss the crowd-pleasing ${name}, cooked fresh to order.`,
    promoDrinkFallback: (name, desc) =>
      `Cool down or warm up with a diner favorite — ${name}${desc ? `, ${desc.toLowerCase()}` : ''}.`,
    promoFoodFallback: (name, rank, desc) => {
      const taglines = [
        `Top-ordered kitchen signature: ${name}. Bold, authentic flavors loved by our guests.`,
        `Best-selling favorite! Treat your table to ${name} — freshly prepared in our kitchen.`,
        `Popular choice among diners: savor every bite of ${name}.`,
        `Highly recommended by guests — add ${name} to complete your dining experience.`,
      ];
      const line = taglines[rank % taglines.length];
      return desc ? `${line} (${desc})` : line;
    },
    availableMenu: 'Available Menu',
    itemCountLabel: (count) => `${count} ${count === 1 ? 'item' : 'items'}`,
    dineIn: 'Dine In',
    takeout: 'Takeout',
    searchPlaceholder: 'Search menu items...',
    allCategory: 'All',
    noMenuMatch: 'No menu items match your current filter.',
    showAllMenuItems: 'Show All Menu Items',
    inCart: (qty) => `${qty} in cart`,
    addToOrder: 'Add to Order',
    viewOrder: 'View Order',
    yourTableOrder: 'Your Table Order',
    cartEmpty: 'Your cart is empty.',
    assignTable: 'Assign Table',
    walkInNoTable: 'Walk-in / Counter (No Table)',
    orderType: 'Order Type',
    yourNameOptional: 'Your Name (Optional)',
    enterYourName: 'Enter your name',
    specialInstructionsOptional: 'Special Instructions (Optional)',
    specialInstructionsPlaceholder: 'e.g. Extra spicy, no onions',
    subtotal: 'Subtotal',
    vat12: 'VAT (12%)',
    totalAmount: 'Total Amount',
    placingOrder: 'Placing Order...',
    placeOrderBtn: 'Place Order (5-Min Confirm Window)',
    orderNumber: (id) => `Order #${id}`,
    reviewConfirmTitle: 'Review & Confirm Your Order',
    orderStatusTrackerTitle: 'Order Status Tracker',
    takeAnotherCustomerOrder: 'Take Another Customer Order',
    confirmWindowTitle: '5-Minute Confirmation Window',
    confirmWindowDesc:
      'Press Proceed to Order before the timer ends to send your order to the kitchen. If the timer expires without confirmation, your order will be automatically cancelled.',
    autoCancelsIn: 'Auto-Cancels In',
    cancelling: 'Cancelling...',
    cancelOrder: 'Cancel Order',
    sendingToKitchen: 'Sending to Kitchen...',
    proceedToOrder: 'Proceed to Order',
    step1Pending: '1. Pending',
    step1Sub: 'Awaiting confirmation',
    step2Confirmed: '2. Confirmed',
    step2Ready: '2. Ready',
    step2SubPreparing: 'Preparing food',
    step2SubReady: 'Ready to serve',
    step3Delivered: '3. Delivered',
    step3Sub: 'Settle at counter',
    orderedItems: 'Ordered Items',
    additionalCharge: 'Additional Charge',
    deliveredThankYouTitle: 'Thank You for Dining With MPSU Espresso!',
    deliveredThankYouDesc: (tableStr) => `Your order for ${tableStr} has been delivered. Please settle your bill of`,
    proceedToPayment: 'Proceed to Payment',
    selectPaymentMethod: 'Select your preferred payment method below:',
    gcashAccountName: 'GCash Account Name',
    gcashMobileNumber: 'GCash Mobile Number',
    processingPayment: 'Processing Payment...',
    payAmountNow: (amount) => `Pay ${amount} Now`,
    settleCashTitle: 'Settle Cash Bill at the Counter',
    settleCashDesc: (amount) =>
      `Thank you for ordering! Please settle your bill of ${amount} at the counter. Our admin will confirm your payment once received.`,
    waitingCounterConfirm: 'Waiting for admin confirmation at the counter...',
    confirmWindowFooterHint:
      'Click Proceed to Order before the 5-minute countdown ends, or your order will be automatically cancelled.',
    paymentUnlockHint: 'Payment option will unlock once your order is confirmed and delivered to your table.',
    cancelledExpiredNotice:
      'Your order was automatically cancelled because Proceed to Order was not clicked before the 5-minute timer ended.',
    cancelledManualNotice: 'Your order was cancelled before being sent to the kitchen.',
    orderSettledVia: (id, method) => `Order #${id} · Settled via ${method}`,
    thankYouDiningTitle: 'Thank You for Dining With Us!',
    thankYouDiningDesc: (name, amount) =>
      `We appreciate your visit to MPSU Espresso, ${name}. Your bill of ${amount} has been settled.`,
    orderAgain: 'Order Again',
    digitalReceiptTitle: 'Order Receipt',
    customerField: 'Customer',
    typeField: 'Type',
    paymentField: 'Payment',
    discountField: 'Discount',
    moneyReceivedField: 'Money Received',
    changeField: 'Change',
    wantSomethingElse: 'Want to add more dishes to your meal?',
    wantSomethingElseDesc:
      'Browse our menu to add extra dishes or drinks to this order. New items sync directly to our kitchen.',
    orderAdditionalItems: 'Order Additional Items',
    addingToOrderBanner: (id) => `Adding additional items to Order #${id}`,
    addingToOrderSub: 'Items you add here will be added to your existing order and sent straight to the kitchen.',
    backToOrder: 'Back to Order',
    additionalOrderTitle: 'Add to Existing Order',
    currentOrderBalance: 'Previous Order Balance',
    additionalItemsTotal: 'Additional Items (incl. VAT)',
    newCombinedTotal: 'New Combined Total',
    additionalNotesPlaceholder: 'e.g. Extra rice with chili on the side',
    addToExistingOrderBtn: 'Send Additional Items to Kitchen',
    addingToOrderBtn: 'Adding to Order...',
    defaultTableGuest: (tableNum) => `Table ${tableNum} Guest`,
    defaultWalkInGuest: 'Walk-in Guest',
    categories: {},
  },
  tl: {
    languageName: 'Tagalog',
    switchLabel: 'Wika',
    restaurantName: 'MPSU Espresso',
    walkInCounter: 'Walk-in / Counter',
    tableLabel: (n) => `Mesa ${n}`,
    qrSelfOrder: 'QR Self-Order',
    staffCustomerMode: 'Mode ng Staff para sa Bisita',
    howToOrder: 'Paano Umorder',
    back: 'Bumalik',
    orderNow: 'Umorder Na',
    takeAnotherOrder: 'Kumuha ng Ibang Order',
    newOrder: 'Bagong Order',
    dismiss: 'Isara',
    reservedBadge: 'Nakareserba',
    reservationActive: 'Aktibo ang Reserbasyon',
    tableReservedTitle: (tableTitle) => `Nakareserba na ang ${tableTitle}`,
    tableReservedDesc:
      'Ang mesang ito ay kasalukuyang nakalaan para sa isang paparating o aktibong reserbasyon. Mangyaring makipag-ugnayan sa aming host o staff kung kailangan mo ng tulong sa paghahanap ng bakanteng mesa.',
    tableField: 'Mesa',
    statusField: 'Estado',
    seatingField: 'Upuan',
    seatsOf: (occupied, total) => `${occupied} sa ${total} upuan`,
    reservedSeatingFallback: 'Nakareserbang Upuan',
    reservationRef: (id) => `Sanggunian ng Reserbasyon #${id}`,
    preOrderedItems: (count) => `${count} paunang inorder na putahe ang nakakabit sa reserbasyong ito.`,
    currentlyAvailableTables: 'Mga Bakanteng Mesa Ngayon',
    seatsCount: (count) => `${count} upuan`,
    reservedFooterHint:
      'Mangyaring makipag-usap sa aming restaurant host o staff kung kailangan mo ng tulong sa upuan o update sa reserbasyong ito.',
    reservationNoticeFooter: 'Abiso sa Reserbasyon',
    dineInAndTakeout: 'Dine In at Takeout',
    kitchenDirect: 'Direkta sa Kusina',
    heroTitle: 'Bagong Luto sa Aming Kusina, Umorder Direkta Mula sa Iyong Mesa',
    heroDescription: (tableNumber) =>
      `Tingnan ang mga paboritong putahe ngayon, magdagdag ng espesyal na tagubilin para sa aming kusinero, at subaybayan ang iyong order nang live${tableNumber !== null ? ` sa Mesa ${tableNumber}` : ''}.`,
    activeOrderNotice: (orderId, statusLabel, tableLabel) =>
      `Ang Aktibong Order #${orderId} ay kasalukuyang ${statusLabel} para sa ${tableLabel}.`,
    statusInReview: 'sinusuri (5-minutong palugit)',
    viewActiveOrder: 'Tingnan ang Aktibong Order',
    getStartedToOrder: 'Magsimulang Umorder',
    guestFavoritesToday: 'Mga Paborito Ngayon',
    menuItemsCount: (count) => `${count} putahe`,
    popularRank: (rank, category) => `#${rank} Sikat · ${category}`,
    freshDishesFallback: 'Mga bagong lutong putahe na handang tikman sa aming menu',
    liveStatus: 'Live na Estado',
    featureBrowseTitle: 'Maghanap at Mag-customize',
    featureBrowseDesc: 'Mag-swipe ng mga kategorya, pumili ng Dine In o Takeout, at magdagdag ng tala.',
    featureTrackingTitle: 'Live na Pagsubaybay',
    featureTrackingDesc: 'Sundan ang real-time na update mula Nakabinbin hanggang Handa at Naihatid.',
    featurePaymentTitle: 'GCash o Cash',
    featurePaymentDesc: 'Magbayad nang madali kapag dumating na ang bagong lutong pagkain.',
    selfOrderingPortal: (tableNumber) => `Mesa ${tableNumber} Portal sa Pag-order`,
    orderingGuide: 'Gabay sa Pag-order',
    howToOrderTitle: 'Paano Umorder Mula sa Iyong Mesa sa 6 na Madaling Hakbang',
    howToOrderDesc:
      'Maghanap sa aming menu, magpadala ng espesyal na tagubilin sa kusina, at magbayad nang maayos pagkatapos maihain ang pagkain.',
    dineTakeoutBadge: 'Dine / Takeout',
    stepPrefix: (step) => `Hakbang ${step}`,
    orderingSteps: [
      {
        step: '01',
        title: 'Pumili ng Dine In o Takeout',
        description: (tableNumber) =>
          `Pindutin ang "Magsimulang Umorder" at piliin kung kakain ka sa Mesa ${tableNumber} o ibabalot ang iyong pagkain (Takeout).`,
        hint: 'Makikita sa cart at checkout',
      },
      {
        step: '02',
        title: 'Maghanap sa mga Kategorya',
        description: () =>
          'I-slide pahalang ang Pampagana, Baka at Espesyal, Panghimagas, at Inumin, o direktang maghanap gamit ang pangalan ng putahe.',
        hint: 'Nai-swipe na bar ng menu',
      },
      {
        step: '03',
        title: 'Magdagdag ng Putahe at Tala',
        description: () =>
          'Pindutin ang Idagdag sa anumang putahe, ayusin ang dami sa cart, at ilagay ang iyong pangalan at espesyal na hiling sa kusina.',
        hint: 'Allergy, anghang at dagdag',
      },
      {
        step: '04',
        title: 'Kumpirmahin Bago Matapos ang 5 Minuto',
        description: () =>
          'Suriin ang iyong order at pindutin ang "Ituloy ang Order" bago matapos ang 5-minutong timer upang maipadala sa kusina.',
        hint: 'Direktang konektado sa kusina',
      },
      {
        step: '05',
        title: 'Subaybayan ang Estado ng Order',
        description: () =>
          'Sundan ang Tagasubaybay ng Order nang real-time mula Nakabinbin hanggang Kumpirmado / Handa at Naihatid Na.',
        hint: 'Live na 3-yugtong update',
      },
      {
        step: '06',
        title: 'Magbayad Gamit ang GCash o Cash',
        description: () =>
          'Kapag Naihatid Na ang iyong order, magbayad nang maginhawa mula sa iyong mesa gamit ang GCash o Cash.',
        hint: 'Mabilis, contactless o cash',
      },
    ],
    customKitchenRequestsTitle: 'Espesyal na Hiling sa Kusina',
    customKitchenRequestsDesc:
      'May allergy o nais na antas ng anghang? Ilagay ang mga ito sa kahon ng Espesyal na Tagubilin bago isumite ang cart.',
    transparentBillTitle: 'Malinaw na Update sa Bill',
    transparentBillDesc:
      'Kung humiling ka ng dagdag na order sa aming staff, agad na makikita ang anumang karagdagang bayad sa iyong Tagasubaybay ng Order.',
    readyToOrderTitle: 'Handa ka na bang umorder?',
    readyToOrderDesc: (tableLabel) => `Tuklasin ang aming mga bagong lutong paborito para sa ${tableLabel}.`,
    backToWelcome: 'Bumalik sa Simula',
    privacyPolicy: 'Patakaran sa Privacy',
    privacyPolicySubtitle: 'Privacy ng Sistema at Datos ng Bisita',
    privacyPolicyBannerDesc:
      'Kung paano pinangangasiwaan ng MPSU Espresso ang impormasyong ibinibigay mo habang tumitingin sa menu, nagkukumpirma ng order, at nagbabayad gamit ang table self-ordering portal.',
    privacyPolicyUpdated: 'Patakaran ng Sistema · Abiso para sa Aktibong Pag-order',
    privacyHighlights: [
      'Hindi Kailangan ng Account',
      '5-Minutong Proteksyon sa Review',
      'Awtorisadong Staff Lang',
    ],
    privacySections: [
      {
        title: '1. Impormasyong Kinokolekta Habang Umorder',
        summary: 'Kinokolekta lamang namin ang mga detalyeng kailangan upang maihanda at masubaybayan ang iyong pagkain.',
        bullets: [
          'Pangalan ng Bisita (Opsyonal): Hindi sapilitan ang paglalagay ng pangalan; kung iiwang blangko, gagamit ang sistema ng karaniwang label ng mesa o walk-in.',
          'Detalye ng Order at Mesa: Mga napiling putahe, dami, presyong may 12% VAT, uri ng order (Dine In o Takeout), numero ng mesa, at espesyal na tagubilin sa kusina.',
          'Karagdagang Order: Kapag umorder ng dagdag na putahe pagkatapos maihatid, idinaragdag ito sa kasalukuyang order ng iyong mesa.',
        ],
      },
      {
        title: '2. Pangangasiwa sa Bayad at Resibo',
        summary: 'Ang mga talaan ng bayad ay ginagamit lamang upang kumpirmahin ang bayad at makapagbigay ng tamang resibo.',
        bullets: [
          'Pagbabayad ng Cash: Itinatala lamang ang napiling cash payment hanggang sa makumpirma ng staff sa counter ang natanggap na bayad.',
          'Pagbabayad Gamit ang GCash: Ang inilagay na pangalan sa GCash at numero ay ikinakabit sa order para sa beripikasyon; sa mga printed at digital na resibo, ang huling 4 na numero lamang ang ipinapakita.',
          'Detalyadong Resibo: Makikita sa nakumpletong order ang listahan ng mga inorder na pagkain, presyo, subtotal, 12% VAT, diskwento o dagdag na bayad, at paraan ng pagbabayad.',
        ],
      },
      {
        title: '3. 5-Minutong Palugit at Awtomatikong Kanselasyon',
        summary: 'Ang bawat bagong self-order ay may 5-minutong pagsusuri bago maipadala sa kusina.',
        bullets: [
          'Sa loob ng 5 minuto, maaari mong kanselahin ang iyong order anumang oras o pindutin ang Ituloy ang Order upang maipadala ito sa kusina.',
          'Kapag natapos ang timer nang hindi pinipindot ang Ituloy ang Order, awtomatikong ikakansela ng sistema ang order at ibabalik ang nakalaang stock at katayuan ng mesa.',
        ],
      },
      {
        title: '4. Imbakan sa Browser at Piniling Wika',
        summary: 'Walang third-party tracking o advertising cookies na ginagamit sa portal na ito.',
        bullets: [
          'Aktibong Order ID: Pansamantalang sine-save sa iyong browser ang aktibong order ID ng iyong mesa upang manatiling nakikita ang Order Status Tracker kahit i-refresh ang pahina, at awtomatiko itong binubura kapag bayad o kanselado na.',
          'Piniling Wika: Ang napili mong wika (English o Tagalog) ay lokal na nakatago sa iyong browser para sa susunod na pagtingin.',
        ],
      },
      {
        title: '5. Seguridad ng Database at Access ng Staff',
        summary: 'Pinoprotektahan ang mga talaan ng order gamit ang role-based na seguridad.',
        bullets: [
          'Database Sync: Ligtas na sini-sync ang mga order, estado ng mesa, at bayad sa database ng restawran para sa real-time na update ng kusina.',
          'Limitadong Access: Tanging mga awtorisadong staff at admin lamang ang maaaring kumumpirma ng order, mag-ayos ng imbentaryo, mag-export ng backup, o magbura ng rekord ng sistema.',
          'Mga Nakareserbang Mesa: Kapag nag-scan ng nakareserbang mesa, pangkalahatang estado ng reserbasyon at mga bakanteng mesa lamang ang ipinapakita.',
        ],
      },
      {
        title: '6. Pagbabago, Kanselasyon at Katanungan',
        summary: 'May kontrol ka sa iyong aktibong order at maaaring humingi ng tulong sa staff.',
        bullets: [
          'Maaari mong kanselahin nang direkta ang hindi pa nakukumpirmang order habang nasa 5-minutong palugit.',
          'Para sa paglipat o pagsasama ng mesa, update sa reserbasyon, o katanungan tungkol sa iyong talaan, makipag-ugnayan lamang sa aming staff o kahera sa MPSU Espresso.',
        ],
      },
    ],
    privacyContactTitle: 'May Tanong Tungkol sa Iyong Datos?',
    privacyContactDesc:
      'Mangyaring lumapit sa kahera o staff ng MPSU Espresso kung kailangan mo ng tulong sa pagbabago, pagkansela, o pagsusuri ng talaan ng iyong mesa.',
    mostOrdered: (rank) => `Pinaka-inorder #${rank}`,
    ordersCount: (count) => `${count} order`,
    promoTopDrink: (name) => `Ang aming #1 na pinaka-inorder na inumin! Magpalamig gamit ang bagong timplang ${name}.`,
    promoTopFood: (name) => `Ang aming #1 paborito ng mga bisita! Huwag palampasin ang masarap na ${name}, bagong luto.`,
    promoDrinkFallback: (name, desc) =>
      `Magpalamig o magpainit gamit ang paboritong inumin — ${name}${desc ? `, ${desc.toLowerCase()}` : ''}.`,
    promoFoodFallback: (name, rank, desc) => {
      const taglines = [
        `Pinaka-inorder na espesyal ng kusina: ${name}. Masarap at tunay na lasa na gustong-gusto ng mga bisita.`,
        `Pinakamabentang paborito! I-treat ang iyong mesa ng ${name} — bagong handa sa aming kusina.`,
        `Sikat na pagpipilian ng mga kumakain: lasapin ang bawat kagat ng ${name}.`,
        `Lubos na inirerekomenda ng mga bisita — idagdag ang ${name} sa iyong kainan.`,
      ];
      const line = taglines[rank % taglines.length];
      return desc ? `${line} (${desc})` : line;
    },
    availableMenu: 'Mga Available na Putahe',
    itemCountLabel: (count) => `${count} putahe`,
    dineIn: 'Dine In',
    takeout: 'Takeout',
    searchPlaceholder: 'Maghanap ng pagkain o inumin...',
    allCategory: 'Lahat',
    noMenuMatch: 'Walang nahanap na putahe sa iyong napiling filter.',
    showAllMenuItems: 'Ipakita Lahat ng Putahe',
    inCart: (qty) => `${qty} nasa cart`,
    addToOrder: 'Idagdag sa Order',
    viewOrder: 'Tingnan ang Order',
    yourTableOrder: 'Iyong Order sa Mesa',
    cartEmpty: 'Walang laman ang iyong cart.',
    assignTable: 'Italaga sa Mesa',
    walkInNoTable: 'Walk-in / Counter (Walang Mesa)',
    orderType: 'Uri ng Order',
    yourNameOptional: 'Iyong Pangalan (Opsyonal)',
    enterYourName: 'Ilagay ang iyong pangalan',
    specialInstructionsOptional: 'Espesyal na Tagubilin (Opsyonal)',
    specialInstructionsPlaceholder: 'hal. Dagdag anghang, walang sibuyas',
    subtotal: 'Subtotal',
    vat12: 'VAT (12%)',
    totalAmount: 'Kabuuang Halaga',
    placingOrder: 'Ipinapadala ang Order...',
    placeOrderBtn: 'I-place ang Order (5-Min Kumpirmasyon)',
    orderNumber: (id) => `Order #${id}`,
    reviewConfirmTitle: 'Suriin at Kumpirmahin ang Iyong Order',
    orderStatusTrackerTitle: 'Tagasubaybay ng Estado ng Order',
    takeAnotherCustomerOrder: 'Kumuha ng Ibang Order',
    confirmWindowTitle: '5-Minutong Palugit sa Pagkumpirma',
    confirmWindowDesc:
      'Pindutin ang Ituloy ang Order bago matapos ang timer upang maipadala ang iyong order sa kusina. Kapag natapos ang timer nang walang kumpirmasyon, awtomatikong makakansela ang iyong order.',
    autoCancelsIn: 'Makakansela Sa',
    cancelling: 'Kinakansela...',
    cancelOrder: 'Kanselahin ang Order',
    sendingToKitchen: 'Ipinapadala sa Kusina...',
    proceedToOrder: 'Ituloy ang Order',
    step1Pending: '1. Nakabinbin',
    step1Sub: 'Naghihintay ng kumpirmasyon',
    step2Confirmed: '2. Kumpirmado',
    step2Ready: '2. Handa Na',
    step2SubPreparing: 'Inihahanda ang pagkain',
    step2SubReady: 'Handa nang ihain',
    step3Delivered: '3. Naihatid Na',
    step3Sub: 'Magbayad sa counter',
    orderedItems: 'Mga Inorder na Putahe',
    additionalCharge: 'Karagdagang Bayad',
    deliveredThankYouTitle: 'Maraming Salamat sa Pagkain sa MPSU Espresso!',
    deliveredThankYouDesc: (tableStr) =>
      `Naihatid na ang iyong order para sa ${tableStr}. Mangyaring bayaran ang iyong bill na`,
    proceedToPayment: 'Magpatuloy sa Pagbabayad',
    selectPaymentMethod: 'Piliin ang nais mong paraan ng pagbabayad sa ibaba:',
    gcashAccountName: 'Pangalan sa GCash Account',
    gcashMobileNumber: 'Numero ng GCash',
    processingPayment: 'Pinoproseso ang Bayad...',
    payAmountNow: (amount) => `Magbayad ng ${amount} Ngayon`,
    settleCashTitle: 'Magbayad ng Cash sa Counter',
    settleCashDesc: (amount) =>
      `Salamat sa pag-order! Mangyaring bayaran ang iyong bill na ${amount} sa counter. Kukumpirmahin ng aming admin ang iyong bayad kapag natanggap na.`,
    waitingCounterConfirm: 'Naghihintay ng kumpirmasyon ng admin sa counter...',
    confirmWindowFooterHint:
      'Pindutin ang Ituloy ang Order bago matapos ang 5-minutong countdown, kundi awtomatikong makakansela ang iyong order.',
    paymentUnlockHint:
      'Magbubukas ang opsyon sa pagbabayad kapag nakumpirma at naihatid na sa iyong mesa ang order.',
    cancelledExpiredNotice:
      'Awtomatikong nakansela ang iyong order dahil hindi napindot ang Ituloy ang Order bago matapos ang 5-minutong timer.',
    cancelledManualNotice: 'Nakansela ang iyong order bago pa ito maipadala sa kusina.',
    orderSettledVia: (id, method) => `Order #${id} · Binayaran gamit ang ${method}`,
    thankYouDiningTitle: 'Maraming Salamat sa Pagkain sa Amin!',
    thankYouDiningDesc: (name, amount) =>
      `Pinahahalagahan namin ang iyong pagbisita sa MPSU Espresso, ${name}. Nabayaran na ang iyong bill na ${amount}.`,
    orderAgain: 'Umorder Muli',
    digitalReceiptTitle: 'Resibo ng Order',
    customerField: 'Bisita',
    typeField: 'Uri',
    paymentField: 'Bayad',
    discountField: 'Diskwento',
    moneyReceivedField: 'Tinanggap na Pera',
    changeField: 'Sukli',
    wantSomethingElse: 'Nais mo bang magdagdag ng iba pang putahe?',
    wantSomethingElseDesc:
      'Tingnan ang aming menu upang magdagdag ng pagkain o inumin sa order na ito. Diretso itong ipapadala sa aming kusina.',
    orderAdditionalItems: 'Umorder ng Karagdagang Putahe',
    addingToOrderBanner: (id) => `Nagdadagdag ng karagdagang putahe sa Order #${id}`,
    addingToOrderSub: 'Ang mga idadagdag mong putahe ay isasama sa iyong kasalukuyang order at ipapadala sa kusina.',
    backToOrder: 'Bumalik sa Order',
    additionalOrderTitle: 'Idagdag sa Kasalukuyang Order',
    currentOrderBalance: 'Nakaraang Balanse ng Order',
    additionalItemsTotal: 'Karagdagang Putahe (kasama ang VAT)',
    newCombinedTotal: 'Bagong Kabuuang Halaga',
    additionalNotesPlaceholder: 'hal. Dagdag kanin, hiwalay ang sili',
    addToExistingOrderBtn: 'Ipadala ang Karagdagang Order sa Kusina',
    addingToOrderBtn: 'Idinadagdag sa Order...',
    defaultTableGuest: (tableNum) => `Bisita sa Mesa ${tableNum}`,
    defaultWalkInGuest: 'Walk-in na Bisita',
    categories: CATEGORY_TRANSLATIONS_TL,
  },
};

export const translateCategory = (category: string, lang: CustomerLanguage): string => {
  if (lang === 'en') return category;
  return CATEGORY_TRANSLATIONS_TL[category] || category;
};
