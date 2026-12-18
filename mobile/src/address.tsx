import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { api, ApiErr, Btn, Card, Chip, colors, Row, T, useApp } from './core';
import { MapPicker, type Pin } from './MapPicker';
import { dayName, errorText } from '../../shared/i18n';

const MUSCAT: Pin = { lat: 23.588, lng: 58.428 };
const input = { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, fontSize: 16, backgroundColor: '#fff', color: colors.navy } as const;

/** Saved addresses. With onSelect it is a picker (checkout, subscription). */
export function AddressList({ selectedId, onSelect }: { selectedId?: number | null; onSelect?: (id: number) => void }) {
  const { t, lang, token, me, refreshMe, name, go } = useApp();
  const [err, setErr] = useState('');
  if (!me) return null;
  const current = selectedId ?? me.addresses[0]?.id;
  return (
    <View style={{ gap: 8 }}>
      {me.addresses.map((a: any) => {
        const on = !!onSelect && current === a.id;
        return (
          <Pressable key={a.id} accessibilityRole={onSelect ? 'radio' : undefined} accessibilityState={{ selected: on }} onPress={() => onSelect?.(a.id)}
            style={{ borderWidth: 1.5, borderColor: on ? colors.azure : colors.line, backgroundColor: on ? colors.tint : '#fff', borderRadius: 14, padding: 12 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={6}>
                {onSelect && <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.azure, alignItems: 'center', justifyContent: 'center' }}>{on && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.azure }} />}</View>}
                <T w="bold">{a.label}</T>
                {a.is_default && <T size={11} w="semibold" color={colors.azureDark} style={{ backgroundColor: colors.tint, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' }}>{t('isDefault')}</T>}
              </Row>
              <Pressable onPress={() => go({ name: 'address', id: a.id })} hitSlop={10}><T w="semibold" color={colors.azure} size={14}>{t('edit')}</T></Pressable>
            </Row>
            <T size={13} color={colors.muted}>{name({ name_en: a.area_en, name_ar: a.area_ar })} · {a.route_code}{a.building ? ` · ${a.building}` : ''}</T>
            <T size={12} color={colors.muted}>{a.lat != null ? `📍 ${a.geo_text || `${a.lat.toFixed(5)}, ${a.lng.toFixed(5)}`}` : t('noPin')}</T>
            {!onSelect && (
              <Row gap={16} style={{ marginTop: 6 }}>
                {!a.is_default && <Pressable onPress={async () => { await api(`/api/me/addresses/${a.id}`, { token, method: 'PATCH', body: { makeDefault: true } }); refreshMe(); }}><T size={13} w="semibold" color={colors.azure}>{t('makeDefault')}</T></Pressable>}
                <Pressable onPress={async () => { setErr(''); try { await api(`/api/me/addresses/${a.id}`, { token, method: 'DELETE' }); refreshMe(); } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); } }}><T size={13} w="semibold" color={colors.err}>{t('remove')}</T></Pressable>
              </Row>
            )}
          </Pressable>
        );
      })}
      {!!err && <T color={colors.err}>{err}</T>}
      <Btn kind="ghost" small title={`+ ${t('newAddress')}`} onPress={() => go({ name: 'address' })} />
    </View>
  );
}

/** Full-screen editor: GPS fix, draggable pin, label, details. */
export function AddressScreen({ id }: { id?: number }) {
  const { t, lang, token, me, refreshMe, back, name, rtl } = useApp();
  const existing = me?.addresses.find((a: any) => a.id === id);
  const presets = [t('labelHome'), t('labelOffice')];
  const [pin, setPin] = useState<Pin | null>(existing?.lat != null ? { lat: existing.lat, lng: existing.lng } : null);
  const [label, setLabel] = useState<string>(existing?.label ?? t('labelHome'));
  const [custom, setCustom] = useState(!!existing && !presets.includes(existing.label));
  const [building, setBuilding] = useState(existing?.building ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [geoText, setGeoText] = useState(existing?.geo_text ?? '');
  const [makeDefault, setMakeDefault] = useState(!existing);
  const [area, setArea] = useState<any>(null);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const locate = async () => {
    setMsg(''); setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { setMsg(t('locationDenied')); if (!pin) setPin(MUSCAT); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setPin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    } catch {
      setMsg(t('locationDenied')); if (!pin) setPin(MUSCAT);
    } finally { setLocating(false); }
  };
  useEffect(() => { if (!existing) locate(); }, []);

  useEffect(() => {
    if (!pin) return;
    let live = true;
    const h = setTimeout(async () => {
      api(`/api/areas/nearest?lat=${pin.lat}&lng=${pin.lng}`).then((n) => live && setArea(n)).catch(() => {});
      try {
        const [g] = await Location.reverseGeocodeAsync({ latitude: pin.lat, longitude: pin.lng });
        const text = g ? [g.street ?? g.name, g.district ?? g.subregion, g.city].filter(Boolean).join(', ') : '';
        if (live && text) setGeoText(text);
      } catch { /* geocoder not available (e.g. browser preview) */ }
    }, 400);
    return () => { live = false; clearTimeout(h); };
  }, [pin?.lat, pin?.lng]);

  const save = async () => {
    if (!pin) return;
    setBusy(true); setErr('');
    const body = { label: label.trim() || t('labelOther'), building, notes, lat: pin.lat, lng: pin.lng, geoText, makeDefault };
    try {
      if (existing) await api(`/api/me/addresses/${existing.id}`, { token, method: 'PATCH', body });
      else await api('/api/me/addresses', { token, body });
      await refreshMe();
      back();
    } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); } finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.ice }}>
      <Row style={{ paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: colors.line }} gap={14}>
        <Pressable accessibilityLabel="Back" onPress={back} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><T size={24}>{rtl ? '›' : '‹'}</T></Pressable>
        <T head w="bold" size={22}>{existing ? t('editAddress') : t('newAddress')}</T>
      </Row>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, marginBottom: 10 }}>
          {pin ? <MapPicker value={pin} onChange={setPin} /> : <View style={{ height: 300, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mapGround }}><ActivityIndicator color={colors.azure} /><T color={colors.muted} style={{ marginTop: 8 }}>{t('locating')}</T></View>}
        </View>
        <Btn small title={`◎ ${locating ? t('locating') : t('useMyLocation')}`} onPress={locate} disabled={locating} />
        <T size={12} color={colors.muted} style={{ marginTop: 6 }}>{t('pinHint')}</T>
        {!!msg && <T size={13} color={colors.err} style={{ marginTop: 6 }}>{msg}</T>}
        {area && (area.covered
          ? <T size={13} w="semibold" color={colors.ok} style={{ marginTop: 8, backgroundColor: colors.okTint, padding: 10, borderRadius: 10, overflow: 'hidden' }}>✓ {t('areaMatched', { a: name(area.area), r: area.area.route_code, d: area.area.delivery_days.map((d: number) => dayName(lang, d)).join(' · ') })}</T>
          : <T size={13} w="semibold" color={colors.err} style={{ marginTop: 8 }}>{t('outsideArea')}</T>)}
        {!!geoText && <T size={13} color={colors.muted} style={{ marginTop: 6 }}>📍 {geoText}</T>}

        <Card style={{ marginTop: 12 }}>
          <T w="semibold" size={14} style={{ marginBottom: 6 }}>{t('addressName')}</T>
          <Row style={{ flexWrap: 'wrap' }}>
            {presets.map((p) => <Chip key={p} label={p} on={!custom && label === p} onPress={() => { setCustom(false); setLabel(p); }} />)}
            <Chip label={t('labelOther')} on={custom} onPress={() => { setCustom(true); setLabel(''); }} />
          </Row>
          {custom && <TextInput style={[input, { marginTop: 8 }]} value={label} onChangeText={setLabel} maxLength={30} placeholder="e.g. Majlis, Shop 2" accessibilityLabel={t('addressName')} />}
          <T w="semibold" size={14} style={{ marginTop: 12 }}>{t('flat')}</T>
          <TextInput style={[input, { marginTop: 6 }]} value={building} onChangeText={setBuilding} placeholder="Villa 12, Way 3021 / Flat 4" />
          <T w="semibold" size={14} style={{ marginTop: 12 }}>{t('notes')}</T>
          <TextInput style={[input, { marginTop: 6 }]} value={notes} onChangeText={setNotes} placeholder="Blue gate, next to the mosque" />
          {!existing?.is_default && (
            <Row style={{ justifyContent: 'space-between', marginTop: 12 }}>
              <T>{t('makeDefault')}</T>
              <Switch value={makeDefault} onValueChange={setMakeDefault} trackColor={{ true: colors.azure, false: colors.line }} />
            </Row>
          )}
        </Card>
        {!!err && <T color={colors.err} w="semibold" style={{ marginBottom: 8 }}>{err}</T>}
        <Btn title={t('saveAddress')} onPress={save} disabled={busy || !pin || (area && !area.covered)} />
      </ScrollView>
    </View>
  );
}
