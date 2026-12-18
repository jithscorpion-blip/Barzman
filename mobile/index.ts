import { createElement } from 'react';
import { registerRootComponent } from 'expo';
import { CrashView, installCrashScreen, SafeRoot } from './src/crash';

// Catch startup errors first, then load the app, so a failure shows on screen instead of closing it.
installCrashScreen();
let App: () => any;
try {
  const Main = require('./App').default;
  App = () => createElement(SafeRoot, null, createElement(Main));
} catch (e) {
  App = () => createElement(CrashView, { error: e });
}
registerRootComponent(App);
