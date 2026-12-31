import { useEffect } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { Inter_400Regular, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { IBMPlexSansArabic_400Regular, IBMPlexSansArabic_600SemiBold, IBMPlexSansArabic_700Bold } from '@expo-google-fonts/ibm-plex-sans-arabic';
import { AppProvider, colors, useApp, WakeBanner } from './src/core';
import { CloseScreen, DayScreen, LoadScreen, LoginScreen, StopScreen } from './src/screens';

function Router() {
  const { token, route, back, stack } = useApp();
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (stack.length > 1) { back(); return true; } return false; });
    return () => sub.remove();
  }, [stack.length]);
  let screen;
  if (!token) screen = <LoginScreen />;
  else switch (route.name) {
    case 'day': screen = <DayScreen />; break;
    case 'load': screen = <LoadScreen />; break;
    case 'stop': screen = <StopScreen key={route.id} id={route.id} />; break;
    case 'close': screen = <CloseScreen />; break;
  }
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.ice }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar style="light" />
      <View style={{ flex: 1 }}>{screen}</View>
      <WakeBanner />
    </KeyboardAvoidingView>
  );
}

export default function App() {
  const [loaded] = useFonts({
    SpaceGrotesk_700Bold, Inter_400Regular, Inter_600SemiBold, Inter_700Bold,
    IBMPlexSansArabic_400Regular, IBMPlexSansArabic_600SemiBold, IBMPlexSansArabic_700Bold,
  });
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.navy, justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View>;
  return <SafeAreaProvider><AppProvider><Router /></AppProvider></SafeAreaProvider>;
}
