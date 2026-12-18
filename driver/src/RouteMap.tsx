// Native map (Apple Maps on iOS, Google Maps on Android): warehouse, numbered stops and the road line.
// A standalone Android build needs a Google Maps key in app.json (android.config.googleMaps.apiKey).
import { useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import Constants from 'expo-constants';
import { colors, T, type Day } from './core';
import { RouteMap as RouteList } from './RouteMap.web';

// An Android build without a Google Maps key cannot start the native map (Expo Go has its own key).
const nativeMapOk = Platform.OS !== 'android' || Constants.executionEnvironment === 'storeClient'
  || !!(Constants.expoConfig?.android?.config?.googleMaps?.apiKey);

type P = { latitude: number; longitude: number };

/** Road geometry from Mapbox Directions (max 25 points); straight lines if no token or no network. */
async function roadLine(pts: P[], token: string | null): Promise<P[]> {
  if (!token || pts.length < 2) return pts;
  try {
    const coords = pts.slice(0, 25).map((p) => `${p.longitude},${p.latitude}`).join(';');
    const r = await fetch(`https://api.mapbox.com/directions/v5/mapbox/driving/${coords}?geometries=geojson&overview=full&access_token=${token}`);
    const j = await r.json();
    const line = j.routes?.[0]?.geometry?.coordinates as [number, number][] | undefined;
    return line?.length ? line.map(([lng, lat]) => ({ latitude: lat, longitude: lng })) : pts;
  } catch { return pts; }
}

// Loaded only where the native map exists (it is left out of Android builds without a key).
const Maps: typeof import('react-native-maps') | null = nativeMapOk ? require('react-native-maps') : null;

export function RouteMap(props: { day: Day; me?: P | null; height?: number }) {
  return Maps ? <NativeRouteMap {...props} /> : <RouteList {...props} />;
}

function NativeRouteMap({ day, me, height = 260 }: { day: Day; me?: P | null; height?: number }) {
  const wh = { latitude: day.warehouse.lat, longitude: day.warehouse.lng };
  const stops = day.stops.map((x) => ({ latitude: x.lat, longitude: x.lng }));
  const pts = useMemo(() => [me ?? wh, ...stops, wh], [JSON.stringify(stops), me?.latitude, me?.longitude]);
  const [line, setLine] = useState<P[]>(pts);
  useEffect(() => { let on = true; roadLine(pts, day.mapboxToken).then((l) => on && setLine(l)); return () => { on = false; }; }, [pts, day.mapboxToken]);
  const { default: MapView, Marker, Polyline } = Maps!;
  const all = [wh, ...stops, ...(me ? [me] : [])];
  const lat = all.map((p) => p.latitude), lng = all.map((p) => p.longitude);
  const region = {
    latitude: (Math.min(...lat) + Math.max(...lat)) / 2, longitude: (Math.min(...lng) + Math.max(...lng)) / 2,
    latitudeDelta: Math.max(0.02, (Math.max(...lat) - Math.min(...lat)) * 1.4), longitudeDelta: Math.max(0.02, (Math.max(...lng) - Math.min(...lng)) * 1.4),
  };
  return (
    <MapView style={{ width: '100%', height, borderRadius: 14 }} initialRegion={region} showsUserLocation>
      <Polyline coordinates={line} strokeColor={colors.azure} strokeWidth={4} />
      <Marker coordinate={wh} pinColor={colors.navy} title={day.warehouse.name_en} />
      {day.stops.map((x, i) => (
        <Marker key={x.id} coordinate={{ latitude: x.lat, longitude: x.lng }} title={`${i + 1}. ${x.customer_name}`}>
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: i === 0 ? colors.azure : colors.white, borderWidth: 2, borderColor: colors.azure, alignItems: 'center', justifyContent: 'center' }}>
            <T w="bold" size={13} color={i === 0 ? colors.white : colors.azure} style={{ textAlign: 'center' }}>{i + 1}</T>
          </View>
        </Marker>
      ))}
    </MapView>
  );
}
