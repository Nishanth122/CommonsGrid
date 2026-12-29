import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.commonsgrid.app',
  appName: 'CommonsGrid',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    // Runs bundled offline-first web assets directly inside the standalone APK
    // without requiring any laptop or localhost server.
    cleartext: false,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_config_sample',
      iconColor: '#f59e0b',
    },
    BluetoothLe: {
      displayStrings: {
        scanning: 'Scanning nearby CommonsGrid mesh peers...',
        cancel: 'Cancel',
        availableDevices: 'Nearby Mesh Peers',
        noDeviceFound: 'No nearby mesh peers found yet',
      },
    },
  },
};

export default config;
