// Stop strip used where the native map is not available (browser preview, Android build without a Google Maps key).
import { View } from 'react-native';
import { colors, Row, T, useApp, type Day } from './core';

export function RouteMap({ day, height = 260 }: { day: Day; me?: { latitude: number; longitude: number } | null; height?: number }) {
  const { name } = useApp();
  return (
    <View style={{ height, borderRadius: 14, backgroundColor: colors.tint, borderWidth: 1, borderColor: colors.line, padding: 16, justifyContent: 'center' }}>
      <T size={13} color={colors.muted} style={{ marginBottom: 10 }}>Stops in visit order. Use Navigate on each stop for turn-by-turn.</T>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        <T w="semibold">{name(day.warehouse)}</T>
        {day.stops.map((x, i) => <T key={x.id} w="semibold" color={colors.azureDark}>→ {i + 1}. {name({ name_en: x.area_en, name_ar: x.area_ar })}</T>)}
      </Row>
    </View>
  );
}
