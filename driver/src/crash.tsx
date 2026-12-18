// Startup safety net: if the app hits an error, show it on screen (in EN and AR) instead of closing,
// so a demo phone tells us what went wrong. Colours are the MASTER.md token values, inlined so this
// screen still loads when the app's own modules are what failed.
import { Component, useEffect, useState, type ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { t } from '../../shared/i18n';

let shown: ((e: unknown) => void) | null = null;
let pending: unknown = null;

export function installCrashScreen() {
  const EU = (globalThis as any).ErrorUtils;
  if (!EU?.setGlobalHandler) return;
  const prev = EU.getGlobalHandler?.();
  EU.setGlobalHandler((e: unknown, isFatal?: boolean) => {
    if (__DEV__) return prev?.(e, isFatal);
    if (shown) shown(e); else pending = e;
  });
}

export function CrashView({ error }: { error: unknown }) {
  const e = error as any;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#fff' }} contentContainerStyle={{ padding: 24, paddingTop: 64 }}>
      <Text style={{ fontSize: 20, fontWeight: '700', color: '#0B2239' }}>{t('en', 'crash_title')}</Text>
      <Text style={{ fontSize: 20, fontWeight: '700', color: '#0B2239', textAlign: 'right', marginTop: 4 }}>{t('ar', 'crash_title')}</Text>
      <Text style={{ fontSize: 14, color: '#4A5D72', marginTop: 12 }}>{t('en', 'crash_hint')}</Text>
      <View style={{ marginTop: 16, padding: 12, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12 }}>
        <Text selectable style={{ fontSize: 13, color: '#b3261e' }}>{String(e?.message ?? e)}</Text>
        <Text selectable style={{ fontSize: 11, color: '#4A5D72', marginTop: 8 }}>{String(e?.stack ?? '').slice(0, 2000)}</Text>
      </View>
    </ScrollView>
  );
}

class Boundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  render() { return this.state.error ? <CrashView error={this.state.error} /> : this.props.children; }
}

export function SafeRoot({ children }: { children: ReactNode }) {
  const [error, setError] = useState<unknown>(pending);
  useEffect(() => { shown = setError; return () => { shown = null; }; }, []);
  if (error) return <CrashView error={error} />;
  return <Boundary>{children}</Boundary>;
}
