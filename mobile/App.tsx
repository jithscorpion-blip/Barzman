import { useEffect } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { Inter_400Regular, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { IBMPlexSansArabic_400Regular, IBMPlexSansArabic_600SemiBold, IBMPlexSansArabic_700Bold } from '@expo-google-fonts/ibm-plex-sans-arabic';
import { AppProvider, colors, Row, T, TABS, useApp, WakeBanner } from './src/core';
import { AddressScreen } from './src/address';
import { AccountScreen, CheckoutScreen, HelpScreen, HomeScreen, LoginScreen, OrderScreen, OrdersScreen, ShopScreen, SubscribeScreen } from './src/screens';

function TabBar() {
  const { route, go, t, cart } = useApp();
  const insets = useSafeAreaInsets();
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const label = { home: t('nav_home'), shop: t('nav_shop'), orders: t('nav_orders'), account: t('nav_account') };
  return (
    <Row gap={0} style={{ backgroundColor: '#fff', borderTopWidth: 1, borderColor: colors.line, paddingBottom: insets.bottom, height: 62 + insets.bottom }}>
      {TABS.map((tab) => {
        const on = route.name === tab;
        return (
          <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => go({ name: tab })} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: 62 }}>
            <View style={{ width: 24, height: 4, borderRadius: 2, backgroundColor: on ? colors.azure : 'transparent', marginBottom: 6 }} />
            <T w={on ? 'bold' : 'regular'} size={13} color={on ? colors.navy : colors.muted} style={{ textAlign: 'center' }}>
              {label[tab]}{tab === 'shop' && count ? ` (${count})` : ''}
            </T>
          </Pressable>
        );
      })}
    </Row>
  );
}

/** Floating help button: on every main screen, above the tab bar, so help is always one tap away. */
function HelpFab() {
  const { go, t, route, cart } = useApp();
  // Sit above the shop's cart bar when it is showing.
  const above = route.name === 'shop' && Object.keys(cart).length ? 88 : 0;
  if (route.name === 'help' || route.name === 'login' || route.name === 'checkout' || route.name === 'subscribe' || route.name === 'address') return null;
  const orderId = route.name === 'order' ? route.id : undefined;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('helpTitle')} onPress={() => go({ name: 'help', orderId })}
      style={({ pressed }) => ({ position: 'absolute', end: 16, bottom: above + 16, minHeight: 52, paddingHorizontal: 18, borderRadius: 26, backgroundColor: colors.azure, borderWidth: 2, borderColor: colors.white, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
      <Row gap={8}><T size={18} color={colors.white}>?</T><T w="semibold" color={colors.white}>{t('help')}</T></Row>
    </Pressable>
  );
}

function Router() {
  const { route, back, stack } = useApp();
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (stack.length > 1) { back(); return true; } return false; });
    return () => sub.remove();
  }, [stack.length]);
  const isTab = TABS.includes(route.name as any);
  let screen;
  switch (route.name) {
    case 'home': screen = <HomeScreen />; break;
    case 'shop': screen = <ShopScreen />; break;
    case 'orders': screen = <OrdersScreen />; break;
    case 'account': screen = <AccountScreen />; break;
    case 'checkout': screen = <CheckoutScreen />; break;
    case 'subscribe': screen = <SubscribeScreen />; break;
    case 'login': screen = <LoginScreen />; break;
    case 'address': screen = <AddressScreen key={route.id ?? 'new'} id={route.id} />; break;
    case 'help': screen = <HelpScreen key={route.orderId ?? 'help'} orderId={route.orderId} />; break;
    case 'order': screen = <OrderScreen key={route.id} id={route.id} fresh={route.fresh} />; break;
  }
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.ice, paddingTop: isTab || route.name === 'order' ? 0 : insets.top }}>
      <StatusBar style={isTab && route.name !== 'shop' && route.name !== 'orders' && route.name !== 'account' ? 'light' : 'dark'} />
      {/* The screen shrinks above the keyboard, so the field being typed in stays visible. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={{ flex: 1 }}>{screen}</View>
        <WakeBanner />
        <HelpFab />
      </KeyboardAvoidingView>
      {isTab && <TabBar />}
    </View>
  );
}

export default function App() {
  const [loaded] = useFonts({
    SpaceGrotesk_700Bold, Inter_400Regular, Inter_600SemiBold, Inter_700Bold,
    IBMPlexSansArabic_400Regular, IBMPlexSansArabic_600SemiBold, IBMPlexSansArabic_700Bold,
  });
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.azure, justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View>;
  return (
    <SafeAreaProvider>
      <AppProvider><Router /></AppProvider>
    </SafeAreaProvider>
  );
}
