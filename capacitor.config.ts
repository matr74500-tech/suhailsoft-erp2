import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.ERP_ANDROID_URL;
if (serverUrl && (!serverUrl.startsWith("https://") || new URL(serverUrl).origin !== serverUrl)) {
  throw new Error("ERP_ANDROID_URL must be an HTTPS origin without a trailing slash");
}

const config: CapacitorConfig = {
  appId: "com.smartinventory.erp",
  appName: "Smart Inventory ERP",
  webDir: "mobile-web",

  server: {
    androidScheme: "https",
    url: serverUrl,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
    },
    BarcodeScanner: {
      preferBackgroundCamera: false,
      torchEnabled: false,
    },
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    backgroundColor: "#0f172a",
  },
};

export default config;
