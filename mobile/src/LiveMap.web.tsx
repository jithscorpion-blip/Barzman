// Browser preview of the app: no native map, so show where the van is in words.
import { View } from 'react-native';
import { colors, T } from './core';

export function LiveMap({ van, height = 280 }: { van: { lat: number; lng: number }; dest: { lat: number; lng: number }; height?: number }) {
  return (
    <View style={{ height, backgroundColor: colors.mapGround, alignItems: 'center', justifyContent: 'center' }}>
      <T w="semibold">VAN · {van.lat.toFixed(4)}, {van.lng.toFixed(4)}</T>
    </View>
  );
}
