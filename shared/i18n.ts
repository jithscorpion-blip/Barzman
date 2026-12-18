// Shared copy for the website, back office and mobile app. Keep keys in sync in both languages.
export type Lang = 'en' | 'ar';

const en = {
  brandTag: 'for every moment',
  nav_shop: 'Shop',
  nav_subscribe: 'Subscriptions',
  nav_how: 'How it works',
  nav_orders: 'Orders',
  nav_account: 'Account',
  nav_home: 'Home',
  signIn: 'Sign in',
  signOut: 'Sign out',
  heroTitle: 'Water on your doorstep, on your schedule',
  heroSub: 'Order once or subscribe. Pick any day and one of three time slots, we collect your empties and you track the van live.',
  checkArea: 'Check delivery to your area',
  seeDays: 'See delivery days',
  deliversOn: 'Delivers on',
  how1t: 'Order or subscribe', how1d: 'App or website. Pay by card, wallet or cash on delivery.',
  how2t: 'Pick a day and slot', how2d: 'Three slots every day. A slot closes once the vans are full, so the time you book is a time we can keep.',
  how3t: 'Track the van live', how3d: 'See the driver on the map and your arrival time.',
  how4t: 'Swap your empties', how4d: 'Hand over empties; your bottle balance updates instantly.',
  gallonTitle: '5 Gallon bottles for home and office',
  gallonSub: 'Two ways to get your 5-gallon water. Both fit standard coolers and dispensers.',
  bestValue: 'Best value', noReturn: 'No return needed',
  shopWater: 'Shop water', seeAll: 'See all products',
  add: 'Add', subscribe: 'Subscribe', orderNow: 'Order now',
  neverRunOut: 'Never run out',
  neverRunOutSub: 'Choose bottles and frequency. Pick your day and slot, we swap your empties. Pause or change any time.',
  startSub: 'Start a subscription',
  chipBottles: 'Empty-bottle balance in the app', chipWallet: 'Wallet and coupon books', chipTrack: 'Live van tracking',
  bizTitle: 'Offices and businesses', bizSub: 'Coolers and dispensers, monthly statements, credit terms and one account for every branch.',
  talkTeam: 'Talk to our team',
  appTitle: 'Get the Barzman app', appSub: 'Order, swap empties and track your van from your phone. iOS and Android.',
  demoNote: 'Demo build with test data and test payments. Not a live service.',
  all: 'All', gallons: '5 Gallon', bottles: '12L', packs: 'Packs',
  cart: 'Cart', cartEmpty: 'Your cart is empty.', items: 'items', checkout: 'Checkout',
  deliveryAddress: 'Delivery address', deliveryDay: 'Delivery day', timeSlot: 'Time slot',
  payWith: 'Pay with', wallet: 'Wallet', card: 'Card', cod: 'Cash on delivery',
  cardNumber: 'Card number', testCardHint: 'Test card 4242 4242 4242 4242. Use 4000 0000 0000 0002 to see a decline.',
  goods: 'Water', deposit: 'Bottle deposit (refundable)', total: 'Total',
  swapNote: 'Swap {e} empties with the driver.', depositNote: '{n} new returnable bottle(s) carry a refundable deposit.',
  placeOrder: 'Place order', placing: 'Placing order…',
  addAddress: 'Add address', area: 'Area', building: 'Building / villa', notes: 'Directions for the driver', label: 'Label',
  save: 'Save',
  phone: 'Mobile number', sendCode: 'Send code', code: 'Verification code', verify: 'Verify', yourName: 'Your name',
  demoCode: 'Demo code: {c}', demoLogin: 'Use demo account',
  orders: 'Your orders', noOrders: 'No orders yet.', order: 'Order', viewOrder: 'View',
  status_placed: 'Order placed', status_confirmed: 'Order confirmed', status_loaded: 'Loaded on van',
  status_out_for_delivery: 'Out for delivery', status_delivered: 'Delivered', status_cancelled: 'Cancelled', status_failed: 'Delivery failed',
  pay_pending: 'Payment pending', pay_paid: 'Paid', pay_refunded: 'Refunded',
  arriving: 'Arriving {t}', onTheWay: 'On the way · {n} stops before you', driver: 'Driver', van: 'Van',
  cancelOrder: 'Cancel order', keepEmpties: 'Keep {n} empties ready',
  emptiesWithYou: 'Empty bottles with you', depositHeld: 'Deposit held', walletBalance: 'Wallet balance',
  topUp: 'Top up', topUpWallet: 'Top up wallet', amount: 'Amount',
  bottleLedger: 'Bottle history', walletLedger: 'Wallet history',
  nextDelivery: 'Next delivery', subscription: 'Subscription', manage: 'Manage', orderAgain: 'Order again',
  greeting: 'Hello', deliverTo: 'Deliver to',
  subTitle: 'Water subscription', bottlesPerDelivery: 'Bottles per delivery', howOften: 'How often',
  weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly', deliveryDayArea: 'Delivery day',
  perDelivery: 'Per delivery', startSubscription: 'Start subscription', product: 'Product',
  activeSub: 'Active subscription', pause: 'Pause', resume: 'Resume', cancel: 'Cancel', paused: 'Paused', active: 'Active',
  nextOn: 'Next on {d}', swapEach: 'Swap: return {n} empties to the driver at each delivery.',
  returnableVs: 'Returnable vs disposable',
  returnableVsBody: 'Returnable: refundable deposit on your first bottle, then swap empties each delivery. Disposable: no deposit, nothing to return.',
  signInToContinue: 'Sign in to continue', back: 'Back',
  err_insufficient_wallet: 'Wallet balance is too low. Top up or pick another payment.',
  err_card_declined: 'Test card declined.', err_card_invalid: 'Card number is not valid.',
  err_wrong_code: 'Wrong code.', err_generic: 'Something went wrong. Try again.',
  orderPlaced: 'Order placed', subStarted: 'Subscription started. Your first delivery is booked.',
  days: 'Sun,Mon,Tue,Wed,Thu,Fri,Sat',
  account: 'Account', language: 'Language',
  // back office
  bo_title: 'Back office', bo_orders: 'Order queue', bo_customers: 'Customers', bo_password: 'Back-office password',
  bo_today: 'Today', bo_open: 'Open', bo_dueToday: 'Due today', bo_emptiesToCollect: 'Empties to collect',
  bo_activeSubs: 'Active subscriptions', bo_bottlesOut: 'Bottles at customers', bo_runSubs: 'Generate subscription orders',
  bo_next: 'Move to', bo_deliver: 'Mark delivered', bo_emptiesCollected: 'Empties collected', bo_filterDate: 'Delivery date',
  bo_route: 'Route', bo_customer: 'Customer', bo_items: 'Items', bo_payment: 'Payment', bo_status: 'Status',
  bo_fail: 'Mark failed', bo_refresh: 'Refresh',
  addressBook: 'Saved addresses', newAddress: 'New address', editAddress: 'Edit address', useMyLocation: 'Use my current location',
  locating: 'Finding you…', pinHint: 'Drag the pin or tap the map to the exact door.', locationDenied: 'Location permission was refused. Move the pin by hand.',
  areaMatched: '{a} · delivery every day', outsideArea: 'This pin is outside our delivery areas.',
  labelHome: 'Home', labelOffice: 'Office', labelOther: 'Other', flat: 'Building, villa, flat', makeDefault: 'Set as default',
  isDefault: 'Default', edit: 'Edit', remove: 'Remove', saveAddress: 'Save address', addressName: 'Name for this address',
  openInMaps: 'Open in Maps', noPin: 'No map pin', choose: 'Choose',
  err_outside_area: 'That location is outside our delivery areas.', err_address_in_use: 'This address has an open order or subscription.',
  err_too_many_addresses: 'You can save up to 10 addresses.', err_area_required: 'Set a pin on the map first.',
  vatIncluded: 'Includes VAT 5%', depositNoVat: 'Bottle deposit (refundable, not subject to VAT)', einvoiceQr: 'E-invoice QR (issued after go-live)',
  nsPending: 'NetSuite: Pending', nsPlaceholder: 'Placeholder: NetSuite is not connected in this demo', reasonCode: 'Reason',
  reason_not_home: 'Customer not at home', reason_wrong_address: 'Wrong or unclear address', reason_refused: 'Customer refused delivery',
  reason_van_issue: 'Van breakdown or delay', reason_out_of_stock: 'Out of stock on van', reason_customer_request: 'Customer asked to cancel',
  reason_duplicate: 'Duplicate order', reason_payment: 'Payment problem', err_reason_required: 'Pick a reason first.',
  // slots, stock, planning
  slotsDaily: 'Delivery every day in {n} time slots', slot_open: 'Open', slot_few: 'Few left', slot_full: 'Full', slot_closed: 'Closed',
  slotHint: 'Full slots close automatically, and every slot closes {h} hours before it starts.', noSlots: 'No open slots in the booking window. Try fewer items or call us.',
  outOfStock: 'Out of stock', onlyLeft: 'Only {n} left',
  help: 'Help', helpTitle: 'Help and support', helpSub: 'Chat with our assistant, or call us.', callUs: 'Call us',
  demoContact: 'Demo number. Replaced with Barzman customer service before launch.', chatPlaceholder: 'Type your question', send: 'Send',
  reportProblem: 'Get help with this order', myRequests: 'My help requests', ticketCreated: 'Request {n} sent. Our team will call you back ({h}).',
  pickTopic: 'What is it about?', addNote: 'Add a note (optional)', submitRequest: 'Send to our team', you: 'You', assistant: 'Barzman assistant',
  bot_q_menu: 'Main menu', bot_q_order_status: 'Where is my order?', bot_q_next_slot: 'Next delivery slot', bot_q_balances: 'My balances',
  bot_q_delivery_fee: 'Delivery fee', bot_q_offers: 'Offers', bot_q_deposit_info: 'How the deposit works', bot_q_cancel_change: 'Cancel or change',
  bot_q_talk_person: 'Talk to a person',
  topic_late_delivery: 'Late delivery', topic_missing_item: 'Missing item', topic_damaged_bottle: 'Damaged bottle', topic_wrong_item: 'Wrong item',
  topic_billing: 'Payment or bill', topic_deposit_empties: 'Deposit or empties', topic_other: 'Something else',
  ticket_open: 'Open', ticket_in_progress: 'In progress', ticket_resolved: 'Resolved',
  bo_support: 'Help requests', bo_resolve: 'Resolve', bo_startWork: 'Start', bo_resolutionNote: 'Resolution note', bo_noTickets: 'No help requests.',
  bo_fromChat: 'Chat transcript', bo_topic: 'Topic', err_note_required: 'Please add a short note.',
  deliveryFee: 'Delivery (VAT included)', freeDelivery: 'Free', addForFreeDelivery: 'Add {a} more for free delivery',
  freeDeliveryFrom: 'Free delivery on orders from {a}', freeItem: 'Free', bundles: 'Bundles', bundleOf: '{n} bottles in one pack',
  bo_offers: 'Offers', bo_bundles: 'Bundles', bo_promotions: 'Promotions', bo_newBundle: 'New bundle', bo_newPromotion: 'New promotion',
  bo_baseProduct: 'Product in the pack', bo_bundleQty: 'Units per pack', bo_priceOmr: 'Price (OMR, VAT incl.)', bo_buyQty: 'Buy',
  bo_freeQty: 'Get free', bo_freeProduct: 'Free product', bo_sameProduct: 'Same product', bo_startsOn: 'From', bo_endsOn: 'Until',
  bo_name: 'Name', bo_create: 'Create', bo_offersHint: 'Bundles ship as units of their product and use its stock. Promotions add the free units to the order automatically; free units use stock and van space. Delivery fee and free-delivery threshold are in Settings.',
  set_deliveryFeeBaisa: 'Delivery fee (baisa, VAT incl.)', set_freeDeliveryFromBaisa: 'Free delivery from (baisa of goods)',
  err_bundle_exists: 'A bundle of that product and size already exists.', err_promotion_not_found: 'Promotion not found.', err_product_not_found: 'Product not found.',
  err_out_of_stock: 'An item in your cart just ran out of stock. Your cart has been updated.', err_slot_full: 'That slot just filled up. Pick another one.',
  err_slot_closed: 'That slot is closed now. Pick another one.', err_slot_not_available: 'That slot is not available. Pick another one.',
  err_customer_on_hold: 'Your account is on hold. Please call us.',
  bo_planning: 'Planning', bo_stock: 'Stock', bo_roster: 'Driver roster', bo_settings: 'Settings', bo_warehouse: 'Warehouse',
  bo_replan: 'Auto re-plan', bo_freeze: 'Freeze run', bo_unfreeze: 'Unfreeze', bo_frozen: 'Frozen', bo_loadSheet: 'Load sheet',
  bo_stops: 'Stops', bo_timeUsed: '{u} of {w} min', bo_efUsed: 'EF {u} of {c}', bo_over: 'Over by {n}', bo_unassigned: 'Not on a van',
  bo_offDuty: 'Off duty', bo_moveTo: 'Move to van', bo_eta: 'ETA', bo_back: 'Back', bo_print: 'Print',
  bo_onHand: 'On hand', bo_reserved: 'Reserved', bo_available: 'Available', bo_upp: 'Units per pallet', bo_ef: 'EF',
  bo_adjust: 'Stock movement', bo_qty: 'Quantity (+ in, − out)', bo_post: 'Post', bo_movements: 'Recent movements',
  stock_production_receipt: 'Production receipt', stock_count_correction: 'Count correction', stock_damage: 'Damaged', stock_expiry: 'Expired', stock_transfer: 'Transfer',
  bo_code: 'Code', bo_type: 'Type', ctype_home: 'Home', ctype_office: 'Office', ctype_b2b: 'Business',
  cstatus_active: 'Active', cstatus_on_hold: 'On hold', cstatus_closed: 'Closed',
  terms_prepaid: 'Prepaid', terms_cod: 'Cash on delivery', terms_credit: 'Credit', bo_terms: 'Payment terms', bo_creditLimit: 'Credit limit (OMR)',
  bo_newCustomer: 'New customer', bo_source: 'Channel', bo_nsId: 'NetSuite customer ID', bo_saved: 'Saved', bo_search: 'Search name, mobile or code',
  bo_slots: 'Delivery slots', bo_slotStart: 'Start', bo_slotEnd: 'End', bo_planningRules: 'Planning rules',
  set_baseUpp: 'EF base (units per pallet)', set_serviceMin: 'Service time min (minutes)', set_serviceMax: 'Service time max (minutes)',
  set_maxShiftMin: 'Driver day, max (minutes)', set_truckFactor: 'Truck factor on road times', set_roadFactor: 'Road factor', set_urbanKmh: 'Town speed (km/h)', set_highwayKmh: 'Highway speed (km/h)', set_urbanKm: 'Town km per leg',
  set_horizonDays: 'Booking window (days)', set_cutoffMin: 'Cut-off before slot (minutes)', set_fewLeft: '"Few left" below (drops)',
  bo_trucks: 'Trucks', bo_pallets: 'Pallets', bo_onDuty: 'On duty', bo_capacity: 'EF capacity',
  bo_territory: 'Territory', bo_territories: 'Territories', bo_territoryAuto: 'Auto',
  bo_territoryNone: 'Free', bo_territoryPinned: 'Pinned', bo_area: 'Area', bo_mixed: '{n} outside territory',
  bo_territoryHint: 'Each van serves one territory per day and never mixes areas. A pinned van always serves its territory; an Auto van takes the territory of its first booking. A territory uses a free van only when its own vans are full.',
  err_territory_mismatch: 'That van serves another territory today. Move the order to a van of its own territory.',
  err_territory_not_found: 'Territory not found.',
  bo_pinHint: 'Drag the pin to the warehouse gate. Every run starts and ends here.',
  bo_travelNote: 'Travel times use real road driving times between 25 points from Barka to Muttrah (Mapbox), x truck factor, plus a short local leg to each door.',
  bo_rosterHint: 'Tap a day to put a van on or off for the whole day. Stops already on a van taken off go back to planning.',
  bo_dayOn: 'On', bo_dayOff: 'Off', bo_partDay: 'Part day', bo_stopsN: '{n} stops',
  bo_date: 'Date', bo_slot: 'Slot', bo_noOrdersSlot: 'No orders in this slot yet.', bo_minutes: '{n} min',
  err_plan_frozen: 'This run is frozen. Unfreeze it first.', err_already_loaded: 'Already loaded on a van. It cannot move.',
  err_slots_overlap: 'Active slots overlap.', err_slot_too_short: 'A slot must be at least 1 hour.', err_need_one_slot: 'Keep at least one slot active.',
  err_phone_exists: 'A customer with this mobile already exists.', err_bad_quantity: 'The quantity sign does not match the reason.',
  bo_late: '{n} late', bo_depart: 'Leaves', bo_drive: '{n} min driving',
  bo_demoOrders: 'Demo: add 12 sample orders', bo_demoNote: 'Demo only. Sample customers around Muscat, booked through the same capacity check.',
  err_service_range: 'Max service time must be at least the min.', err_validation: 'Check the values and try again.',
};

export type Key = keyof typeof en;

const ar: Record<Key, string> = {
  brandTag: 'لكل لحظة',
  nav_shop: 'تسوّق', nav_subscribe: 'الاشتراكات', nav_how: 'كيف نعمل', nav_orders: 'الطلبات', nav_account: 'الحساب', nav_home: 'الرئيسية',
  signIn: 'تسجيل الدخول', signOut: 'تسجيل الخروج',
  heroTitle: 'المياه على باب بيتك، في موعدك',
  heroSub: 'اطلب مرة واحدة أو اشترك. اختر أي يوم وإحدى ثلاث فترات، ونستلم القوارير الفارغة، وتتابع الشاحنة مباشرة.',
  checkArea: 'تحقق من التوصيل لمنطقتك', seeDays: 'أيام التوصيل', deliversOn: 'التوصيل أيام',
  how1t: 'اطلب أو اشترك', how1d: 'التطبيق أو الموقع. ادفع بالبطاقة أو المحفظة أو نقداً عند الاستلام.',
  how2t: 'اختر اليوم والفترة', how2d: 'ثلاث فترات يومياً. تُغلق الفترة عند امتلاء الشاحنات، لذلك نلتزم بالموعد الذي تحجزه.',
  how3t: 'تابع الشاحنة مباشرة', how3d: 'شاهد السائق على الخريطة ووقت وصوله.',
  how4t: 'استبدل الفارغة', how4d: 'سلّم القوارير الفارغة ويتحدث رصيدك فوراً.',
  gallonTitle: 'قوارير ٥ جالون للمنزل والمكتب', gallonSub: 'طريقتان للحصول على مياه ٥ جالون. كلاهما يناسب البرادات والموزعات.',
  bestValue: 'الأفضل قيمة', noReturn: 'بدون إرجاع',
  shopWater: 'تسوّق المياه', seeAll: 'كل المنتجات',
  add: 'أضف', subscribe: 'اشترك', orderNow: 'اطلب الآن',
  neverRunOut: 'لا تنفد المياه أبداً',
  neverRunOutSub: 'اختر عدد القوارير والتكرار. اختر اليوم والفترة ونستبدل الفارغة. أوقف أو عدّل في أي وقت.',
  startSub: 'ابدأ اشتراكاً',
  chipBottles: 'رصيد القوارير الفارغة في التطبيق', chipWallet: 'المحفظة ودفاتر القسائم', chipTrack: 'تتبع الشاحنة مباشرة',
  bizTitle: 'المكاتب والشركات', bizSub: 'برادات وموزعات، كشوف شهرية، تسهيلات ائتمانية وحساب واحد لكل الفروع.',
  talkTeam: 'تواصل مع فريقنا',
  appTitle: 'حمّل تطبيق برزمان', appSub: 'اطلب واستبدل الفارغة وتابع الشاحنة من هاتفك. iOS وأندرويد.',
  demoNote: 'نسخة تجريبية ببيانات ومدفوعات اختبار. ليست خدمة فعلية.',
  all: 'الكل', gallons: '٥ جالون', bottles: '١٢ لتر', packs: 'عبوات',
  cart: 'السلة', cartEmpty: 'سلتك فارغة.', items: 'منتجات', checkout: 'إتمام الطلب',
  deliveryAddress: 'عنوان التوصيل', deliveryDay: 'يوم التوصيل', timeSlot: 'الفترة',
  payWith: 'الدفع عبر', wallet: 'المحفظة', card: 'البطاقة', cod: 'الدفع عند الاستلام',
  cardNumber: 'رقم البطاقة', testCardHint: 'بطاقة اختبار 4242 4242 4242 4242. استخدم 4000 0000 0000 0002 لرؤية الرفض.',
  goods: 'المياه', deposit: 'تأمين القوارير (مسترد)', total: 'الإجمالي',
  swapNote: 'استبدل {e} قوارير فارغة مع السائق.', depositNote: '{n} قارورة جديدة قابلة للإرجاع عليها تأمين مسترد.',
  placeOrder: 'تأكيد الطلب', placing: 'جارٍ تأكيد الطلب…',
  addAddress: 'إضافة عنوان', area: 'المنطقة', building: 'المبنى / الفيلا', notes: 'إرشادات للسائق', label: 'التسمية',
  save: 'حفظ',
  phone: 'رقم الهاتف', sendCode: 'إرسال الرمز', code: 'رمز التحقق', verify: 'تحقق', yourName: 'اسمك',
  demoCode: 'الرمز التجريبي: {c}', demoLogin: 'استخدم الحساب التجريبي',
  orders: 'طلباتك', noOrders: 'لا توجد طلبات بعد.', order: 'الطلب', viewOrder: 'عرض',
  status_placed: 'تم استلام الطلب', status_confirmed: 'تم تأكيد الطلب', status_loaded: 'تم التحميل على الشاحنة',
  status_out_for_delivery: 'في الطريق إليك', status_delivered: 'تم التوصيل', status_cancelled: 'ملغي', status_failed: 'تعذر التوصيل',
  pay_pending: 'الدفع معلق', pay_paid: 'مدفوع', pay_refunded: 'مسترد',
  arriving: 'الوصول {t}', onTheWay: 'في الطريق · {n} محطات قبلك', driver: 'السائق', van: 'الشاحنة',
  cancelOrder: 'إلغاء الطلب', keepEmpties: 'جهّز {n} قوارير فارغة',
  emptiesWithYou: 'القوارير الفارغة لديك', depositHeld: 'التأمين المحتجز', walletBalance: 'رصيد المحفظة',
  topUp: 'شحن', topUpWallet: 'شحن المحفظة', amount: 'المبلغ',
  bottleLedger: 'سجل القوارير', walletLedger: 'سجل المحفظة',
  nextDelivery: 'التوصيل القادم', subscription: 'اشتراك', manage: 'إدارة', orderAgain: 'اطلب مجدداً',
  greeting: 'مرحباً', deliverTo: 'التوصيل إلى',
  subTitle: 'اشتراك المياه', bottlesPerDelivery: 'القوارير في كل توصيلة', howOften: 'التكرار',
  weekly: 'أسبوعياً', biweekly: 'كل أسبوعين', monthly: 'شهرياً', deliveryDayArea: 'يوم التوصيل',
  perDelivery: 'لكل توصيلة', startSubscription: 'ابدأ الاشتراك', product: 'المنتج',
  activeSub: 'الاشتراك الحالي', pause: 'إيقاف مؤقت', resume: 'استئناف', cancel: 'إلغاء', paused: 'متوقف', active: 'فعّال',
  nextOn: 'القادم {d}', swapEach: 'استبدال: سلّم {n} قوارير فارغة للسائق في كل توصيلة.',
  returnableVs: 'قابلة للإرجاع أم للاستخدام مرة واحدة',
  returnableVsBody: 'القابلة للإرجاع: تأمين مسترد على أول قارورة ثم استبدال الفارغة في كل توصيلة. للاستخدام مرة واحدة: بدون تأمين ولا إرجاع.',
  signInToContinue: 'سجّل الدخول للمتابعة', back: 'رجوع',
  err_insufficient_wallet: 'رصيد المحفظة غير كافٍ. اشحن المحفظة أو اختر طريقة دفع أخرى.',
  err_card_declined: 'تم رفض بطاقة الاختبار.', err_card_invalid: 'رقم البطاقة غير صحيح.',
  err_wrong_code: 'الرمز غير صحيح.', err_generic: 'حدث خطأ. حاول مرة أخرى.',
  orderPlaced: 'تم تأكيد الطلب', subStarted: 'بدأ الاشتراك وتم حجز أول توصيلة.',
  days: 'الأحد,الاثنين,الثلاثاء,الأربعاء,الخميس,الجمعة,السبت',
  account: 'الحساب', language: 'اللغة',
  bo_title: 'لوحة التشغيل', bo_orders: 'قائمة الطلبات', bo_customers: 'العملاء', bo_password: 'كلمة مرور لوحة التشغيل',
  bo_today: 'اليوم', bo_open: 'مفتوحة', bo_dueToday: 'مستحقة اليوم', bo_emptiesToCollect: 'فارغة للاستلام',
  bo_activeSubs: 'اشتراكات فعّالة', bo_bottlesOut: 'قوارير لدى العملاء', bo_runSubs: 'إنشاء طلبات الاشتراكات',
  bo_next: 'نقل إلى', bo_deliver: 'تم التوصيل', bo_emptiesCollected: 'الفارغة المستلمة', bo_filterDate: 'تاريخ التوصيل',
  bo_route: 'الخط', bo_customer: 'العميل', bo_items: 'المنتجات', bo_payment: 'الدفع', bo_status: 'الحالة',
  bo_fail: 'تعذر التوصيل', bo_refresh: 'تحديث',
  addressBook: 'العناوين المحفوظة', newAddress: 'عنوان جديد', editAddress: 'تعديل العنوان', useMyLocation: 'استخدم موقعي الحالي',
  locating: 'جارٍ تحديد موقعك…', pinHint: 'اسحب الدبوس أو اضغط على الخريطة عند الباب بالضبط.', locationDenied: 'تم رفض إذن الموقع. حرّك الدبوس يدوياً.',
  areaMatched: '{a} · توصيل يومي', outsideArea: 'هذا الموقع خارج مناطق التوصيل.',
  labelHome: 'المنزل', labelOffice: 'المكتب', labelOther: 'أخرى', flat: 'المبنى، الفيلا، الشقة', makeDefault: 'اجعله الافتراضي',
  isDefault: 'افتراضي', edit: 'تعديل', remove: 'حذف', saveAddress: 'حفظ العنوان', addressName: 'اسم هذا العنوان',
  openInMaps: 'افتح في الخرائط', noPin: 'بدون موقع على الخريطة', choose: 'اختر',
  err_outside_area: 'هذا الموقع خارج مناطق التوصيل.', err_address_in_use: 'لهذا العنوان طلب أو اشتراك مفتوح.',
  err_too_many_addresses: 'يمكنك حفظ حتى ١٠ عناوين.', err_area_required: 'حدد الموقع على الخريطة أولاً.',
  vatIncluded: 'شامل ضريبة القيمة المضافة ٥٪', depositNoVat: 'تأمين القوارير (مسترد، غير خاضع للضريبة)', einvoiceQr: 'رمز الفاتورة الإلكترونية (يصدر بعد التشغيل)',
  nsPending: 'NetSuite: معلق', nsPlaceholder: 'عنصر مؤقت: NetSuite غير مربوط في هذا العرض', reasonCode: 'السبب',
  reason_not_home: 'العميل غير موجود', reason_wrong_address: 'عنوان خاطئ أو غير واضح', reason_refused: 'العميل رفض الاستلام',
  reason_van_issue: 'عطل أو تأخير الشاحنة', reason_out_of_stock: 'نفاد المخزون في الشاحنة', reason_customer_request: 'العميل طلب الإلغاء',
  reason_duplicate: 'طلب مكرر', reason_payment: 'مشكلة في الدفع', err_reason_required: 'اختر السبب أولاً.',
  slotsDaily: 'التوصيل يومياً في {n} فترات', slot_open: 'متاح', slot_few: 'أماكن قليلة', slot_full: 'ممتلئ', slot_closed: 'مغلق',
  slotHint: 'تُغلق الفترات الممتلئة تلقائياً، وكل فترة تُغلق قبل بدايتها بـ {h} ساعات.', noSlots: 'لا توجد فترات متاحة في نافذة الحجز. جرّب كمية أقل أو اتصل بنا.',
  outOfStock: 'نفد المخزون', onlyLeft: 'متبقٍ {n} فقط',
  help: 'المساعدة', helpTitle: 'المساعدة والدعم', helpSub: 'تحدث مع المساعد أو اتصل بنا.', callUs: 'اتصل بنا',
  demoContact: 'رقم تجريبي. يُستبدل برقم خدمة عملاء برزمان قبل الإطلاق.', chatPlaceholder: 'اكتب سؤالك', send: 'إرسال',
  reportProblem: 'مساعدة بخصوص هذا الطلب', myRequests: 'طلبات المساعدة', ticketCreated: 'تم إرسال الطلب {n}. سيتصل بك فريقنا ({h}).',
  pickTopic: 'ما الموضوع؟', addNote: 'أضف ملاحظة (اختياري)', submitRequest: 'أرسل إلى فريقنا', you: 'أنت', assistant: 'مساعد برزمان',
  bot_q_menu: 'القائمة الرئيسية', bot_q_order_status: 'أين طلبي؟', bot_q_next_slot: 'أقرب موعد توصيل', bot_q_balances: 'أرصدتي',
  bot_q_delivery_fee: 'رسوم التوصيل', bot_q_offers: 'العروض', bot_q_deposit_info: 'كيف يعمل التأمين', bot_q_cancel_change: 'إلغاء أو تغيير',
  bot_q_talk_person: 'تحدث مع موظف',
  topic_late_delivery: 'تأخر التوصيل', topic_missing_item: 'منتج ناقص', topic_damaged_bottle: 'قارورة تالفة', topic_wrong_item: 'منتج خاطئ',
  topic_billing: 'الدفع أو الفاتورة', topic_deposit_empties: 'التأمين أو الفوارغ', topic_other: 'شيء آخر',
  ticket_open: 'مفتوح', ticket_in_progress: 'قيد المعالجة', ticket_resolved: 'تم الحل',
  bo_support: 'طلبات المساعدة', bo_resolve: 'إغلاق', bo_startWork: 'بدء', bo_resolutionNote: 'ملاحظة الحل', bo_noTickets: 'لا توجد طلبات مساعدة.',
  bo_fromChat: 'نص المحادثة', bo_topic: 'الموضوع', err_note_required: 'يرجى إضافة ملاحظة قصيرة.',
  deliveryFee: 'التوصيل (شامل الضريبة)', freeDelivery: 'مجاني', addForFreeDelivery: 'أضف {a} للحصول على توصيل مجاني',
  freeDeliveryFrom: 'توصيل مجاني للطلبات من {a}', freeItem: 'مجاناً', bundles: 'العبوات', bundleOf: '{n} قوارير في عبوة واحدة',
  bo_offers: 'العروض', bo_bundles: 'العبوات', bo_promotions: 'العروض الترويجية', bo_newBundle: 'عبوة جديدة', bo_newPromotion: 'عرض جديد',
  bo_baseProduct: 'المنتج في العبوة', bo_bundleQty: 'الوحدات في العبوة', bo_priceOmr: 'السعر (ر.ع، شامل الضريبة)', bo_buyQty: 'اشترِ',
  bo_freeQty: 'مجاناً', bo_freeProduct: 'المنتج المجاني', bo_sameProduct: 'نفس المنتج', bo_startsOn: 'من', bo_endsOn: 'حتى',
  bo_name: 'الاسم', bo_create: 'إنشاء', bo_offersHint: 'تُشحن العبوات كوحدات من منتجها وتستخدم مخزونه. تضيف العروض الوحدات المجانية إلى الطلب تلقائياً، وتستخدم مخزوناً ومساحة في الشاحنة. رسوم التوصيل وحد التوصيل المجاني في الإعدادات.',
  set_deliveryFeeBaisa: 'رسوم التوصيل (بيسة، شامل الضريبة)', set_freeDeliveryFromBaisa: 'توصيل مجاني من (بيسة من قيمة المنتجات)',
  err_bundle_exists: 'توجد عبوة من هذا المنتج بهذا الحجم.', err_promotion_not_found: 'العرض غير موجود.', err_product_not_found: 'المنتج غير موجود.',
  err_out_of_stock: 'نفد أحد منتجات سلتك للتو. تم تحديث السلة.', err_slot_full: 'امتلأت هذه الفترة للتو. اختر فترة أخرى.',
  err_slot_closed: 'هذه الفترة مغلقة الآن. اختر فترة أخرى.', err_slot_not_available: 'هذه الفترة غير متاحة. اختر فترة أخرى.',
  err_customer_on_hold: 'حسابك موقوف مؤقتاً. يرجى الاتصال بنا.',
  bo_planning: 'التخطيط', bo_stock: 'المخزون', bo_roster: 'جدول السائقين', bo_settings: 'الإعدادات', bo_warehouse: 'المستودع',
  bo_replan: 'إعادة تخطيط تلقائي', bo_freeze: 'تثبيت الرحلة', bo_unfreeze: 'إلغاء التثبيت', bo_frozen: 'مثبّتة', bo_loadSheet: 'كشف التحميل',
  bo_stops: 'المحطات', bo_timeUsed: '{u} من {w} دقيقة', bo_efUsed: 'EF {u} من {c}', bo_over: 'زيادة {n}', bo_unassigned: 'غير مسندة لشاحنة',
  bo_offDuty: 'خارج الدوام', bo_moveTo: 'نقل إلى شاحنة', bo_eta: 'الوصول المتوقع', bo_back: 'يعود', bo_print: 'طباعة',
  bo_onHand: 'المتوفر', bo_reserved: 'محجوز', bo_available: 'المتاح', bo_upp: 'وحدة لكل طبلية', bo_ef: 'EF',
  bo_adjust: 'حركة مخزون', bo_qty: 'الكمية (+ إدخال، − إخراج)', bo_post: 'ترحيل', bo_movements: 'آخر الحركات',
  stock_production_receipt: 'استلام من الإنتاج', stock_count_correction: 'تصحيح جرد', stock_damage: 'تالف', stock_expiry: 'منتهي الصلاحية', stock_transfer: 'تحويل',
  bo_code: 'الرمز', bo_type: 'النوع', ctype_home: 'منزل', ctype_office: 'مكتب', ctype_b2b: 'شركة',
  cstatus_active: 'فعّال', cstatus_on_hold: 'موقوف', cstatus_closed: 'مغلق',
  terms_prepaid: 'دفع مسبق', terms_cod: 'نقداً عند الاستلام', terms_credit: 'آجل', bo_terms: 'شروط الدفع', bo_creditLimit: 'حد الائتمان (ر.ع.)',
  bo_newCustomer: 'عميل جديد', bo_source: 'القناة', bo_nsId: 'رقم العميل في NetSuite', bo_saved: 'تم الحفظ', bo_search: 'ابحث بالاسم أو الهاتف أو الرمز',
  bo_slots: 'فترات التوصيل', bo_slotStart: 'البداية', bo_slotEnd: 'النهاية', bo_planningRules: 'قواعد التخطيط',
  set_baseUpp: 'أساس EF (وحدة لكل طبلية)', set_serviceMin: 'أقل وقت خدمة (دقيقة)', set_serviceMax: 'أعلى وقت خدمة (دقيقة)',
  set_maxShiftMin: 'أقصى يوم عمل للسائق (دقيقة)', set_truckFactor: 'معامل الشاحنة على أوقات الطرق', set_roadFactor: 'معامل الطريق', set_urbanKmh: 'السرعة داخل المدينة (كم/س)', set_highwayKmh: 'السرعة على الطريق السريع (كم/س)', set_urbanKm: 'كم داخل المدينة لكل مقطع',
  set_horizonDays: 'نافذة الحجز (أيام)', set_cutoffMin: 'الإغلاق قبل الفترة (دقيقة)', set_fewLeft: '"أماكن قليلة" أقل من (توصيلات)',
  bo_trucks: 'الشاحنات', bo_pallets: 'طبليات', bo_onDuty: 'في الدوام', bo_capacity: 'سعة EF',
  bo_territory: 'المنطقة', bo_territories: 'مناطق التوزيع', bo_territoryAuto: 'تلقائي',
  bo_territoryNone: 'متاحة', bo_territoryPinned: 'مثبتة', bo_area: 'الحي', bo_mixed: '{n} خارج المنطقة',
  bo_territoryHint: 'كل شاحنة تخدم منطقة واحدة في اليوم ولا تخلط الأحياء. الشاحنة المثبتة تخدم منطقتها دائماً، والشاحنة التلقائية تأخذ منطقة أول حجز لها. تستخدم المنطقة شاحنة متاحة فقط عندما تمتلئ شاحناتها.',
  err_territory_mismatch: 'هذه الشاحنة تخدم منطقة أخرى اليوم. انقل الطلب إلى شاحنة من منطقته.',
  err_territory_not_found: 'المنطقة غير موجودة.',
  bo_pinHint: 'اسحب الدبوس إلى بوابة المستودع. كل رحلة تبدأ وتنتهي هنا.',
  bo_travelNote: 'أوقات السفر من أزمنة القيادة الفعلية على الطرق بين ٢٥ نقطة من بركاء إلى مطرح (Mapbox)، × معامل الشاحنة، مع مسافة محلية قصيرة إلى كل باب.',
  bo_rosterHint: 'اضغط على اليوم لتشغيل الشاحنة أو إيقافها طوال اليوم. تعود محطات الشاحنة المتوقفة إلى التخطيط.',
  bo_dayOn: 'تعمل', bo_dayOff: 'متوقفة', bo_partDay: 'جزء من اليوم', bo_stopsN: '{n} محطات',
  bo_date: 'التاريخ', bo_slot: 'الفترة', bo_noOrdersSlot: 'لا توجد طلبات في هذه الفترة بعد.', bo_minutes: '{n} د',
  err_plan_frozen: 'هذه الرحلة مثبّتة. ألغِ التثبيت أولاً.', err_already_loaded: 'تم تحميله على شاحنة ولا يمكن نقله.',
  err_slots_overlap: 'الفترات الفعّالة متداخلة.', err_slot_too_short: 'يجب ألا تقل الفترة عن ساعة.', err_need_one_slot: 'أبقِ فترة واحدة فعّالة على الأقل.',
  err_phone_exists: 'يوجد عميل بهذا الرقم.', err_bad_quantity: 'إشارة الكمية لا تطابق السبب.',
  bo_late: '{n} متأخرة', bo_depart: 'يغادر', bo_drive: '{n} دقيقة قيادة',
  bo_demoOrders: 'تجريبي: أضف ١٢ طلباً نموذجياً', bo_demoNote: 'للعرض فقط. عملاء نموذجيون حول مسقط، تُحجز عبر نفس فحص السعة.',
  err_service_range: 'يجب أن يكون أعلى وقت خدمة أكبر من أو يساوي الأقل.', err_validation: 'تحقق من القيم وحاول مرة أخرى.',
};

const dict: Record<Lang, Record<Key, string>> = { en, ar };

export function t(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  let s = dict[lang][key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function omr(baisa: number, lang: Lang = 'en'): string {
  const v = (baisa / 1000).toFixed(3);
  return lang === 'ar' ? `${v} ر.ع.` : `OMR ${v}`;
}

export function dayName(lang: Lang, day: number): string {
  return t(lang, 'days').split(',')[day];
}

export function fmtDate(lang: Lang, iso: string): string {
  const d = new Date(iso + (iso.length === 10 ? 'T00:00:00Z' : ''));
  return d.toLocaleDateString(lang === 'ar' ? 'ar-OM' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function fmtTime(lang: Lang, iso: string): string {
  return new Date(iso).toLocaleTimeString(lang === 'ar' ? 'ar-OM' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Muscat' });
}

export function slotLabel(slot: string): string {
  const [a, b] = slot.split('-');
  const h = (x: string) => {
    const n = Number(x.slice(0, 2));
    return `${n % 12 || 12}${n < 12 ? 'AM' : 'PM'}`;
  };
  return `${h(a)} – ${h(b)}`;
}

export const STATUS_STEPS = ['placed', 'confirmed', 'loaded', 'out_for_delivery', 'delivered'] as const;

export type ApiError = { error: string; message?: string };
export function errorText(lang: Lang, code?: string): string {
  const k = `err_${code}` as Key;
  return k in en ? t(lang, k) : t(lang, 'err_generic');
}

/** Prices are VAT-inclusive at 5% (Oman). VAT part of a gross amount, in baisa. */
export const VAT_RATE = 0.05;
export function vatOf(grossBaisa: number): number {
  return Math.round((grossBaisa * VAT_RATE) / (1 + VAT_RATE));
}

export const FAIL_REASONS = ['not_home', 'wrong_address', 'refused', 'van_issue', 'out_of_stock'] as const;
export const STOCK_REASONS = ['production_receipt', 'count_correction', 'damage', 'expiry', 'transfer'] as const;
export const SLOT_STATUSES = ['open', 'few', 'full', 'closed'] as const;

/** Minutes after midnight as HH:MM (24h, used in the back office). */
export function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Topics a customer can pick when reporting a problem. */
export const SUPPORT_TOPICS = ['late_delivery', 'missing_item', 'damaged_bottle', 'wrong_item', 'billing', 'deposit_empties', 'other'] as const;
/** Demo contact details: placeholders until Barzman gives the real customer-service line and mailbox. */
export const SUPPORT_CONTACT = { phone: '+968 0000 0000', tel: 'tel:+96800000000', email: 'help@barzman.example', hours: '08:00-20:00' } as const;
export const FAQ_KEYS = ['deposit', 'empties', 'slots', 'fee', 'offers', 'change', 'payment'] as const;

export const CANCEL_REASONS = ['customer_request', 'duplicate', 'payment', 'out_of_stock', 'wrong_address'] as const;
