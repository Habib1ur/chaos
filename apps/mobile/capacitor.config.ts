import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ninja.habib.chaos',
  appName: 'CHAOS',
  webDir: 'www',
  server: {
    url: 'https://chaos.habib.ninja',
    cleartext: false,
    allowNavigation: ['chaos.habib.ninja', '*.habib.ninja', 'accounts.google.com', '*.google.com'],
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#101014',
  },
};

export default config;
