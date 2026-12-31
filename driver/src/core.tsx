import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import { createContext, forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { Dimensions, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewProps, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { DEMO_SERVER_URL } from '../../shared/server';
import { errorText, t as tt, type Key, type Lang } from '../../shared/i18n';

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

/** Oman date (UTC+4) as YYYY-MM-DD, plus n days. */
export function omanDate(plus = 0): string {
  return new Date(Date.now() + 4 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);
}

// ---------- Navigation ----------
export type Route = { name: 'day' } | { name: 'load' } | { name: 'stop'; id: number } | { name: 'close' };

export type Stop = {
  id: number; number: string; status: string; seq: number; etaMin: number; late: boolean; lat: number; lng: number;
  customer_name: string; customer_phone: string; area_en: string; area_ar: string; building: string | null; address_notes: string | null;
  summary: string; dueBaisa: number; payment_method: string; empties_expected: number;
  items: { id: number; qty: number; is_free: boolean; name_en: string; name_ar: string; kind: string }[];
};
export type Done = { id: number; number: string; status: 'delivered' | 'failed'; partial: boolean; customer_name: string; area_en: string; area_ar: string; last_note: string };
export type Day = {
  date: string; frozen: boolean; warehouse: { name_en: string; name_ar: string; lat: number; lng: number };
  driver: { id: number; name: string; vanNo: string; pallets: number };
  territory: { id: string; name_en: string; name_ar: string } | null;
  run: { departMin: number; returnMin: number; driveMin: number; ef: number; capEf: number } | null;
  stops: Stop[]; done: Done[];
  loadSheet: { product_id: string; sku: string; name_en: string; name_ar: string; qty: number }[];
  loadChecked: boolean; started: boolean; closed: boolean; mapboxToken: string | null;
};

// ---------- App state ----------
type Ctx = {
  lang: Lang; rtl: boolean; setLang: (l: Lang) => void; t: (k: Key, v?: Record<string, string | number>) => string;
  err: (e: unknown) => string;
  token: string | null; signIn: (token: string) => void; signOut: () => void;
  date: string; setDate: (d: string) => void;
  day: Day | null; setDay: (d: Day) => void; loadDay: () => Promise<void>; dayError: string | null;
  gps: { on: boolean; lastAt: number | null; denied: boolean };
  name: (o: { name_en: string; name_ar: string }) => string;
  route: Route; go: (r: Route) => void; back: () => void; stack: Route[];
};
const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangS] = useState<Lang>('en');
  const [token, setTokenS] = useState<string | null>(null);
  const [date, setDate] = useState(omanDate());
  const [day, setDay] = useState<Day | null>(null);
  const [dayError, setDayError] = useState<string | null>(null);
  const [stack, setStack] = useState<Route[]>([{ name: 'day' }]);
  const [gps, setGps] = useState<{ on: boolean; lastAt: number | null; denied: boolean }>({ on: false, lastAt: null, denied: false });

  useEffect(() => {
    AsyncStorage.multiGet(['drv.lang', 'drv.token']).then(([[, l], [, tk]]) => {
      if (l === 'ar' || l === 'en') setLangS(l);
      if (tk) setTokenS(tk);
    });
  }, []);

  const signOut = useCallback(() => { setTokenS(null); setDay(null); AsyncStorage.removeItem('drv.token'); setStack([{ name: 'day' }]); }, []);
  const loadDay = useCallback(async () => {
    if (!token) return;
    try { setDay(await api<Day>(`/api/driver/day?date=${date}`, { token })); setDayError(null); }
    catch (e) { if ((e as ApiErr).status === 401) signOut(); else setDayError((e as ApiErr).code ?? 'generic'); }
  }, [token, date, signOut]);
  useEffect(() => { setDay(null); loadDay(); }, [loadDay]);

  // GPS: while the route is running the phone sends its position, which drives the live van on the
  // planning map and the customer's "where is my order" tracking. Foreground only in this demo.
  const onDuty = !!token && !!day?.started && !day?.closed;
  const lastSent = useRef(0);
  useEffect(() => {
    if (!onDuty) { setGps((g) => ({ ...g, on: false })); return; }
    let sub: Location.LocationSubscription | null = null;
    let stopped = false;
    (async () => {
      const p = await Location.requestForegroundPermissionsAsync();
      if (p.status !== 'granted') { setGps({ on: false, lastAt: null, denied: true }); return; }
      if (stopped) return;
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 15_000, distanceInterval: 20 }, (loc) => {
        if (Date.now() - lastSent.current < 12_000) return;
        lastSent.current = Date.now();
        const speed = loc.coords.speed != null && loc.coords.speed >= 0 ? Math.min(80, loc.coords.speed) : null;
        api('/api/driver/ping', { token, quick: true, body: { lat: loc.coords.latitude, lng: loc.coords.longitude, speed, accuracy: loc.coords.accuracy ?? null } })
          .then(() => setGps({ on: true, lastAt: Date.now(), denied: false }))
          .catch(() => setGps((g) => ({ ...g, on: false })));
      });
    })();
    return () => { stopped = true; sub?.remove(); };
  }, [onDuty, token]);

  const value = useMemo<Ctx>(() => ({
    lang, rtl: lang === 'ar', setLang: (l) => { setLangS(l); AsyncStorage.setItem('drv.lang', l); },
    t: (k, v) => tt(lang, k, v), err: (e) => errorText(lang, (e as ApiErr)?.code),
    token, signIn: (v) => { setTokenS(v); AsyncStorage.setItem('drv.token', v); }, signOut,
    date, setDate, day, setDay, loadDay, dayError, gps,
    name: (o) => (lang === 'ar' ? o.name_ar : o.name_en),
    route: stack[stack.length - 1], stack,
    go: (r) => setStack((s) => (r.name === 'day' ? [r] : [...s, r])),
    back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
  }), [lang, token, signOut, date, day, loadDay, dayError, gps, stack]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

// ---------- Design primitives ----------
// Tokens: design-system/consumer/MASTER.md (same palette as the customer app).
export const colors = {
  azure: '#0077C8', azureDark: '#00609F', navy: '#0B2239', ice: '#F4F7FA', tint: '#E8F2FA',
  line: '#E2E8F0', lineStrong: '#CBD5E1', muted: '#4A5D72', white: '#fff', ok: '#1d7a46', okTint: '#E7F5EC',
  err: '#b3261e', errTint: '#FBECEB', warn: '#8A5A00', warnTint: '#FFF4DB',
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

export function Btn({ title, onPress, kind = 'primary', small, disabled, style }: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; small?: boolean; disabled?: boolean; style?: ViewStyle }) {
  const bg = kind === 'primary' ? colors.azure : colors.white;
  const fg = kind === 'primary' ? colors.white : kind === 'danger' ? colors.err : colors.azure;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={({ pressed }) => [{ backgroundColor: bg, borderRadius: 999, paddingVertical: small ? 9 : 14, paddingHorizontal: small ? 16 : 24, alignItems: 'center', justifyContent: 'center', minHeight: small ? 44 : 52, opacity: disabled ? 0.5 : pressed ? 0.85 : 1, borderWidth: kind === 'primary' ? 0 : 1.5, borderColor: kind === 'danger' ? colors.err : colors.lineStrong }, style]}>
      <T w="semibold" color={fg} size={small ? 14 : 17} style={{ textAlign: 'center' }}>{title}</T>
    </Pressable>
  );
}

export function Chip({ label, on, onPress, tone = 'azure' }: { label: string; on: boolean; onPress: () => void; tone?: 'azure' | 'ok' | 'err' | 'warn' }) {
  const c = { azure: colors.azure, ok: colors.ok, err: colors.err, warn: colors.warn }[tone];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={{ borderRadius: 999, borderWidth: 1.5, borderColor: on ? c : colors.lineStrong, backgroundColor: on ? c : colors.white, paddingVertical: 10, paddingHorizontal: 16, minHeight: 48, justifyContent: 'center' }}>
      <T w="semibold" size={15} color={on ? colors.white : colors.navy}>{label}</T>
    </Pressable>
  );
}

export function Pill({ label, tone = 'azure' }: { label: string; tone?: 'azure' | 'ok' | 'err' | 'warn' | 'muted' }) {
  const m = { azure: [colors.tint, colors.azureDark], ok: [colors.okTint, colors.ok], err: [colors.errTint, colors.err], warn: [colors.warnTint, colors.warn], muted: [colors.ice, colors.muted] }[tone];
  return <View style={{ backgroundColor: m[0], borderRadius: 999, paddingVertical: 3, paddingHorizontal: 10, alignSelf: 'flex-start', maxWidth: '100%' }}><T size={12} w="semibold" color={m[1]}>{label}</T></View>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
  return <View style={[s.card, style as any]}>{children}</View>;
}

export function Stepper({ qty, onChange, max = 999, label }: { qty: number; onChange: (n: number) => void; max?: number; label?: string }) {
  return (
    <Row gap={10}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label ?? ''} −`} onPress={() => onChange(Math.max(0, qty - 1))} style={[s.round, { backgroundColor: colors.white }]}><T size={22}>−</T></Pressable>
      <T w="bold" size={19} style={{ minWidth: 30, textAlign: 'center' }}>{qty}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label ?? ''} +`} onPress={() => onChange(Math.min(max, qty + 1))} style={[s.round, { backgroundColor: colors.azure, borderColor: colors.azure }]}><T size={22} color="#fff">+</T></Pressable>
    </Row>
  );
}

export function Field({ label, ...rest }: TextInputProps & { label: string }) {
  const { rtl } = useApp();
  return (
    <View style={{ marginBottom: 14 }}>
      <T w="semibold" size={14} style={{ marginBottom: 6 }}>{label}</T>
      <KInput accessibilityLabel={label} {...rest}
        style={{ borderWidth: 1.5, borderColor: colors.lineStrong, borderRadius: 12, paddingHorizontal: 14, minHeight: 52, fontSize: 18, color: colors.navy, backgroundColor: colors.white, textAlign: rtl ? 'right' : 'left', fontVariant: ['tabular-nums'] }} />
    </View>
  );
}

export function ErrorLine({ text }: { text: string | null }) {
  if (!text) return null;
  return <View style={{ backgroundColor: colors.errTint, borderRadius: 12, padding: 12, marginBottom: 12 }}><T color={colors.err} w="semibold">{text}</T></View>;
}

/** Parse "12.500" typed by the driver into baisa. */
export function toBaisa(v: string): number | null {
  const n = Number(v.replace(',', '.').trim());
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1000) : null;
}

export const s = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.line, marginBottom: 12 },
  round: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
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
