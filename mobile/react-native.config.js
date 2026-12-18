// Android builds have no Google Maps API key yet, so the native Google map is left out of the Android
// app (the app shows its tile map instead). Remove this once android.config.googleMaps.apiKey is set.
// Expo Go is not affected: it ships its own maps.
module.exports = {
  dependencies: {
    'react-native-maps': { platforms: { android: null } },
  },
};
