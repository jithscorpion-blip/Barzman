import { useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Btn, colors, Row, T, useApp } from './core';

/** Finger signature captured as an SVG path (stored as proof of delivery). */
export function SignaturePad({ value, onChange }: { value: string; onChange: (path: string) => void }) {
  const { t } = useApp();
  const [path, setPath] = useState(value);
  const cur = useRef(value);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    // Keep the gesture while signing so the page does not scroll under the finger.
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: (e) => {
      const { locationX: x, locationY: y } = e.nativeEvent;
      cur.current += `M${x.toFixed(0)} ${y.toFixed(0)} `;
      setPath(cur.current);
    },
    onPanResponderMove: (e) => {
      const { locationX: x, locationY: y } = e.nativeEvent;
      cur.current += `L${x.toFixed(0)} ${y.toFixed(0)} `;
      setPath(cur.current);
    },
    onPanResponderRelease: () => onChange(cur.current.trim()),
  })).current;
  return (
    <View>
      <T size={13} color={colors.muted} style={{ marginBottom: 6 }}>{t('drv_signHere')}</T>
      <View {...pan.panHandlers} accessibilityLabel={t('drv_signHere')}
        style={{ height: 180, borderRadius: 12, borderWidth: 1.5, borderColor: colors.lineStrong, backgroundColor: colors.white, overflow: 'hidden' }}>
        <Svg width="100%" height="100%"><Path d={path || 'M0 0'} stroke={colors.navy} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
      </View>
      <Row style={{ marginTop: 8 }}><Btn small kind="ghost" title={t('drv_clear')} onPress={() => { cur.current = ''; setPath(''); onChange(''); }} /></Row>
    </View>
  );
}
