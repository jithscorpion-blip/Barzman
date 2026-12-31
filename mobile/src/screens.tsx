import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { AddressList } from './address';
import { api, API_URL, ApiErr, Btn, Card, Chip, colors, imageOf, KInput, KScroll, Row, s, Stepper, T, useApp } from './core';
import { LiveMap } from './LiveMap';
import { dayName, errorText, fmtDate, fmtTime, omr, slotLabel, STATUS_STEPS, SUPPORT_CONTACT, SUPPORT_TOPICS, vatOf } from '../../shared/i18n';

const input = { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, fontSize: 16, backgroundColor: '#fff', color: colors.navy } as const;

function Header({ title }: { title: string }) {
  const { back, rtl } = useApp();
  return (
    <Row style={{ paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: colors.line }} gap={14}>
      <Pressable accessibilityLabel="Back" onPress={back} style={[s.round, { borderWidth: 0 }]}><T size={24}>{rtl ? '›' : '‹'}</T></Pressable>
      <T head w="bold" size={22}>{title}</T>
    </Row>
  );
}

function Screen({ children, title, footer }: { children: React.ReactNode; title?: string; footer?: React.ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.ice }}>
      {title && <Header title={title} />}
      <KScroll contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>{children}</KScroll>
      {footer}
    </View>
  );
}

function BottomBar({ label, value, cta, onPress, disabled }: { label: string; value: string; cta: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Row style={{ backgroundColor: '#fff', borderTopWidth: 1, borderColor: colors.line, padding: 16, justifyContent: 'space-between' }}>
      <View><T size={13} color={colors.muted}>{label}</T><T head w="bold" size={22}>{value}</T></View>
      <Btn title={cta} onPress={onPress} disabled={disabled} />
    </Row>
  );
}

// ---------------- Home ----------------
export function HomeScreen() {
  const { t, lang, me, token, go, products, name, setQty, cart, setLang, refreshMe, catalogError, catalogWaking, reloadCatalog } = useApp();
  const insets = useSafeAreaInsets();
  useEffect(() => { refreshMe(); }, []);
  const addr = me?.addresses?.[0];
  const hour = new Date().getHours();
  const quick = products.filter((p) => ['r189', 'p15', 'p05'].includes(p.id));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.ice }} contentContainerStyle={{ paddingBottom: 96 }}>
      <View style={{ backgroundColor: colors.azure, paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 56 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Image source={require('../assets/logo-white.png')} style={{ width: 96, height: 34 }} resizeMode="contain" accessibilityLabel="Barzman" />
          <Pressable onPress={() => setLang(lang === 'en' ? 'ar' : 'en')} style={{ borderWidth: 1.5, borderColor: 'rgba(255,255,255,.6)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }} accessibilityLabel="Switch language">
            <T w="semibold" color="#fff">{lang === 'en' ? 'EN | ع' : 'ع | EN'}</T>
          </Pressable>
        </Row>
        {addr && <><T color="rgba(255,255,255,.85)" size={13} style={{ marginTop: 16 }}>{t('deliverTo')}</T><T w="semibold" color="#fff">{addr.label} · {name({ name_en: addr.area_en, name_ar: addr.area_ar })}</T></>}
        <T head w="bold" size={28} color="#fff" style={{ marginTop: 14 }}>
          {lang === 'ar' ? (hour < 12 ? 'صباح الخير' : 'مساء الخير') : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}{me?.name ? `, ${me.name}` : ''}
        </T>
      </View>
      <View style={{ paddingHorizontal: 16, marginTop: -40 }}>
        {catalogWaking && <Card><T color={colors.muted}>{t('srvWaking')}</T></Card>}
        {catalogError && <Card><T color={colors.err}>{t('srvDown')}</T><T size={12} color={colors.muted} style={{ marginTop: 4 }}>{API_URL}</T><Btn small title={t('retry')} onPress={reloadCatalog} style={{ marginTop: 8 }} /></Card>}
        {!token ? (
          <Card><T head w="bold" size={20}>{t('heroTitle')}</T><T color={colors.muted} style={{ marginVertical: 8 }}>{t('heroSub')}</T><Btn title={t('signIn')} onPress={() => go({ name: 'login' })} /></Card>
        ) : (
          <Pressable onPress={() => me?.nextDelivery ? go({ name: 'order', id: me.nextDelivery.id }) : go({ name: 'subscribe' })}>
            <Card>
              <Row style={{ justifyContent: 'space-between' }}><T color={colors.muted}>{t('nextDelivery')}</T>{me?.subscription && <T size={12} w="semibold" color={colors.azureDark} style={{ backgroundColor: colors.tint, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' }}>{t('subscription')}</T>}</Row>
              {me?.nextDelivery ? (
                <>
                  <T head w="bold" size={22} style={{ marginTop: 6 }}>{fmtDate(lang, me.nextDelivery.delivery_date)}, {slotLabel(me.nextDelivery.slot)}</T>
                  <Row style={{ justifyContent: 'space-between' }}><T color={colors.muted}>{me.nextDelivery.units} · {t(`status_${me.nextDelivery.status}` as any)}</T><T w="semibold" color={colors.azure}>{t('manage')}</T></Row>
                </>
              ) : <T head w="bold" size={20} style={{ marginTop: 6 }}>{t('startSub')} ›</T>}
            </Card>
          </Pressable>
        )}
        {me && (
          <Row gap={12} style={{ alignItems: 'stretch' }}>
            <Card style={{ flex: 1 }}><T size={13} color={colors.muted}>{t('emptiesWithYou')}</T><T head w="bold" size={30}>{me.bottlesHeld}</T><T size={12} color={colors.muted}>{t('depositHeld')}: {omr(me.depositBaisa, lang)}</T></Card>
            <Card style={{ flex: 1 }}><T size={13} color={colors.muted}>{t('walletBalance')}</T><T head w="bold" size={22} style={{ marginTop: 6 }}>{omr(me.walletBaisa, lang)}</T></Card>
          </Row>
        )}
        <T head w="bold" size={20} style={{ marginVertical: 10 }}>{t('orderAgain')}</T>
        {quick.map((p) => (
          <Card key={p.id} style={{ padding: 10 }}>
            <Row gap={12}>
              <Image source={imageOf(p)} style={s.thumb} accessibilityLabel={name(p)} />
              <View style={{ flex: 1 }}><T w="semibold">{name(p)}</T><T size={13} color={colors.muted}>{lang === 'ar' ? p.desc_ar.split('.')[0] : p.desc_en.split('.')[0]} · {omr(p.price_baisa, lang)}</T></View>
              <Pressable accessibilityLabel={`${t('add')} ${name(p)}`} onPress={() => { setQty(p.id, (cart[p.id] ?? 0) + 1); }} style={[s.round, { backgroundColor: colors.azure, borderColor: colors.azure, width: 44, height: 44, borderRadius: 22 }]}>
                <T color="#fff" size={22}>{cart[p.id] ? String(cart[p.id]) : '+'}</T>
              </Pressable>
            </Row>
          </Card>
        ))}
        {Object.keys(cart).length > 0 && <Btn title={`${t('checkout')} · ${Object.values(cart).reduce((a, b) => a + b, 0)} ${t('items')}`} onPress={() => go({ name: 'checkout' })} style={{ marginBottom: 12 }} />}
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Chip label={t('startSub')} on={false} onPress={() => go({ name: 'subscribe' })} />
          <Chip label={t('topUpWallet')} on={false} onPress={() => go({ name: 'account' })} />
          <Chip label={t('nav_orders')} on={false} onPress={() => go({ name: 'orders' })} />
          <Chip label={t('help')} on={false} onPress={() => go({ name: 'help' })} />
        </Row>
        <T size={12} color={colors.muted} style={{ marginTop: 16 }}>{t('demoNote')}</T>
      </View>
    </ScrollView>
  );
}

// ---------------- Shop ----------------
export function ShopScreen() {
  const { t, lang, products, name, cart, setQty, go, promotions, delivery } = useApp();
  const insets = useSafeAreaInsets();
  const [cat, setCat] = useState<'gallon' | 'bundle' | 'pack' | 'bottle'>('gallon');
  const n = Object.values(cart).reduce((a, b) => a + b, 0);
  const sum = Object.entries(cart).reduce((a, [id, q]) => a + (products.find((p) => p.id === id)?.price_baisa ?? 0) * q, 0);
  return (
    <View style={{ flex: 1, backgroundColor: colors.ice }}>
      <View style={{ backgroundColor: '#fff', paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderColor: colors.line }}>
        <T head w="bold" size={26}>{t('shopWater')}</T>
        <Row style={{ marginTop: 10 }}>
          {(['gallon', 'bundle', 'pack', 'bottle'] as const).filter((c) => products.some((p) => p.category === c)).map((c) => <Chip key={c} label={t(c === 'gallon' ? 'gallons' : c === 'bundle' ? 'bundles' : c === 'pack' ? 'packs' : 'bottles')} on={cat === c} onPress={() => setCat(c)} />)}
        </Row>
        {!!delivery?.freeFromBaisa && <T size={13} color={colors.muted} style={{ marginTop: 8 }}>{t('freeDeliveryFrom', { a: omr(delivery.freeFromBaisa, lang) })}</T>}
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 160 }}>
        {products.filter((p) => p.category === cat).map((p) => (
          <Card key={p.id}>
            <Row gap={12}>
              <Image source={imageOf(p)} style={{ width: 80, height: 80, borderRadius: 12 }} accessibilityLabel={name(p)} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={16}>{name(p)}</T>
                <T size={13} color={colors.muted} numberOfLines={2}>{lang === 'ar' ? p.desc_ar : p.desc_en}</T>
                <T head w="bold" style={{ marginTop: 4 }}>{omr(p.price_baisa, lang)}</T>
                {promotions.filter((x) => x.product_id === p.id).slice(0, 1).map((x) => <T key={x.id} size={12} w="bold" color={colors.ok} style={{ marginTop: 4, alignSelf: 'flex-start', backgroundColor: colors.okTint, paddingVertical: 3, paddingHorizontal: 10, borderRadius: 999, overflow: 'hidden' }}>{lang === 'ar' ? x.name_ar : x.name_en}</T>)}
              </View>
            </Row>
            <Row style={{ justifyContent: 'space-between', marginTop: 8 }}>
              <T size={12} w="semibold" color={colors.warn}>{p.available > 0 && p.available <= 10 ? t('onlyLeft', { n: p.available }) : ''}</T>
              {p.available <= 0
                ? <T size={13} w="semibold" color={colors.err} style={{ backgroundColor: colors.errTint, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, overflow: 'hidden' }}>{t('outOfStock')}</T>
                : <Stepper qty={cart[p.id] ?? 0} onChange={(q) => setQty(p.id, q)} />}
            </Row>
          </Card>
        ))}
        {cat === 'gallon' && (
          <>
            <Pressable onPress={() => go({ name: 'subscribe' })}>
              <View style={{ backgroundColor: colors.azure, borderRadius: 18, padding: 18, marginBottom: 12 }}>
                <T head w="bold" size={20} color="#fff">{t('neverRunOut')}</T>
                <T color="rgba(255,255,255,.9)" style={{ marginVertical: 6 }}>{t('neverRunOutSub')}</T>
                <Btn kind="white" small title={t('startSub')} onPress={() => go({ name: 'subscribe' })} style={{ alignSelf: 'flex-start' }} />
              </View>
            </Pressable>
            <Card><T w="bold">{t('returnableVs')}</T><T color={colors.muted} size={14}>{t('returnableVsBody')}</T></Card>
          </>
        )}
      </ScrollView>
      {n > 0 && <BottomBar label={`${n} ${t('items')}`} value={omr(sum, lang)} cta={t('checkout')} onPress={() => go({ name: 'checkout' })} />}
    </View>
  );
}

// ---------------- Checkout ----------------
function PaymentPicker({ method, setMethod, card, setCard }: { method: string; setMethod: (m: any) => void; card: string; setCard: (c: string) => void }) {
  const { t, lang, me } = useApp();
  return (
    <Card>
      <T w="bold" style={{ marginBottom: 8 }}>{t('payWith')}</T>
      <Row style={{ flexWrap: 'wrap' }}>
        {(['wallet', 'card', 'cod'] as const).map((m) => <Chip key={m} label={m === 'wallet' ? `${t('wallet')} · ${omr(me?.walletBaisa ?? 0, lang)}` : t(m)} on={method === m} onPress={() => setMethod(m)} />)}
      </Row>
      {method === 'card' && (
        <View style={{ marginTop: 10 }}>
          <T size={13} w="semibold">{t('cardNumber')}</T>
          <KInput style={[input, { marginTop: 6 }]} value={card} onChangeText={setCard} keyboardType="number-pad" />
          <T size={12} color={colors.muted} style={{ marginTop: 4 }}>{t('testCardHint')}</T>
        </View>
      )}
    </Card>
  );
}

export function CheckoutScreen() {
  const { t, lang, token, me, cart, products, setQty, name, clearCart, refreshMe, reloadCatalog, go, promotions } = useApp();
  const [addrId, setAddrId] = useState<number | null>(null);
  const addr = me?.addresses?.find((a: any) => a.id === addrId) ?? me?.addresses?.[0];
  const [nonce, setNonce] = useState(0);
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState('');
  const [method, setMethod] = useState<'wallet' | 'card' | 'cod'>('cod');
  const [card, setCard] = useState('4242 4242 4242 4242');
  const [quote, setQuote] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => Object.entries(cart).map(([productId, qty]) => ({ productId, qty })), [cart]);
  useEffect(() => { if (token && items.length) api('/api/quote', { token, body: { items } }).then(setQuote).catch(() => setQuote(null)); }, [token, items]);

  if (!token) return <Screen title={t('checkout')}><Card><T w="bold">{t('signInToContinue')}</T><Btn title={t('signIn')} onPress={() => go({ name: 'login' })} style={{ marginTop: 10 }} /></Card></Screen>;
  if (!items.length) return <Screen title={t('checkout')}><Card><T>{t('cartEmpty')}</T></Card></Screen>;

  const place = async () => {
    setBusy(true); setErr('');
    try {
      const o = await api('/api/orders', { token, body: { items, addressId: addr.id, deliveryDate: date, slot, paymentMethod: method, card: method === 'card' ? { number: card } : undefined, channel: 'app' } });
      clearCart(); refreshMe(); reloadCatalog(); go({ name: 'order', id: o.id, fresh: true });
    } catch (e) {
      const code = (e as ApiErr).code;
      setErr(errorText(lang, code));
      if (code === 'out_of_stock') reloadCatalog();
      if (code === 'out_of_stock' || code === 'slot_full' || code === 'slot_closed') setNonce((n) => n + 1);
    } finally { setBusy(false); }
  };

  return (
    <Screen title={t('checkout')} footer={quote && <BottomBar label={t('total')} value={omr(quote.total_baisa, lang)} cta={busy ? t('placing') : t('placeOrder')} onPress={place} disabled={busy || !addr || !slot} />}>
      <Card>
        {items.map(({ productId, qty }) => {
          const p = products.find((x) => x.id === productId);
          return p && <Row key={p.id} gap={10} style={{ paddingVertical: 6 }}><Image source={imageOf(p)} style={{ width: 48, height: 48, borderRadius: 10 }} /><View style={{ flex: 1 }}><T w="semibold">{name(p)}</T><T size={13} color={colors.muted}>{omr(p.price_baisa, lang)}</T></View><Stepper qty={qty} onChange={(q) => setQty(p.id, q)} /></Row>;
        })}
      </Card>
      <Card>
        <T w="bold" style={{ marginBottom: 8 }}>{t('deliveryAddress')}</T>
        <AddressList selectedId={addr?.id} onSelect={setAddrId} />
      </Card>
      {addr && <SlotPicker addressId={addr.id} items={items} date={date} slot={slot} nonce={nonce} onPick={(d, x) => { setDate(d); setSlot(x); }} />}
      <PaymentPicker method={method} setMethod={setMethod} card={card} setCard={setCard} />
      {quote && (
        <Card>
          {quote.lines.filter((l: any) => l.free).map((l: any) => { const p = products.find((x) => x.id === l.productId); const pr = promotions.find((x) => x.id === l.promoId); return p && <Row key={`free-${l.productId}`} style={{ justifyContent: 'space-between' }}><T style={{ flex: 1 }}>{name(p)} × {l.qty}{pr ? ` · ${lang === 'ar' ? pr.name_ar : pr.name_en}` : ''}</T><T w="bold" color={colors.ok}>{t('freeItem')}</T></Row>; })}
          <Row style={{ justifyContent: 'space-between' }}><T>{t('goods')}</T><T>{omr(quote.goods_baisa, lang)}</T></Row>
          <Row style={{ justifyContent: 'space-between' }}><T>{t('deliveryFee')}</T><T>{quote.delivery_fee_baisa > 0 ? omr(quote.delivery_fee_baisa, lang) : t('freeDelivery')}</T></Row>
          <Row style={{ justifyContent: 'space-between' }}><T size={13} color={colors.muted}>{t('vatIncluded')}</T><T size={13} color={colors.muted}>{omr(vatOf(quote.goods_baisa + quote.delivery_fee_baisa), lang)}</T></Row>
          {quote.to_free_delivery_baisa > 0 && <T size={13} color={colors.azure} style={{ marginTop: 6 }}>{t('addForFreeDelivery', { a: omr(quote.to_free_delivery_baisa, lang) })}</T>}
          {quote.deposit_baisa > 0 && <Row style={{ justifyContent: 'space-between' }}><T style={{ flex: 1 }}>{t('depositNoVat')}</T><T>{omr(quote.deposit_baisa, lang)}</T></Row>}
          {quote.empties_expected > 0 && <T size={13} color={colors.azure} style={{ marginTop: 8 }}>♻ {t('swapNote', { e: quote.empties_expected })}</T>}
          {quote.new_bottles > 0 && <T size={13} color={colors.muted}>{t('depositNote', { n: quote.new_bottles })}</T>}
        </Card>
      )}
      {!!err && <T color={colors.err} w="semibold">{err}</T>}
    </Screen>
  );
}

// Date and slot picker. Statuses come from live van capacity, so full slots close by themselves.
const SLOT_TONE: Record<string, { bg: string; fg: string }> = {
  open: { bg: colors.okTint, fg: colors.ok }, few: { bg: colors.warnTint, fg: colors.warn },
  full: { bg: colors.errTint, fg: colors.err }, closed: { bg: colors.line, fg: colors.muted },
};
function SlotPicker({ addressId, items, date, slot, onPick, nonce }: {
  addressId: number; items: { productId: string; qty: number }[]; date: string; slot: string; onPick: (d: string, s: string) => void; nonce: number;
}) {
  const { t, lang, token } = useApp();
  const [data, setData] = useState<any>(null);
  const key = JSON.stringify(items);
  useEffect(() => {
    let live = true;
    const h = setTimeout(() => {
      api('/api/slots', { token, body: { addressId, items } }).then((d) => {
        if (!live) return;
        setData(d);
        const cur = d.days.find((x: any) => x.date === date)?.slots.find((s: any) => s.id === slot);
        if (!cur || cur.status === 'full' || cur.status === 'closed') {
          for (const x of d.days) {
            const f = x.slots.find((s: any) => s.status === 'open' || s.status === 'few');
            if (f) { onPick(x.date, f.id); return; }
          }
          onPick('', '');
        }
      }).catch(() => {});
    }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [addressId, key, nonce]);
  if (!data) return <Card><ActivityIndicator color={colors.azure} /></Card>;
  const open = (s: any) => s.status === 'open' || s.status === 'few';
  const day = data.days.find((d: any) => d.date === date);
  return (
    <Card>
      <T w="bold" style={{ marginBottom: 6 }}>{t('deliveryDay')}</T>
      {!data.days.some((d: any) => d.slots.some(open)) && <T color={colors.err} w="semibold">{t('noSlots')}</T>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}><Row>{data.days.map((d: any) => (
        <Chip key={d.date} label={fmtDate(lang, d.date)} on={date === d.date} disabled={!d.slots.some(open)} onPress={() => onPick(d.date, d.slots.find(open)?.id ?? '')} />
      ))}</Row></ScrollView>
      <T w="bold" style={{ marginTop: 12, marginBottom: 6 }}>{t('timeSlot')}</T>
      {(day?.slots ?? data.days[0].slots).map((x: any) => {
        const can = !!day && open(x);
        const on = can && slot === x.id;
        const tone = SLOT_TONE[x.status];
        return (
          <Pressable key={x.id} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !can }} disabled={!can} onPress={() => onPick(date, x.id)}
            style={{ minHeight: 56, borderRadius: 14, borderWidth: 1.5, borderColor: on ? colors.azure : colors.lineStrong, backgroundColor: on ? colors.tint : can ? colors.white : colors.ice, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 8, justifyContent: 'center' }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T head w="bold" size={16} color={can ? colors.navy : colors.muted}>{slotLabel(x.label)}</T>
              <T size={12} w="semibold" color={tone.fg} style={{ backgroundColor: tone.bg, paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' }}>{t(`slot_${x.status}` as any)}</T>
            </Row>
          </Pressable>
        );
      })}
      <T size={12} color={colors.muted}>{t('slotHint', { h: 2 })}</T>
    </Card>
  );
}

// ---------------- Subscription ----------------
export function SubscribeScreen() {
  const { t, lang, token, me, products, slots, name, refreshMe, go } = useApp();
  const [addrId, setAddrId] = useState<number | null>(null);
  const addr = me?.addresses?.find((a: any) => a.id === addrId) ?? me?.addresses?.[0];
  const [productId, setProductId] = useState('r189');
  const [qty, setQty] = useState(4);
  const [freq, setFreq] = useState<'weekly' | 'biweekly' | 'monthly'>('weekly');
  const [day, setDay] = useState<number>(() => (new Date().getUTCDay() + 1) % 7);
  const [slot, setSlot] = useState<string>('');
  const [method, setMethod] = useState<'wallet' | 'card' | 'cod'>('cod');
  const [card, setCard] = useState('4242 4242 4242 4242');
  const [err, setErr] = useState('');
  useEffect(() => { if (!slot && slots.length) setSlot(slots[0].id); }, [slots]);
  const p = products.find((x) => x.id === productId);
  if (!token) return <Screen title={t('subTitle')}><Card><T w="bold">{t('signInToContinue')}</T><Btn title={t('signIn')} onPress={() => go({ name: 'login' })} style={{ marginTop: 10 }} /></Card></Screen>;
  const start = async () => {
    setErr('');
    try {
      const r = await api('/api/subscriptions', { token, body: { productId, qty, frequency: freq, addressId: addr.id, deliveryDay: day, slot, paymentMethod: method, card: method === 'card' ? { number: card } : undefined } });
      await refreshMe(); go({ name: 'order', id: r.firstOrder.id, fresh: true });
    } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  return (
    <Screen title={t('subTitle')} footer={addr && <BottomBar label={t('perDelivery')} value={omr((p?.price_baisa ?? 0) * qty, lang)} cta={t('startSubscription')} onPress={start} />}>
      <Card><Row style={{ flexWrap: 'wrap' }}>{products.filter((x) => x.subscribable).map((x) => <Chip key={x.id} label={name(x)} on={productId === x.id} onPress={() => setProductId(x.id)} />)}</Row></Card>
      <Card>
        <T color={colors.muted}>{t('bottlesPerDelivery')}</T>
        <Row style={{ justifyContent: 'space-between', marginVertical: 8 }}>
          <Pressable accessibilityLabel="Less" onPress={() => setQty(Math.max(1, qty - 1))} style={[s.round, { width: 56, height: 56, borderRadius: 28 }]}><T size={26}>−</T></Pressable>
          <T head w="bold" size={44}>{qty}</T>
          <Pressable accessibilityLabel="More" onPress={() => setQty(Math.min(50, qty + 1))} style={[s.round, { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.azure, borderColor: colors.azure }]}><T size={26} color="#fff">+</T></Pressable>
        </Row>
        {p?.kind === 'returnable' && <T size={13} color={colors.muted}>{t('swapEach', { n: qty })}</T>}
      </Card>
      <Card><T color={colors.muted} style={{ marginBottom: 8 }}>{t('howOften')}</T><Row style={{ flexWrap: 'wrap' }}>{(['weekly', 'biweekly', 'monthly'] as const).map((f) => <Chip key={f} label={t(f)} on={freq === f} onPress={() => setFreq(f)} />)}</Row></Card>
      <Card><T w="bold" style={{ marginBottom: 8 }}>{t('deliveryAddress')}</T><AddressList selectedId={addr?.id} onSelect={setAddrId} /></Card>
      {addr && (
        <Card>
          <T color={colors.muted} style={{ marginBottom: 8 }}>{t('deliveryDayArea')}</T>
          <Row style={{ flexWrap: 'wrap' }}>{[0, 1, 2, 3, 4, 5, 6].map((d) => <Chip key={d} label={dayName(lang, d)} on={day === d} onPress={() => setDay(d)} />)}</Row>
          <T color={colors.muted} style={{ marginVertical: 8 }}>{t('timeSlot')}</T>
          <Row style={{ flexWrap: 'wrap' }}>{slots.map((x) => <Chip key={x.id} label={slotLabel(x.label)} on={slot === x.id} onPress={() => setSlot(x.id)} />)}</Row>
        </Card>
      )}
      <PaymentPicker method={method} setMethod={setMethod} card={card} setCard={setCard} />
      {!!err && <T color={colors.err} w="semibold">{err}</T>}
    </Screen>
  );
}

// ---------------- Orders + tracking ----------------
export function OrdersScreen() {
  const { t, lang, token, go } = useApp();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { if (token) api('/api/orders', { token }).then(setList); }, [token]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.ice }}>
      <View style={{ backgroundColor: '#fff', paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderColor: colors.line }}><T head w="bold" size={26}>{t('orders')}</T></View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 96 }}>
        {!token && <Card><T>{t('signInToContinue')}</T><Btn title={t('signIn')} onPress={() => go({ name: 'login' })} style={{ marginTop: 8 }} /></Card>}
        {token && !list && <ActivityIndicator color={colors.azure} />}
        {list?.length === 0 && <Card><T>{t('noOrders')}</T></Card>}
        {list?.map((o) => (
          <Pressable key={o.id} onPress={() => go({ name: 'order', id: o.id })}>
            <Card>
              <Row style={{ justifyContent: 'space-between' }}><T w="bold">{o.number}</T><StatusPill s={o.status} /></Row>
              <T color={colors.muted} size={13}>{lang === 'ar' ? o.summary_ar : o.summary_en}</T>
              <Row style={{ justifyContent: 'space-between', marginTop: 4 }}><T size={13} color={colors.muted}>{fmtDate(lang, o.delivery_date)} · {slotLabel(o.slot)}</T><T w="bold">{omr(o.total_baisa, lang)}</T></Row>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function StatusPill({ s: st }: { s: string }) {
  const { t } = useApp();
  const live = st === 'out_for_delivery';
  const bad = st === 'cancelled' || st === 'failed';
  return <T size={12} w="semibold" color={live ? '#fff' : bad ? colors.err : st === 'delivered' ? colors.ok : colors.azureDark}
    style={{ backgroundColor: live ? colors.azure : bad ? '#FBECEB' : st === 'delivered' ? colors.okTint : colors.tint, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' }}>{t(`status_${st}` as any)}</T>;
}

const ROUTE: [number, number][] = [[60, 300], [60, 210], [160, 210], [160, 120], [300, 120], [300, 60], [420, 60]];
function pointAt(progress: number) {
  const seg = ROUTE.slice(1).map((p, i) => Math.hypot(p[0] - ROUTE[i][0], p[1] - ROUTE[i][1]));
  let d = seg.reduce((a, b) => a + b, 0) * progress;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i]) { const f = d / seg[i]; return [ROUTE[i][0] + (ROUTE[i + 1][0] - ROUTE[i][0]) * f, ROUTE[i][1] + (ROUTE[i + 1][1] - ROUTE[i][1]) * f]; }
    d -= seg[i];
  }
  return ROUTE[ROUTE.length - 1];
}

function TrackMap({ progress }: { progress: number }) {
  const path = 'M ' + ROUTE.map((p) => p.join(' ')).join(' L ');
  const [x, y] = pointAt(progress);
  return (
    <Svg viewBox="0 0 480 340" width="100%" height={260} preserveAspectRatio="xMidYMid slice" accessibilityLabel="Van position on route">
      <Rect width="480" height="340" fill={colors.mapGround} />
      {[40, 150, 260].map((yy) => <Rect key={yy} x="0" y={yy} width="480" height="18" fill="#fff" />)}
      {[30, 140, 280, 400].map((xx) => <Rect key={xx} x={xx} y="0" width="18" height="340" fill="#fff" />)}
      <Path d={path} fill="none" stroke={colors.azure} strokeWidth={5} strokeDasharray="2 10" strokeLinecap="round" />
      <Circle cx="420" cy="60" r="11" fill={colors.azure} stroke="#fff" strokeWidth={4} />
      <G x={x} y={y}><Circle r="18" fill={colors.azure} stroke="#fff" strokeWidth={4} /><Rect x={-8} y={-5} width={16} height={10} rx={2} fill="#fff" /></G>
    </Svg>
  );
}

export function OrderScreen({ id, fresh }: { id: number; fresh?: boolean }) {
  const { t, lang, token, refreshMe, back, rtl, go } = useApp();
  const insets = useSafeAreaInsets();
  const [o, setO] = useState<any>(null);
  const load = () => api(`/api/orders/${id}`, { token }).then(setO).catch(() => {});
  useEffect(() => { load(); const h = setInterval(load, 8000); return () => clearInterval(h); }, [id]);
  if (!o) return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={colors.azure} /></View>;
  const live = o.status === 'out_for_delivery';
  const gps = live && o.tracking.live && o.tracking.van && o.tracking.dest;
  const at = (st: string) => o.events.find((e: any) => e.status === st);
  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 80 }}>
        <View>
          {/* Live: the van's GPS from the driver app. Otherwise a simulated progress line, labelled as demo. */}
          {gps ? <LiveMap van={o.tracking.van} dest={o.tracking.dest} />
            : (live || o.status === 'delivered') ? <TrackMap progress={o.tracking.progress} /> : <View style={{ height: insets.top + 70, backgroundColor: colors.azure }} />}
          <Pressable accessibilityLabel="Back" onPress={back} style={[s.round, s.float, { position: 'absolute', top: insets.top + 10, start: 16, backgroundColor: '#fff', width: 48, height: 48, borderRadius: 24 }]}><T size={26}>{rtl ? '›' : '‹'}</T></Pressable>
        </View>
        <View style={{ padding: 20, marginTop: -20, backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
          {fresh && <T color={colors.ok} w="semibold" style={{ marginBottom: 8 }}>✓ {t('orderPlaced')}</T>}
          <Row style={{ justifyContent: 'space-between' }}>
            {gps ? <T w="semibold" color={colors.azure}>{o.tracking.next ? t('trk_next') : t('trk_stopsBefore', { n: o.tracking.stopsBefore })}</T>
              : live && o.tracking.stopsBefore != null ? <T w="semibold" color={colors.azure}>{t('onTheWay', { n: o.tracking.stopsBefore })}</T> : <StatusPill s={o.status} />}
            <T size={13} color={colors.muted}>#{o.number}</T>
          </Row>
          <T head w="bold" size={28} style={{ marginVertical: 6 }}>
            {gps ? t('trk_etaLive', { t: fmtTime(lang, o.tracking.eta) }) : live && o.tracking.eta ? t('arriving', { t: fmtTime(lang, o.tracking.eta) }) : `${fmtDate(lang, o.delivery_date)} · ${slotLabel(o.slot)}`}
          </T>
          {live && !gps && <T size={12} color={colors.muted}>{t('trk_simulated')}</T>}
          {o.driver_name && (
            <Card style={{ marginTop: 6 }}>
              <Row gap={12}>
                <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.azure, alignItems: 'center', justifyContent: 'center' }}><T w="bold" color="#fff">{o.driver_name.slice(0, 2).toUpperCase()}</T></View>
                <View style={{ flex: 1 }}><T w="bold">{o.driver_name}</T><T size={13} color={colors.muted}>{t('van')} {o.van_no} · {o.route_code}</T></View>
                <Pressable accessibilityLabel="Call driver" onPress={() => Linking.openURL(`tel:${o.driver_phone.replace(/\s/g, '')}`)} style={[s.round, { backgroundColor: colors.azure, borderColor: colors.azure, width: 48, height: 48, borderRadius: 24 }]}><T color="#fff" size={18}>☎</T></Pressable>
              </Row>
            </Card>
          )}
          <View style={{ marginVertical: 8 }}>
            {(o.status === 'cancelled' || o.status === 'failed' ? o.events.map((e: any) => e.status) : STATUS_STEPS).map((st: string, i: number) => {
              const e = at(st);
              return (
                <Row key={st + i} style={{ justifyContent: 'space-between', paddingVertical: 7 }}>
                  <Row gap={10}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: e ? colors.azure : colors.line }} /><View><T w={e ? 'semibold' : 'regular'} color={e ? colors.azure : colors.muted}>{t(`status_${st}` as any)}</T>{!!e?.note && <T size={12} color={colors.muted}>{e.note}</T>}</View></Row>
                  <T size={13} color={colors.muted}>{e ? fmtTime(lang, e.at) : '–'}</T>
                </Row>
              );
            })}
          </View>
          {o.empties_expected > 0 && !['delivered', 'cancelled', 'failed'].includes(o.status) && <Card style={{ backgroundColor: colors.tint, borderWidth: 0 }}><T w="semibold">♻ {t('keepEmpties', { n: o.empties_expected })}</T></Card>}
          <Card>
            {o.items.map((i: any) => <Row key={i.id} style={{ justifyContent: 'space-between' }}><T style={{ flex: 1 }}>{lang === 'ar' ? i.name_ar : i.name_en} × {i.qty}{i.is_free ? ` · ${lang === 'ar' ? i.promo_ar : i.promo_en}` : ''}</T><T color={i.is_free ? colors.ok : colors.navy}>{i.is_free ? t('freeItem') : omr(i.line_baisa, lang)}</T></Row>)}
            <Row style={{ justifyContent: 'space-between' }}><T>{t('deliveryFee')}</T><T>{o.delivery_fee_baisa > 0 ? omr(o.delivery_fee_baisa, lang) : t('freeDelivery')}</T></Row>
            <Row style={{ justifyContent: 'space-between' }}><T size={13} color={colors.muted}>{t('vatIncluded')}</T><T size={13} color={colors.muted}>{omr(vatOf(o.goods_baisa + o.delivery_fee_baisa), lang)}</T></Row>
            {o.deposit_baisa > 0 && <Row style={{ justifyContent: 'space-between' }}><T style={{ flex: 1 }}>{t('depositNoVat')}</T><T>{omr(o.deposit_baisa, lang)}</T></Row>}
            <Row style={{ justifyContent: 'space-between', marginTop: 6 }}><T w="bold">{t('total')}</T><T w="bold">{omr(o.total_baisa, lang)}</T></Row>
            <Row gap={12} style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderColor: colors.line }}>
              <View accessibilityLabel={t('einvoiceQr')} style={{ width: 72, height: 72, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lineStrong, borderRadius: 10, alignItems: 'center', justifyContent: 'center', padding: 4 }}>
                <T size={9} color={colors.muted} style={{ textAlign: 'center' }}>QR{'\n'}{t('einvoiceQr')}</T>
              </View>
              <T size={12} color={colors.muted} style={{ flex: 1 }}>#{o.number}{'\n'}{t(o.payment_method)}{o.card_last4 ? ` ••${o.card_last4}` : ''} · {t(`pay_${o.payment_status}` as any)}</T>
            </Row>
          </Card>
          <Btn kind="ghost" title={t('reportProblem')} onPress={() => go({ name: 'help', orderId: id })} />
          {(o.status === 'placed' || o.status === 'confirmed') && <Btn kind="ghost" title={t('cancelOrder')} onPress={async () => { await api(`/api/orders/${id}/cancel`, { token, body: {} }); load(); refreshMe(); }} />}
        </View>
      </ScrollView>
    </View>
  );
}

// ---------------- Account ----------------
export function AccountScreen() {
  const { t, lang, token, me, refreshMe, setToken, setLang, name, go } = useApp();
  const insets = useSafeAreaInsets();
  const [amount, setAmount] = useState(5);
  const [card, setCard] = useState('4242 4242 4242 4242');
  const [err, setErr] = useState('');
  const [ledger, setLedger] = useState<any[]>([]);
  const load = () => { if (token) api('/api/bottles', { token }).then((r) => setLedger(r.ledger)); refreshMe(); };
  useEffect(() => { load(); }, [token]);
  if (!token || !me) return <View style={{ flex: 1, padding: 16, paddingTop: insets.top + 16, backgroundColor: colors.ice }}><Card><T>{t('signInToContinue')}</T><Btn title={t('signIn')} onPress={() => go({ name: 'login' })} style={{ marginTop: 8 }} /></Card></View>;
  const sub = me.subscription;
  return (
    <KScroll style={{ flex: 1, backgroundColor: colors.ice }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: 96 }}>
      <T head w="bold" size={26}>{me.name || me.phone}</T>
      <T color={colors.muted} style={{ marginBottom: 12 }}>{me.phone}</T>
      <Row gap={12} style={{ alignItems: 'stretch' }}>
        <Card style={{ flex: 1 }}><T size={13} color={colors.muted}>{t('emptiesWithYou')}</T><T head w="bold" size={30}>{me.bottlesHeld}</T><T size={12} color={colors.muted}>{t('depositHeld')}: {omr(me.depositBaisa, lang)}</T></Card>
        <Card style={{ flex: 1 }}><T size={13} color={colors.muted}>{t('walletBalance')}</T><T head w="bold" size={22} style={{ marginTop: 6 }}>{omr(me.walletBaisa, lang)}</T></Card>
      </Row>
      {sub && (
        <Card>
          <T size={13} color={colors.muted}>{t('activeSub')} · {t(sub.status === 'active' ? 'active' : 'paused')}</T>
          <T w="bold">{sub.qty} × {name(sub)} · {t(sub.frequency)}</T>
          <T size={13} color={colors.muted}>{dayName(lang, sub.delivery_day)} {slotLabel(sub.slot)} · {t('nextOn', { d: fmtDate(lang, sub.next_date) })}</T>
          <Row style={{ marginTop: 8 }}>
            <Btn small kind="ghost" title={sub.status === 'active' ? t('pause') : t('resume')} onPress={async () => { await api(`/api/subscriptions/${sub.id}`, { token, method: 'PATCH', body: { status: sub.status === 'active' ? 'paused' : 'active' } }); refreshMe(); }} />
            <Btn small kind="ghost" title={t('cancel')} onPress={async () => { await api(`/api/subscriptions/${sub.id}`, { token, method: 'PATCH', body: { status: 'cancelled' } }); refreshMe(); }} />
          </Row>
        </Card>
      )}
      <Card>
        <T w="bold" style={{ marginBottom: 8 }}>{t('addressBook')}</T>
        <AddressList />
      </Card>
      <Card>
        <T w="bold" style={{ marginBottom: 8 }}>{t('topUpWallet')}</T>
        <Row>{[5, 10, 20].map((a) => <Chip key={a} label={omr(a * 1000, lang)} on={amount === a} onPress={() => setAmount(a)} />)}</Row>
        <KInput style={[input, { marginTop: 10 }]} value={card} onChangeText={setCard} keyboardType="number-pad" accessibilityLabel={t('cardNumber')} />
        <T size={12} color={colors.muted} style={{ marginVertical: 4 }}>{t('testCardHint')}</T>
        <Btn title={t('topUp')} onPress={async () => { setErr(''); try { await api('/api/wallet/topup', { token, body: { amountBaisa: amount * 1000, card: { number: card } } }); load(); } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); } }} />
        {!!err && <T color={colors.err}>{err}</T>}
      </Card>
      <Card>
        <T w="bold" style={{ marginBottom: 6 }}>{t('bottleLedger')}</T>
        {ledger.slice(0, 8).map((l) => <Row key={l.id} style={{ justifyContent: 'space-between', paddingVertical: 4 }}><T size={13} color={colors.muted} style={{ flex: 1 }}>{l.number ? `${l.number} · ` : ''}{l.note}</T><T size={13}>{l.bottles_after}</T></Row>)}
      </Card>
      <Card>
        <Row style={{ justifyContent: 'space-between' }} gap={10}><View style={{ flex: 1 }}><T w="bold">{t('helpTitle')}</T><T size={13} color={colors.muted}>{t('helpSub')}</T></View><Btn small title={t('help')} onPress={() => go({ name: 'help' })} /></Row>
      </Card>
      <Card>
        <T w="bold" style={{ marginBottom: 8 }}>{t('language')}</T>
        <Row><Chip label="English" on={lang === 'en'} onPress={() => setLang('en')} /><Chip label="العربية" on={lang === 'ar'} onPress={() => setLang('ar')} /></Row>
      </Card>
      <Btn kind="ghost" title={t('signOut')} onPress={() => { api('/api/auth/logout', { token, body: {} }).catch(() => {}); setToken(null); }} />
    </KScroll>
  );
}

// ---------------- Login ----------------
export function LoginScreen() {
  const { t, lang, setToken, back } = useApp();
  const [phone, setPhone] = useState('');
  const [nm, setNm] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const verify = async (p: string, c: string) => {
    setErr('');
    try { const r = await api('/api/auth/verify', { body: { phone: p, code: c, name: nm } }); setToken(r.token); back(); }
    catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  return (
    <Screen title={t('signIn')}>
      <Card>
        {!sent ? (
          <>
            <T w="semibold" size={14}>{t('phone')}</T>
            <KInput style={[input, { marginVertical: 8 }]} keyboardType="phone-pad" placeholder="+968 9XXX XXXX" value={phone} onChangeText={setPhone} />
            <T w="semibold" size={14}>{t('yourName')}</T>
            <KInput style={[input, { marginVertical: 8 }]} value={nm} onChangeText={setNm} />
            <Btn title={t('sendCode')} disabled={phone.replace(/\D/g, '').length < 8} onPress={async () => { try { const r = await api('/api/auth/otp', { body: { phone } }); setSent(r.demoCode); setPhone(r.phone); } catch { setErr(errorText(lang)); } }} />
            <Btn kind="ghost" title={`${t('demoLogin')} (Ahmed)`} onPress={() => verify('+96890000001', '1234')} style={{ marginTop: 10 }} />
          </>
        ) : (
          <>
            <T color={colors.muted}>{t('demoCode', { c: sent })}</T>
            <KInput style={[input, { marginVertical: 8, fontSize: 22, letterSpacing: 6 }]} keyboardType="number-pad" value={code} onChangeText={setCode} autoFocus />
            <Btn title={t('verify')} onPress={() => verify(phone, code)} />
          </>
        )}
        {!!err && <T color={colors.err} style={{ marginTop: 8 }}>{err}</T>}
      </Card>
    </Screen>
  );
}

// ---------------- Help: chat bot ----------------
// Guided quick replies plus typed questions, answered by the server from the customer's own data.
// "Talk to a person" turns the chat into a help request the back office follows up.
type Msg = { from: 'bot' | 'me'; text: string };
export function HelpScreen({ orderId }: { orderId?: number }) {
  const { t, lang, token, go, rtl } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [quick, setQuick] = useState<string[]>([]);
  const [handover, setHandover] = useState(false);
  const [topic, setTopic] = useState<string>('');
  const [note, setNote] = useState('');
  const [text, setText] = useState('');
  const [tickets, setTickets] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const scroll = useRef<any>(null);
  const ask = async (body: { intent?: string; text?: string }, mine?: string) => {
    if (mine) setMsgs((m) => [...m, { from: 'me', text: mine }]);
    try {
      const r = await api('/api/help/chat', { token, body: { ...body, lang } });
      setMsgs((m) => [...m, { from: 'bot', text: r.text }]);
      setQuick(r.quick); setHandover(r.handover);
    } catch { setMsgs((m) => [...m, { from: 'bot', text: errorText(lang) }]); }
  };
  const loadTickets = () => { if (token) api('/api/support', { token }).then(setTickets).catch(() => {}); };
  useEffect(() => { if (token) { ask({}); loadTickets(); } }, [token, lang]);
  useEffect(() => { scroll.current?.scrollToEnd({ animated: true }); }, [msgs, handover]);
  if (!token) return <Screen title={t('helpTitle')}><Card><T>{t('signInToContinue')}</T><Btn title={t('signIn')} onPress={() => go({ name: 'login' })} style={{ marginTop: 10 }} /></Card></Screen>;
  const sendText = () => { const v = text.trim(); if (!v) return; setText(''); ask({ text: v }, v); };
  const submit = async () => {
    setErr('');
    const transcript = msgs.slice(-8).map((m) => `${m.from === 'me' ? 'Customer' : 'Bot'}: ${m.text.replace(/\n/g, ' ')}`).join(' | ');
    try {
      const r = await api('/api/support', { token, body: { orderId: orderId ?? null, topic, note: [note.trim(), transcript].filter(Boolean).join(' || ').slice(0, 500) } });
      setMsgs((m) => [...m, { from: 'bot', text: t('ticketCreated', { n: r.number, h: SUPPORT_CONTACT.hours }) }]);
      setHandover(false); setTopic(''); setNote(''); setQuick(['menu']); loadTickets();
    } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.ice }}>
      <Header title={t('helpTitle')} />
      <KScroll ref={scroll} contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>
        <Card>
          <Row style={{ justifyContent: 'space-between' }} gap={10}>
            <View style={{ flex: 1 }}><T w="bold">{t('callUs')} · <T w="bold" style={{ writingDirection: 'ltr' }}>{SUPPORT_CONTACT.phone}</T></T><T size={12} color={colors.muted}>{SUPPORT_CONTACT.hours} · {t('demoContact')}</T></View>
            <Btn small title={t('callUs')} onPress={() => Linking.openURL(SUPPORT_CONTACT.tel)} />
          </Row>
        </Card>
        {msgs.map((m, i) => (
          <View key={i} style={{ alignSelf: m.from === 'me' ? 'flex-end' : 'flex-start', maxWidth: '85%', marginBottom: 8 }}>
            <View style={{ backgroundColor: m.from === 'me' ? colors.azure : colors.white, borderWidth: m.from === 'me' ? 0 : 1, borderColor: colors.line, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14 }}>
              <T color={m.from === 'me' ? colors.white : colors.navy}>{m.text}</T>
            </View>
          </View>
        ))}
        {!handover && quick.length > 0 && <Row style={{ flexWrap: 'wrap', marginTop: 4 }} gap={8}>{quick.map((q) => <Chip key={q} label={t(`bot_q_${q}` as any)} on={false} onPress={() => ask({ intent: q }, t(`bot_q_${q}` as any))} />)}</Row>}
        {handover && (
          <Card>
            <T w="bold" style={{ marginBottom: 8 }}>{t('pickTopic')}</T>
            <Row style={{ flexWrap: 'wrap' }} gap={8}>{SUPPORT_TOPICS.map((x) => <Chip key={x} label={t(`topic_${x}` as any)} on={topic === x} onPress={() => setTopic(x)} />)}</Row>
            <KInput style={[input, { marginTop: 10, textAlign: rtl ? 'right' : 'left' }]} value={note} onChangeText={setNote} placeholder={t('addNote')} accessibilityLabel={t('addNote')} multiline />
            <Btn title={t('submitRequest')} disabled={!topic} onPress={submit} style={{ marginTop: 10 }} />
            {!!err && <T color={colors.err}>{err}</T>}
          </Card>
        )}
        {tickets.length > 0 && (
          <Card style={{ marginTop: 12 }}>
            <T w="bold" style={{ marginBottom: 6 }}>{t('myRequests')}</T>
            {tickets.slice(0, 5).map((x) => <Row key={x.id} style={{ justifyContent: 'space-between', paddingVertical: 4 }}><T size={13} style={{ flex: 1 }}>{x.number} · {t(`topic_${x.topic}` as any)}{x.order_number ? ` · ${x.order_number}` : ''}</T><T size={13} w="semibold" color={x.status === 'resolved' ? colors.ok : colors.warn}>{t(`ticket_${x.status}` as any)}</T></Row>)}
          </Card>
        )}
      </KScroll>
      <Row gap={8} style={{ padding: 12, backgroundColor: colors.white, borderTopWidth: 1, borderColor: colors.line }}>
        <KInput style={[input, { flex: 1, textAlign: rtl ? 'right' : 'left' }]} value={text} onChangeText={setText} placeholder={t('chatPlaceholder')} accessibilityLabel={t('chatPlaceholder')} onSubmitEditing={sendText} returnKeyType="send" />
        <Btn small title={t('send')} onPress={sendText} disabled={!text.trim()} />
      </Row>
    </View>
  );
}
