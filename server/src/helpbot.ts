// Help chat bot for the demo: guided quick replies plus keyword matching in English and Arabic.
// No paid AI API. Answers that need data (orders, slots, balances, fee, offers) are filled in by
// the caller from the database; this file only decides the intent and words the reply.
import { fmtOmr } from './logic.ts';

export const INTENTS = ['order_status', 'next_slot', 'balances', 'delivery_fee', 'offers', 'deposit_info', 'cancel_change', 'talk_person', 'menu'] as const;
export type Intent = (typeof INTENTS)[number] | 'thanks' | 'unknown';
export type Lang = 'en' | 'ar';

/** Main menu shown as quick replies. */
export const MENU: Intent[] = ['order_status', 'next_slot', 'balances', 'delivery_fee', 'offers', 'talk_person'];

const KEYWORDS: [Intent, RegExp][] = [
  ['talk_person', /(person|human|agent|call me|someone|complain|problem|issue|شخص|موظف|إنسان|اتصل|شكوى|مشكلة)/i],
  ['cancel_change', /(cancel|change|reschedule|edit order|إلغاء|الغاء|تغيير|تعديل|تأجيل)/i],
  ['order_status', /(where|status|track|my order|order|late|eta|arriv|وين|أين|اين|حالة|طلبي|الطلب|تتبع|متأخر|متى يصل)/i],
  ['next_slot', /(slot|next|earliest|tomorrow|today|book|when can|موعد|فترة|أقرب|اقرب|غدا|غداً|اليوم|حجز)/i],
  ['delivery_fee', /(fee|charge|delivery|shipping|رسوم|التوصيل|توصيل)/i],
  ['offers', /(offer|promo|discount|bundle|deal|free bottle|10 ?\+ ?1|عرض|عروض|خصم|تخفيض|مجان)/i],
  ['deposit_info', /(how.*deposit|deposit work|refund|return.*bottle|تأمين|استرداد|إرجاع|ارجاع)/i],
  ['balances', /(balance|wallet|empties|bottles|deposit|how many|رصيد|محفظة|المحفظة|فارغ|قوارير|كم)/i],
  ['thanks', /(thank|thanks|ok|great|شكرا|شكراً|تمام|ممتاز)/i],
  ['menu', /^(hi|hello|hey|menu|help|start|مرحبا|السلام|هلا|مساعدة|القائمة)\b/i],
];

/** Picks the intent from a tapped quick reply or from typed text. */
export function detectIntent(input: { intent?: string; text?: string }): Intent {
  if (input.intent && (INTENTS as readonly string[]).includes(input.intent)) return input.intent as Intent;
  const text = (input.text ?? '').trim();
  if (!text) return 'menu';
  for (const [intent, re] of KEYWORDS) if (re.test(text)) return intent;
  return 'unknown';
}

const STATUS: Record<string, [string, string]> = {
  placed: ['placed', 'تم استلامه'], confirmed: ['confirmed', 'مؤكد'], loaded: ['loaded on the van', 'محمّل على الشاحنة'],
  out_for_delivery: ['out for delivery', 'في الطريق إليك'], delivered: ['delivered', 'تم التوصيل'],
  cancelled: ['cancelled', 'ملغى'], failed: ['not delivered', 'لم يتم التوصيل'],
};

export type BotData = {
  order?: { number: string; status: string; delivery_date: string; slot: string; van_no: string | null; eta: string | null } | null;
  nextSlot?: { date: string; slot: string } | null;
  hasAddress?: boolean;
  balances?: { walletBaisa: number; bottlesHeld: number; depositBaisa: number };
  fee?: { feeBaisa: number; freeFromBaisa: number };
  offers?: { name_en: string; name_ar: string; price_baisa?: number }[];
};

/** The bot's reply text in the customer's language, plus the quick replies to show next. */
export function reply(intent: Intent, lang: Lang, d: BotData = {}): { text: string; quick: Intent[]; handover: boolean } {
  const ar = lang === 'ar';
  const L = (en: string, a: string) => (ar ? a : en);
  const back: Intent[] = ['menu', 'talk_person'];
  switch (intent) {
    case 'order_status': {
      const o = d.order;
      if (!o) return { text: L('You have no orders yet. You can order from the Shop tab.', 'لا توجد طلبات بعد. يمكنك الطلب من تبويب المتجر.'), quick: ['next_slot', 'menu'], handover: false };
      const st = (STATUS[o.status] ?? [o.status, o.status])[ar ? 1 : 0];
      const when = `${o.delivery_date} · ${o.slot}`;
      const van = o.van_no ? L(` on ${o.van_no}`, ` على ${o.van_no}`) : '';
      const eta = o.eta ? L(` Planned arrival around ${o.eta}.`, ` الوصول المتوقع حوالي ${o.eta}.`) : '';
      return { text: L(`Order ${o.number} is ${st}${van}, for ${when}.${eta}`, `الطلب ${o.number} ${st}${van}، موعده ${when}.${eta}`), quick: ['cancel_change', 'talk_person', 'menu'], handover: false };
    }
    case 'next_slot':
      if (!d.hasAddress) return { text: L('Add a delivery address first (Account, Address book), then I can check slots for you.', 'أضف عنوان التوصيل أولاً (الحساب، دفتر العناوين)، ثم أتحقق لك من المواعيد.'), quick: ['menu'], handover: false };
      if (!d.nextSlot) return { text: L('All slots in the next 7 days are full for your area. Our team can help.', 'جميع المواعيد خلال ٧ أيام ممتلئة لمنطقتك. يمكن لفريقنا المساعدة.'), quick: ['talk_person', 'menu'], handover: false };
      return { text: L(`The earliest open slot for your default address is ${d.nextSlot.date}, ${d.nextSlot.slot}. You pick the exact slot at checkout.`, `أقرب موعد متاح لعنوانك الافتراضي هو ${d.nextSlot.date}، ${d.nextSlot.slot}. تختار الموعد عند إتمام الطلب.`), quick: ['delivery_fee', 'offers', 'menu'], handover: false };
    case 'balances': {
      const b = d.balances;
      if (!b) return { text: L('Sign in to see your balances.', 'سجّل الدخول لعرض أرصدتك.'), quick: ['menu'], handover: false };
      // Three separate ledgers, never added together.
      return {
        text: L(
          `Wallet balance: ${fmtOmr(b.walletBaisa)}\nEmpties with you: ${b.bottlesHeld} bottles\nBottle deposit held: ${fmtOmr(b.depositBaisa)} (refundable)`,
          `رصيد المحفظة: ${fmtOmr(b.walletBaisa)}\nالقوارير الفارغة لديك: ${b.bottlesHeld}\nتأمين القوارير المحفوظ: ${fmtOmr(b.depositBaisa)} (مسترد)`,
        ),
        quick: ['deposit_info', 'menu'], handover: false,
      };
    }
    case 'delivery_fee': {
      const f = d.fee ?? { feeBaisa: 1000, freeFromBaisa: 10000 };
      return { text: L(`Delivery is ${fmtOmr(f.feeBaisa)} (VAT included) on orders under ${fmtOmr(f.freeFromBaisa)} of water, and free from ${fmtOmr(f.freeFromBaisa)}. The bottle deposit does not count toward this.`, `رسوم التوصيل ${fmtOmr(f.feeBaisa)} (شاملة الضريبة) للطلبات أقل من ${fmtOmr(f.freeFromBaisa)} من المياه، ومجاني من ${fmtOmr(f.freeFromBaisa)}. لا يُحتسب تأمين القوارير ضمن ذلك.`), quick: ['offers', 'menu'], handover: false };
    }
    case 'offers': {
      const list = (d.offers ?? []).map((o) => `• ${ar ? o.name_ar : o.name_en}${o.price_baisa ? ` (${fmtOmr(o.price_baisa)})` : ''}`).join('\n');
      return { text: list ? L(`Current offers:\n${list}\nFree bottles are added to your order automatically.`, `العروض الحالية:\n${list}\nتُضاف القوارير المجانية إلى طلبك تلقائياً.`) : L('No offers running right now.', 'لا توجد عروض حالياً.'), quick: ['delivery_fee', 'menu'], handover: false };
    }
    case 'deposit_info':
      return { text: L('Each new returnable 5 Gallon bottle carries a refundable deposit. After that, hand your empties to the driver and you only pay for the water. Unused deposit is refunded when you return the bottles.', 'كل قارورة ٥ جالون قابلة للإرجاع جديدة عليها تأمين مسترد. بعد ذلك سلّم القوارير الفارغة للسائق وتدفع ثمن المياه فقط. يُسترد التأمين عند إرجاع القوارير.'), quick: ['balances', 'menu'], handover: false };
    case 'cancel_change':
      return { text: L('You can cancel an order from its screen until it is loaded on the van. To change the day or items, cancel and order again, or ask our team.', 'يمكنك إلغاء الطلب من شاشته حتى يتم تحميله على الشاحنة. لتغيير اليوم أو المنتجات، ألغِ الطلب واطلب من جديد، أو اسأل فريقنا.'), quick: ['order_status', 'talk_person', 'menu'], handover: false };
    case 'talk_person':
      return { text: L('I will pass this to our customer team. Pick what it is about and they will call you back.', 'سأحوّل طلبك إلى فريق خدمة العملاء. اختر الموضوع وسيتصلون بك.'), quick: [], handover: true };
    case 'thanks':
      return { text: L('You are welcome. Anything else?', 'على الرحب والسعة. هل من شيء آخر؟'), quick: MENU, handover: false };
    case 'unknown':
      return { text: L('Sorry, I did not catch that. Try one of these, or talk to a person.', 'عذراً، لم أفهم. جرّب أحد هذه الخيارات أو تحدث مع موظف.'), quick: back.concat(['order_status']), handover: false };
    case 'menu':
    default:
      return { text: L('Hi, I am the Barzman help assistant. What can I help with?', 'مرحباً، أنا مساعد برزمان. كيف أساعدك؟'), quick: MENU, handover: false };
  }
}
