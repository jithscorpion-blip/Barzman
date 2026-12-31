import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { createContext, forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { Dimensions, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewProps, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { DEMO_SERVER_URL } from '../../shared/server';
import { t as tt, type Key, type Lang } from '../../shared/i18n';

// ---------- API ----------
// Set EXPO_PUBLIC_API_URL to the laptop's LAN address (or the hosted demo) when running on a phone.
export const API_URL: string =
  process.env.EXPO_PUBLIC_API_URL ||
  // Release builds (the APK) always talk to the hosted demo; only dev builds fall back to the laptop.
  (__DEV__ ? (Constants.expoConfig?.extra as any)?.apiUrl ?? 'http://localhost:3000' : DEMO_SERVER_URL);

export class ApiErr extends Error { constructor(public status: number, public code: string) { super(code); } }

// The free demo server sleeps when idle and takes about a minute to wake. Keep trying for up to 90 s,
// and let the UI show a "waking up" banner once a request has been waiting for a few seconds.
let pending = 0;
const wakeSubs = new Set<(slow: boolean) => void>();
const setSlow = (v: boolean) => wakeSubs.forEach((f) => f(v));
export function useServerWaking() {
  const [slow, setS] = useState(false);
  useEffect(() => { wakeSubs.add(setS); return () => { wakeSubs.delete(setS); }; }, []);
  return slow;
}
const WAKE_MS = 90000;

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; token?: string | null; quick?: boolean } = {}): Promise<T> {
  // quick: background calls (GPS pings) try once, briefly, and never show the waking banner.
  const wakeMs = opts.quick ? 15000 : WAKE_MS;
  const started = Date.now();
  if (!opts.quick) pending++;
  const slowTimer = opts.quick ? undefined : setTimeout(() => setSlow(true), 4000);
  try {
    for (;;) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), Math.max(1000, wakeMs - (Date.now() - started)));
      let r: Response;
      try {
        r = await fetch(API_URL + path, {
          method: opts.method ?? (opts.body ? 'POST' : 'GET'),
          headers: { ...(opts.body ? { 'content-type': 'application/json' } : {}), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
          body: opts.body ? JSON.stringify(opts.body) : undefined,
          signal: ctl.signal,
        });
      } catch {
        // Could not connect (or gave up waiting). Retry connection failures until the wake window ends.
        clearTimeout(timer);
        if (!opts.quick && !ctl.signal.aborted && Date.now() - started < wakeMs - 5000) { await new Promise((ok) => setTimeout(ok, 4000)); continue; }
        throw new ApiErr(0, 'offline');
      }
      clearTimeout(timer);
      // Render answers 502/503 while the instance is still starting: nothing reached the app, safe to retry.
      if (!opts.quick && (r.status === 502 || r.status === 503) && Date.now() - started < wakeMs - 5000) { await new Promise((ok) => setTimeout(ok, 4000)); continue; }
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new ApiErr(r.status, data.error ?? 'generic');
      return data as T;
    }
  } finally {
    if (!opts.quick) { clearTimeout(slowTimer); if (--pending === 0) setSlow(false); }
  }
}

export const productImages: Record<string, any> = {
  r189: require('../assets/products/r189.jpg'),
  d189: require('../assets/products/d189.jpg'),
  b12: require('../assets/products/b12.jpg'),
  p15: require('../assets/products/p15.jpg'),
  p10: require('../assets/products/p10.jpg'),
  p05: require('../assets/products/p05.jpg'),
  p025: require('../assets/products/p025.jpg'),
};
/** Photo of a product: a bundle uses its base product's photo. */
export const imageOf = (p: { id: string; bundle_of?: string | null }) => productImages[p.bundle_of ?? p.id];

// ---------- Navigation (small stack + tabs, no native modules needed) ----------
export type Route =
  | { name: 'home' } | { name: 'shop' } | { name: 'orders' } | { name: 'account' }
  | { name: 'checkout' } | { name: 'subscribe' } | { name: 'login' } | { name: 'order'; id: number; fresh?: boolean }
  | { name: 'address'; id?: number } | { name: 'help'; orderId?: number };
export const TABS = ['home', 'shop', 'orders', 'account'] as const;

// ---------- App state ----------
type Ctx = {
  lang: Lang; rtl: boolean; setLang: (l: Lang) => void; t: (k: Key, v?: Record<string, string | number>) => string;
  token: string | null; setToken: (t: string | null) => void; me: any; refreshMe: () => Promise<void>;
  products: any[]; areas: any[]; slots: { id: string; label: string }[];
  promotions: any[]; delivery: { feeBaisa: number; freeFromBaisa: number } | null; cart: Record<string, number>; setQty: (id: string, q: number) => void; clearCart: () => void;
  name: (o: { name_en: string; name_ar: string }) => string;
  route: Route; go: (r: Route) => void; back: () => void; stack: Route[];
  catalogError: boolean; reloadCatalog: () => void;
};
const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangS] = useState<Lang>('en');
  const [token, setTokenS] = useState<string | null>(null);
  const [me, setMe] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [promotions, setPromotions] = useState<any[]>([]);
  const [delivery, setDelivery] = useState<{ feeBaisa: number; freeFromBaisa: number } | null>(null);
  const [areas, setAreas] = useState<any[]>([]);
  const [slots, setSlots] = useState<{ id: string; label: string }[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const [catalogError, setCatalogError] = useState(false);

  useEffect(() => {
    AsyncStorage.multiGet(['bz.lang', 'bz.token']).then(([[, l], [, tk]]) => {
      if (l === 'ar' || l === 'en') setLangS(l);
      if (tk) setTokenS(tk);
    });
  }, []);
  const reloadCatalog = useCallback(() => {
    let alive = true;
    setCatalogError(false);
    api('/api/catalog').then((c) => { if (!alive) return; setProducts(c.products); setAreas(c.areas); setSlots(c.slots ?? []); setPromotions(c.promotions ?? []); setDelivery(c.delivery ?? null); }).catch(() => alive && setCatalogError(true));
    return () => { alive = false; };
  }, []);
  useEffect(() => reloadCatalog(), [reloadCatalog]);
  // Stock can run out while items sit in the cart: trim the cart to what is still available.
  useEffect(() => {
    if (!products.length) return;
    setCart((c) => {
      let changed = false;
      const n = { ...c };
      for (const [id, q] of Object.entries(c)) {
        const max = Math.min(50, products.find((p) => p.id === id)?.available ?? 0);
        if (q > max) { changed = true; if (max <= 0) delete n[id]; else n[id] = max; }
      }
      return changed ? n : c;
    });
  }, [products]);

  const setToken = (v: string | null) => { setTokenS(v); if (v) AsyncStorage.setItem('bz.token', v); else { AsyncStorage.removeItem('bz.token'); setMe(null); } };
  const refreshMe = useCallback(async () => {
    if (!token) return;
    try { setMe(await api('/api/me', { token })); } catch (e) { if ((e as ApiErr).status === 401) setToken(null); }
  }, [token]);
  useEffect(() => { refreshMe(); }, [refreshMe]);

  const value = useMemo<Ctx>(() => ({
    lang, rtl: lang === 'ar', setLang: (l) => { setLangS(l); AsyncStorage.setItem('bz.lang', l); },
    t: (k, v) => tt(lang, k, v), token, setToken, me, refreshMe, products, areas, slots, promotions, delivery, cart,
    setQty: (id, q) => setCart((c) => {
      const max = Math.min(50, products.find((p) => p.id === id)?.available ?? 50);
      const n = { ...c }; if (q <= 0 || max <= 0) delete n[id]; else n[id] = Math.min(q, max); return n;
    }),
    clearCart: () => setCart({}),
    name: (o) => (lang === 'ar' ? o.name_ar : o.name_en),
    route: stack[stack.length - 1], stack,
    go: (r) => setStack((s) => (TABS.includes(r.name as any) ? [r] : [...s, r])),
    back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
    catalogError, reloadCatalog,
  }), [lang, token, me, refreshMe, products, areas, slots, promotions, delivery, cart, stack, catalogError, reloadCatalog]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

// ---------- Design primitives ----------
// Tokens: design-system/consumer/MASTER.md
export const colors = {
  azure: '#0077C8', azureDark: '#00609F', navy: '#0B2239', ice: '#F4F7FA', tint: '#E8F2FA',
  line: '#E2E8F0', lineStrong: '#CBD5E1', muted: '#4A5D72', white: '#fff', ok: '#1d7a46', okTint: '#E7F5EC',
  err: '#b3261e', errTint: '#FBECEB', warn: '#8A5A00', warnTint: '#FFF4DB', mapGround: '#E9EFF5', mapBlock: '#D6E2EE',
};

type W = 'regular' | 'semibold' | 'bold';
// Shown at the top of every screen while a request waits for the sleeping demo server.
export function WakeBanner() {
  const slow = useServerWaking();
  const { t } = useApp();
  if (!slow) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: colors.ice, borderBottomWidth: 1, borderColor: colors.line, paddingVertical: 10, paddingHorizontal: 16 }}>
      <T size={13} color={colors.navy}>{t('srvWaking')}</T>
    </View>
  );
}

export function T({ head, w = 'regular', size = 15, color = colors.navy, style, ...rest }: TextProps & { head?: boolean; w?: W; size?: number; color?: string }) {
  const { rtl } = useApp();
  const fontFamily = rtl
    ? { regular: 'IBMPlexSansArabic_400Regular', semibold: 'IBMPlexSansArabic_600SemiBold', bold: 'IBMPlexSansArabic_700Bold' }[w]
    : head ? 'SpaceGrotesk_700Bold' : { regular: 'Inter_400Regular', semibold: 'Inter_600SemiBold', bold: 'Inter_700Bold' }[w];
  return <Text {...rest} style={[{ fontFamily, fontSize: size, color, textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr', fontVariant: ['tabular-nums'] }, style]} />;
}

/** A row that flips for Arabic. */
export function Row({ style, children, gap = 8 }: { style?: ViewStyle | ViewStyle[]; children: ReactNode; gap?: number }) {
  const { rtl } = useApp();
  return <View style={[{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap }, style as any]}>{children}</View>;
}

export function Btn({ title, onPress, kind = 'primary', small, disabled, style }: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'white'; small?: boolean; disabled?: boolean; style?: ViewStyle }) {
  const bg = kind === 'primary' ? colors.azure : colors.white;
  const fg = kind === 'primary' ? colors.white : colors.azure;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={({ pressed }) => [{ backgroundColor: bg, borderRadius: 999, paddingVertical: small ? 9 : 14, paddingHorizontal: small ? 16 : 24, alignItems: 'center', justifyContent: 'center', minHeight: 44, opacity: disabled ? 0.5 : pressed ? 0.85 : 1, borderWidth: kind === 'ghost' ? 1.5 : 0, borderColor: colors.lineStrong }, style]}>
      <T w="semibold" color={fg} size={small ? 14 : 16} style={{ textAlign: 'center' }}>{title}</T>
    </Pressable>
  );
}

export function Chip({ label, on, onPress, disabled }: { label: string; on: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on, disabled }} onPress={onPress} disabled={disabled}
      style={{ opacity: disabled ? 0.45 : 1, borderRadius: 999, borderWidth: 1.5, borderColor: on ? colors.azure : colors.lineStrong, backgroundColor: on ? colors.azure : colors.white, paddingVertical: 10, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' }}>
      <T w="semibold" size={14} color={on ? colors.white : colors.navy}>{label}</T>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
  return <View style={[s.card, style as any]}>{children}</View>;
}

export function Stepper({ qty, onChange }: { qty: number; onChange: (n: number) => void }) {
  return (
    <Row gap={10}>
      <Pressable accessibilityLabel="Less" onPress={() => onChange(qty - 1)} style={[s.round, { backgroundColor: colors.white }]}><T size={20}>−</T></Pressable>
      <T w="bold" size={17} style={{ minWidth: 18, textAlign: 'center' }}>{qty}</T>
      <Pressable accessibilityLabel="More" onPress={() => onChange(qty + 1)} style={[s.round, { backgroundColor: colors.azure, borderColor: colors.azure }]}><T size={20} color="#fff">+</T></Pressable>
    </Row>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.line, marginBottom: 12 },
  round: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 60, height: 60, borderRadius: 12, backgroundColor: colors.white },
  // No drop shadows (design system): floating controls get a 1px border instead.
  float: { borderWidth: 1, borderColor: colors.line },
});

// ---------- Keyboard: what the customer types always stays in view ----------
// The app root sits in a KeyboardAvoidingView, so the screen shrinks above the keyboard. Inside a
// KScroll, a KInput that gets focus is scrolled up until it clears the keyboard.
const ScrollCtx = createContext<{ reveal: (el: any) => void } | null>(null);

export const KScroll = forwardRef<any, ScrollViewProps>(function KScroll(props, outer) {
  const ref = useRef<any>(null);
  const y = useRef(0);
  useImperativeHandle(outer, () => ref.current);
  const reveal = useCallback((el: any) => {
    if (!el) return;
    const run = () => (el as any).measureInWindow?.((_x: number, top: number, _w: number, h: number) => {
      const kb = Keyboard.metrics?.()?.height ?? 0;
      const limit = Dimensions.get('window').height - kb - 24;
      if (kb > 0 && top + h > limit) ref.current?.scrollTo({ y: y.current + (top + h - limit), animated: true });
    });
    // Measure once the keyboard is up (and again a moment later, after the screen has resized).
    const sub = Keyboard.addListener('keyboardDidShow', () => { sub.remove(); setTimeout(run, 60); });
    setTimeout(() => { sub.remove(); run(); }, 450);
  }, []);
  const ctx = useMemo(() => ({ reveal }), [reveal]);
  return (
    <ScrollCtx.Provider value={ctx}>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" scrollEventThrottle={32} {...props} ref={ref}
        onScroll={(e) => { y.current = e.nativeEvent.contentOffset.y; props.onScroll?.(e); }} />
    </ScrollCtx.Provider>
  );
});

/** TextInput that scrolls itself into view above the keyboard (inside a KScroll). */
export function KInput(props: TextInputProps) {
  const ctx = useContext(ScrollCtx);
  const ref = useRef<any>(null);
  return <TextInput placeholderTextColor={colors.muted} {...props} ref={ref} onFocus={(e) => { ctx?.reveal(ref.current); props.onFocus?.(e); }} />;
}
