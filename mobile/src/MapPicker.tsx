// Native map (Apple Maps on iOS, Google Maps on Android). Both work inside Expo Go without an API key.
// A standalone Android build needs a Google Maps key in app.json (android.config.googleMaps.apiKey).
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import MapView, { Marker } from 'react-native-maps';
import { colors } from './core';
import { TileMap } from './TileMap';

/** Android needs a Google Maps key for the native map; without one the native map would crash the app. */
// Expo Go ships its own key, so the native map works there.
export const nativeMapOk = Platform.OS !== 'android' || Constants.executionEnvironment === 'storeClient'
  || !!(Constants.expoConfig?.android?.config?.googleMaps?.apiKey);

export type Pin = { lat: number; lng: number };

export function MapPicker({ value, onChange, height = 300 }: { value: Pin; onChange: (p: Pin) => void; height?: number }) {
  const ref = useRef<MapView>(null);
  useEffect(() => {
    if (!nativeMapOk) return;
    ref.current?.animateToRegion({ latitude: value.lat, longitude: value.lng, latitudeDelta: 0.004, longitudeDelta: 0.004 }, 400);
  }, [value.lat, value.lng]);
  if (!nativeMapOk) return <TileMap center={value} onPress={onChange} height={height} marks={[{ at: value, color: colors.azure }]} />;
  return (
    <MapView
      ref={ref}
      style={{ width: '100%', height, borderRadius: 14 }}
      initialRegion={{ latitude: value.lat, longitude: value.lng, latitudeDelta: 0.004, longitudeDelta: 0.004 }}
      showsUserLocation
      onPress={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })}
    >
      <Marker
        draggable
        pinColor="#0077C8"
        coordinate={{ latitude: value.lat, longitude: value.lng }}
        onDragEnd={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })}
      />
    </MapView>
  );
}
