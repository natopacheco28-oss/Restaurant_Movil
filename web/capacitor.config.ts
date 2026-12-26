import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.restaurantpro.android',
  appName: 'Restaurant Movil',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#0b1020',
  },
  backgroundColor: '#0b1020',
};

export default config;
