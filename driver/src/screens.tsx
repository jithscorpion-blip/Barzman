import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fmtDate, fmtTime, hhmm, omr, type Key } from '../../shared/i18n';
import { api, Btn, Card, Chip, colors, ErrorLine, Field, omanDate, Pill, Row, Stepper, T, toBaisa, useApp, type Day, type Stop } from './core';
import { RouteMap } from './RouteMap';
import { SignaturePad } from './SignaturePad';

/** Reason codes a driver can pick for a failed or partial delivery (fixed list, same codes as the server). */
const REASONS = ['not_home', 'wrong_address', 'refused', 'van_issue', 'out_of_stock', 'payment'] as const;

const navigate = (lat: number, lng: number) =>
  Linking.openURL(Platform.OS === 'ios'
    ? `http://maps.apple.com/?daddr=${lat},${lng}&dirflg=d`
    : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`);

function Screen({ title, children, onBack, refresh }: { title: string; children: ReactNode; onBack?: () => void; refresh?: () => Promise<void> }) {
  const { t, lang, setLang } = useApp();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: colors.ice }}>
      <Row style={{ backgroundColor: colors.navy, paddingTop: insets.top + 8, paddingBottom: 12, paddingHorizontal: 16 }}>
        {onBack && (
          <Pressable accessibilityRole="button" onPress={onBack} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}>
            <T color={colors.white} w="semibold">{lang === 'ar' ? '→' : '←'} {t('drv_back')}</T>
          </Pressable>
        )}
        <T head color={colors.white} size={19} style={{ flex: 1 }} numberOfLines={1}>{title}</T>
        <Pressable accessibilityRole="button" onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' }}>
          <T color={colors.white} w="semibold">{lang === 'ar' ? 'English' : 'عربي'}</T>
        </Pressable>
      </Row>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled"
        refreshControl={refresh ? <RefreshControl refreshing={busy} onRefresh={async () => { setBusy(true); await refresh(); setBusy(false); }} /> : undefined}>
        {children}
      </ScrollView>
    </View>
  );
}

// ---------- Login ----------
export function LoginScreen() {
  const { t, err, signIn } = useApp();
  const [van, setVan] = useState('VAN-01');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setError(null);
    try { signIn((await api('/api/driver/login', { body: { vanNo: van, pin } })).token); }
    catch (e) { setError(err(e)); }
    setBusy(false);
  };
  return (
    <Screen title={t('drv_app')}>
      <Card>
        <Field label={t('drv_van')} value={van} onChangeText={setVan} autoCapitalize="characters" autoCorrect={false} />
        <Field label={t('drv_pin')} value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={8} />
        <ErrorLine text={error} />
        <Btn title={t('drv_signIn')} onPress={submit} disabled={busy || pin.length < 4} />
        <View style={{ backgroundColor: colors.warnTint, borderRadius: 12, padding: 12, marginTop: 14 }}>
          <T size={13} color={colors.warn} w="semibold">{t('drv_demoPin')}</T>
        </View>
      </Card>
    </Screen>
  );
}

// ---------- Day ----------
function StepLine({ n, label, state }: { n: number; label: string; state: 'done' | 'now' | 'later' }) {
  const bg = state === 'done' ? colors.ok : state === 'now' ? colors.azure : colors.white;
  return (
    <Row style={{ paddingVertical: 6 }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: bg, borderWidth: 1.5, borderColor: state === 'later' ? colors.lineStrong : bg, alignItems: 'center', justifyContent: 'center' }}>
        <T w="bold" size={13} color={state === 'later' ? colors.muted : colors.white} style={{ textAlign: 'center' }}>{state === 'done' ? '✓' : n}</T>
      </View>
      <T w={state === 'now' ? 'bold' : 'regular'} color={state === 'later' ? colors.muted : colors.navy}>{label}</T>
    </Row>
  );
}

function StopCard({ x, i, next }: { x: Stop; i: number; next: boolean }) {
  const { t, lang, name, go } = useApp();
  return (
    <Card style={next ? { borderColor: colors.azure, borderWidth: 2 } : undefined}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${t('drv_open')} ${i + 1}`} onPress={() => go({ name: 'stop', id: x.id })}>
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: next ? colors.azure : colors.tint, alignItems: 'center', justifyContent: 'center' }}>
            <T w="bold" color={next ? colors.white : colors.azureDark} style={{ textAlign: 'center' }}>{i + 1}</T>
          </View>
          <View style={{ flex: 1 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T w="bold" style={{ flexShrink: 1 }}>{x.customer_name}</T>
              {next && <Pill label={t('drv_next')} />}
            </Row>
            <T size={14} color={colors.muted}>{name({ name_en: x.area_en, name_ar: x.area_ar })}{x.building ? ` · ${x.building}` : ''} · {x.number}</T>
            <T size={14} color={colors.muted}>{x.summary}</T>
            <Row style={{ marginTop: 6, flexWrap: 'wrap' }}>
              <Pill label={t('drv_eta', { t: hhmm(x.etaMin) })} tone={x.late ? 'err' : 'muted'} />
              {x.dueBaisa > 0 ? <Pill label={`${t('drv_cashDue')}: ${omr(x.dueBaisa, lang)}`} tone="warn" /> : <Pill label={t('drv_prepaid')} tone="ok" />}
            </Row>
          </View>
        </Row>
      </Pressable>
      {next && <Row style={{ marginTop: 12 }}><Btn small title={t('drv_navigate')} onPress={() => navigate(x.lat, x.lng)} /><Btn small kind="ghost" title={t('drv_open')} onPress={() => go({ name: 'stop', id: x.id })} /></Row>}
    </Card>
  );
}

export function DayScreen() {
  const { t, lang, err, token, day, setDay, loadDay, dayError, date, setDate, name, go, signOut, gps } = useApp();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true); setError(null);
    try { setDay(await api<Day>('/api/driver/start', { token, body: { date } })); } catch (e) { setError(err(e)); }
    setBusy(false);
  };
  const dates = [omanDate(), omanDate(1), omanDate(2)];
  const title = day ? `${day.driver.vanNo} · ${day.driver.name}` : t('drv_app');
  if (!day) {
    return (
      <Screen title={title}>
        {dayError ? <><ErrorLine text={t('err_generic')} /><Btn title="↻" onPress={loadDay} /></> : <ActivityIndicator color={colors.azure} style={{ marginTop: 40 }} />}
      </Screen>
    );
  }
  const total = day.stops.length + day.done.length;
  const stepState = (k: 0 | 1 | 2 | 3): 'done' | 'now' | 'later' => {
    const done = [day.loadChecked, day.started, day.started && day.stops.length === 0, day.closed][k];
    const firstOpen = [day.loadChecked, day.started, day.started && day.stops.length === 0, day.closed].indexOf(false);
    return done ? 'done' : firstOpen === k ? 'now' : 'later';
  };
  const delivered = day.done.filter((x) => x.status === 'delivered').length;
  return (
    <Screen title={title} refresh={loadDay}>
      <Card>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <View>
            <T size={13} color={colors.muted}>{t('drv_territory')}</T>
            <T w="bold" size={17}>{day.territory ? name(day.territory) : t('drv_noTerritory')}</T>
          </View>
          {day.started && !day.closed && (
            gps.denied ? <Pill label={t('drv_gpsOff')} tone="err" />
              : <Pill label={gps.on ? `${t('drv_gpsOn')} · ${t('drv_gpsLast', { t: fmtTime(lang, new Date(gps.lastAt!).toISOString()) })}` : t('drv_gpsOn') + '…'} tone={gps.on ? 'ok' : 'muted'} />
          )}
        </Row>
        <T size={13} color={colors.muted} style={{ marginTop: 12, marginBottom: 6 }}>{t('drv_demoDate')}</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {dates.map((d, i) => <Chip key={d} label={i === 0 ? t('drv_today') : i === 1 ? t('drv_tomorrow') : fmtDate(lang, d)} on={date === d} onPress={() => setDate(d)} />)}
        </Row>
      </Card>

      {total === 0 ? <Card><T>{t('drv_noStops')}</T></Card> : (
        <>
          <Card>
            <StepLine n={1} label={day.loadChecked ? t('drv_loadOk') : t('drv_step_load')} state={stepState(0)} />
            <StepLine n={2} label={t('drv_step_start')} state={stepState(1)} />
            <StepLine n={3} label={`${t('drv_step_stops')} (${day.done.length}/${total})`} state={stepState(2)} />
            <StepLine n={4} label={t('drv_step_close')} state={stepState(3)} />
          </Card>
          {!day.frozen && !day.loadChecked && <View style={{ backgroundColor: colors.warnTint, borderRadius: 12, padding: 12, marginBottom: 12 }}><T color={colors.warn} w="semibold">{t('drv_notFrozen')}</T></View>}
          <ErrorLine text={error} />
          {!day.loadChecked && <Btn title={t('drv_step_load')} onPress={() => go({ name: 'load' })} disabled={!day.frozen} style={{ marginBottom: 12 }} />}
          {day.loadChecked && !day.started && <Btn title={t('drv_start')} onPress={start} disabled={busy} style={{ marginBottom: 12 }} />}
          {day.started && !day.closed && day.stops.length === 0 && <Btn title={t('drv_closeDay')} onPress={() => go({ name: 'close' })} style={{ marginBottom: 12 }} />}
          {day.closed && <Card style={{ backgroundColor: colors.okTint, borderColor: colors.okTint }}><T w="bold" color={colors.ok}>{t('drv_closed')}</T><T color={colors.ok}>{t('drv_summary', { d: delivered, f: day.done.length - delivered })}</T></Card>}

          {day.stops.length > 0 && (
            <>
              <Row style={{ justifyContent: 'space-between', marginTop: 4, marginBottom: 8 }}>
                <T head size={18}>{t('drv_route')}</T>
                <T color={colors.muted}>{t('drv_stopsLeft', { n: day.stops.length })}</T>
              </Row>
              {day.started && <T size={13} color={colors.muted} style={{ marginBottom: 8 }}>{t('drv_started')}</T>}
              <View style={{ marginBottom: 12 }}><RouteMap day={day} /></View>
              {day.stops.map((x, i) => <StopCard key={x.id} x={x} i={i} next={day.started && i === 0} />)}
            </>
          )}
          {day.done.length > 0 && (
            <>
              <T head size={18} style={{ marginTop: 8, marginBottom: 8 }}>{t('drv_done')} ({day.done.length})</T>
              {day.done.map((x) => (
                <Card key={x.id}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T w="semibold" style={{ flexShrink: 1 }}>{x.customer_name} · {x.number}</T>
                    <Pill label={x.status === 'failed' ? t('drv_failed') : x.partial ? t('drv_partialTag') : t('drv_delivered')} tone={x.status === 'failed' ? 'err' : x.partial ? 'warn' : 'ok'} />
                  </Row>
                  <T size={14} color={colors.muted}>{name({ name_en: x.area_en, name_ar: x.area_ar })}</T>
                </Card>
              ))}
            </>
          )}
        </>
      )}
      <Btn kind="ghost" small title={t('drv_signOut')} onPress={signOut} style={{ marginTop: 16, alignSelf: 'center' }} />
    </Screen>
  );
}

// ---------- Load check ----------
export function LoadScreen() {
  const { t, err, token, day, setDay, date, name, back } = useApp();
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries((day?.loadSheet ?? []).map((l) => [l.product_id, l.qty])));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!day) return null;
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      setDay(await api<Day>('/api/driver/load', { token, body: { date, counts: day.loadSheet.map((l) => ({ productId: l.product_id, counted: counts[l.product_id] ?? 0 })) } }));
      back();
    } catch (e) { setError(err(e)); setBusy(false); }
  };
  return (
    <Screen title={t('drv_loadTitle')} onBack={back}>
      <T color={colors.muted} style={{ marginBottom: 12 }}>{t('drv_loadHint')}</T>
      {day.loadSheet.map((l) => {
        const c = counts[l.product_id] ?? 0;
        return (
          <Card key={l.product_id}>
            <T w="bold">{name(l)}</T>
            <T size={13} color={colors.muted}>{l.sku} · {t('drv_expected', { n: l.qty })}</T>
            <Row style={{ justifyContent: 'space-between', marginTop: 10 }}>
              {c === l.qty ? <Pill label={t('drv_match')} tone="ok" /> : <Pill label={t('drv_mismatch')} tone="err" />}
              <Stepper qty={c} label={name(l)} onChange={(n) => setCounts({ ...counts, [l.product_id]: n })} />
            </Row>
          </Card>
        );
      })}
      <ErrorLine text={error} />
      <Btn title={t('drv_confirmLoad')} onPress={submit} disabled={busy} />
    </Screen>
  );
}

// ---------- Stop ----------
async function takePhoto(): Promise<string | null> {
  const p = await ImagePicker.requestCameraPermissionsAsync();
  if (!p.granted) throw new Error('camera');
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
  if (r.canceled || !r.assets?.[0]) return null;
  // Shrink to 800 px wide so the proof stays small enough to send over a weak signal.
  const img = await ImageManipulator.manipulate(r.assets[0].uri).resize({ width: 800 }).renderAsync();
  const out = await img.saveAsync({ compress: 0.5, format: SaveFormat.JPEG, base64: true });
  return out.base64 ? `data:image/jpeg;base64,${out.base64}` : null;
}

export function StopScreen({ id }: { id: number }) {
  const { t, lang, err, token, day, setDay, name, back } = useApp();
  const x = day?.stops.find((s) => s.id === id);
  const [outcome, setOutcome] = useState<'delivered' | 'partial' | 'failed'>('delivered');
  const [reason, setReason] = useState<string | null>(null);
  const [lines, setLines] = useState<Record<number, number>>(() => Object.fromEntries((x?.items ?? []).map((i) => [i.id, i.qty])));
  const [empties, setEmpties] = useState(x?.empties_expected ?? 0);
  const [podKind, setPodKind] = useState<'none' | 'photo' | 'signature'>('signature');
  const [photo, setPhoto] = useState<string | null>(null);
  const [sig, setSig] = useState('');
  const [cash, setCash] = useState(x && x.dueBaisa > 0 ? (x.dueBaisa / 1000).toFixed(3) : '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!day || !x) return <Screen title="" onBack={back}><T>{t('err_generic')}</T></Screen>;
  const returnable = x.items.some((i) => i.kind === 'returnable') || x.empties_expected > 0;
  const submit = async () => {
    setError(null);
    if (outcome !== 'delivered' && !reason) return setError(t('err_reason_required'));
    const podData = podKind === 'photo' ? photo : podKind === 'signature' ? sig : null;
    if (outcome !== 'failed' && podKind !== 'none' && !podData) return setError(t('drv_needPod'));
    const cashBaisa = x.dueBaisa > 0 && outcome !== 'failed' ? toBaisa(cash) : null;
    if (x.dueBaisa > 0 && outcome !== 'failed' && cashBaisa === null) return setError(t('err_validation'));
    setBusy(true);
    try {
      setDay(await api<Day>(`/api/driver/stops/${x.id}`, {
        token, body: {
          outcome, reason: reason ?? undefined,
          lines: outcome === 'partial' ? x.items.map((i) => ({ itemId: i.id, deliveredQty: lines[i.id] ?? 0 })) : undefined,
          emptiesCollected: outcome === 'failed' ? undefined : empties,
          podKind: outcome === 'failed' ? 'none' : podKind, podData: outcome === 'failed' ? null : podData,
          cashCollectedBaisa: cashBaisa,
        },
      }));
      back();
    } catch (e) { setError(err(e)); setBusy(false); }
  };
  return (
    <Screen title={`${x.number} · ${x.customer_name}`} onBack={back}>
      <Card>
        <T w="bold" size={17}>{x.customer_name}</T>
        <T color={colors.muted}>{name({ name_en: x.area_en, name_ar: x.area_ar })}{x.building ? ` · ${x.building}` : ''}</T>
        {x.address_notes ? <T size={14} color={colors.muted}>{x.address_notes}</T> : null}
        <Row style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <Btn small title={t('drv_navigate')} onPress={() => navigate(x.lat, x.lng)} />
          <Btn small kind="ghost" title={t('drv_call')} onPress={() => Linking.openURL(`tel:${x.customer_phone}`)} />
        </Row>
      </Card>
      <Card>
        <T w="bold" style={{ marginBottom: 6 }}>{t('drv_items')}</T>
        {x.items.map((i) => <T key={i.id}>{i.qty} x {name(i)}{i.is_free ? ` (${t('freeItem')})` : ''}</T>)}
        <View style={{ marginTop: 10 }}>
          {x.dueBaisa > 0 ? <Pill label={`${t('drv_cashDue')}: ${omr(x.dueBaisa, lang)}`} tone="warn" /> : <Pill label={t('drv_prepaid')} tone="ok" />}
        </View>
      </Card>

      <Card>
        <T w="bold" style={{ marginBottom: 8 }}>{t('drv_outcome')}</T>
        <Row style={{ flexWrap: 'wrap' }}>
          <Chip label={t('drv_delivered')} on={outcome === 'delivered'} tone="ok" onPress={() => { setOutcome('delivered'); setReason(null); }} />
          <Chip label={t('drv_partial')} on={outcome === 'partial'} tone="warn" onPress={() => setOutcome('partial')} />
          <Chip label={t('drv_failed')} on={outcome === 'failed'} tone="err" onPress={() => setOutcome('failed')} />
        </Row>
        {outcome !== 'delivered' && (
          <>
            <T w="semibold" style={{ marginTop: 14, marginBottom: 8 }}>{t('reasonCode')}</T>
            <Row style={{ flexWrap: 'wrap' }}>
              {REASONS.map((r) => <Chip key={r} label={t(`reason_${r}` as Key)} on={reason === r} onPress={() => setReason(r)} />)}
            </Row>
          </>
        )}
      </Card>

      {outcome === 'partial' && (
        <Card>
          <T w="bold" style={{ marginBottom: 8 }}>{t('drv_deliveredQty')}</T>
          {x.items.map((i) => (
            <Row key={i.id} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
              <T style={{ flex: 1 }}>{name(i)} ({i.qty})</T>
              <Stepper qty={lines[i.id] ?? 0} max={i.qty} label={name(i)} onChange={(n) => setLines({ ...lines, [i.id]: n })} />
            </Row>
          ))}
        </Card>
      )}

      {outcome !== 'failed' && (
        <>
          {returnable && (
            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <T w="bold">{t('drv_emptiesCollected')}</T>
                  <T size={13} color={colors.muted}>{t('drv_emptiesExpected', { n: x.empties_expected })}</T>
                </View>
                <Stepper qty={empties} max={200} label={t('drv_emptiesCollected')} onChange={setEmpties} />
              </Row>
            </Card>
          )}
          <Card>
            <T w="bold" style={{ marginBottom: 8 }}>{t('drv_pod')}</T>
            <Row style={{ flexWrap: 'wrap', marginBottom: 12 }}>
              {(['signature', 'photo', 'none'] as const).map((k) => <Chip key={k} label={t(`drv_pod_${k}`)} on={podKind === k} onPress={() => setPodKind(k)} />)}
            </Row>
            {podKind === 'signature' && <SignaturePad value={sig} onChange={setSig} />}
            {podKind === 'photo' && (
              <>
                {photo && <Image source={{ uri: photo }} style={{ width: '100%', height: 200, borderRadius: 12, marginBottom: 8 }} resizeMode="cover" accessibilityLabel={t('drv_pod_photo')} />}
                <Btn small kind="ghost" title={photo ? t('drv_retake') : t('drv_takePhoto')} onPress={async () => {
                  try { const p = await takePhoto(); if (p) setPhoto(p); } catch { setError(t('drv_cameraDenied')); }
                }} />
              </>
            )}
          </Card>
          {x.dueBaisa > 0 && (
            <Card>
              <Field label={t('drv_cashCollected')} value={cash} onChangeText={setCash} keyboardType="decimal-pad" />
            </Card>
          )}
        </>
      )}
      <ErrorLine text={error} />
      <Btn title={t('drv_save')} onPress={submit} disabled={busy} />
    </Screen>
  );
}

// ---------- Day close (blind cash) ----------
export function CloseScreen() {
  const { t, err, token, day, loadDay, date, back } = useApp();
  const [cash, setCash] = useState('');
  const [empties, setEmpties] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!day) return null;
  const delivered = day.done.filter((x) => x.status === 'delivered').length;
  const submit = async () => {
    const b = toBaisa(cash);
    if (b === null || cash.trim() === '') return setError(t('err_validation'));
    setBusy(true); setError(null);
    try {
      await api('/api/driver/close', { token, body: { date, cashDeclaredBaisa: b, emptiesReturned: empties } });
      await loadDay();
      back();
    } catch (e) { setError(err(e)); setBusy(false); }
  };
  return (
    <Screen title={t('drv_closeTitle')} onBack={back}>
      <Card><T w="semibold">{t('drv_summary', { d: delivered, f: day.done.length - delivered })}</T></Card>
      <Card>
        {/* Blind entry: the expected cash total is never shown to the driver. */}
        <T color={colors.muted} style={{ marginBottom: 12 }}>{t('drv_closeHint')}</T>
        <Field label={t('drv_cashCounted')} value={cash} onChangeText={setCash} keyboardType="decimal-pad" placeholder="0.000" />
        <Row style={{ justifyContent: 'space-between' }}>
          <T w="semibold" style={{ flex: 1 }}>{t('drv_emptiesReturned')}</T>
          <Stepper qty={empties} max={5000} label={t('drv_emptiesReturned')} onChange={setEmpties} />
        </Row>
      </Card>
      <ErrorLine text={error} />
      <Btn title={t('drv_closeDay')} onPress={submit} disabled={busy} />
    </Screen>
  );
}
