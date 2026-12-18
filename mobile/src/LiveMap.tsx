// Live tracking map: the van's GPS position from the driver app and the delivery pin.
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { colors, T } from './core';
import { nativeMapOk } from './MapPicker';
import { TileMap } from './TileMap';

type P = { lat: number; lng: number };

export function LiveMap({ van, dest, height = 280 }: { van: P; dest: P; height?: number }) {
  const ref = useRef<MapView>(null);
  useEffect(() => {
    if (!nativeMapOk) return;
    ref.current?.fitToCoordinates([{ latitude: van.lat, longitude: van.lng }, { latitude: dest.lat, longitude: dest.lng }], { edgePadding: { top: 80, bottom: 60, left: 60, right: 60 }, animated: true });
  }, [van.lat, van.lng]);
  if (!nativeMapOk) {
    // Zoom so both the van and the door fit.
    const span = Math.max(Math.abs(van.lat - dest.lat), Math.abs(van.lng - dest.lng), 0.002);
    const zoom = Math.max(10, Math.min(16, Math.floor(Math.log2(360 / span)) - 2));
    return <TileMap center={{ lat: (van.lat + dest.lat) / 2, lng: (van.lng + dest.lng) / 2 }} zoom={zoom} height={height}
      marks={[{ at: dest, color: colors.azure }, { at: van, color: colors.navy }]} />;
  }
  return (
    <MapView ref={ref} style={{ width: '100%', height }}
      initialRegion={{ latitude: (van.lat + dest.lat) / 2, longitude: (van.lng + dest.lng) / 2, latitudeDelta: Math.max(0.02, Math.abs(van.lat - dest.lat) * 2), longitudeDelta: Math.max(0.02, Math.abs(van.lng - dest.lng) * 2) }}>
      <Polyline coordinates={[{ latitude: van.lat, longitude: van.lng }, { latitude: dest.lat, longitude: dest.lng }]} strokeColor={colors.azure} strokeWidth={3} lineDashPattern={[6, 6]} />
      <Marker coordinate={{ latitude: dest.lat, longitude: dest.lng }} pinColor={colors.azure} />
      <Marker coordinate={{ latitude: van.lat, longitude: van.lng }}>
        <View style={{ backgroundColor: colors.navy, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 2, borderColor: colors.azure }}>
          <T w="bold" size={12} color={colors.white}>VAN</T>
        </View>
      </Marker>
    </MapView>
  );
}
