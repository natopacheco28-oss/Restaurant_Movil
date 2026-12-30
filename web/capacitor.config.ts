import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.restaurantpro.android',
  appName: 'Restaurant Movil',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#00000000',
  },
  backgroundColor: '#00000000',
};

export default config;
