import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAPACITOR_SERVER_URL || "https://open-backstage.org";

const config: CapacitorConfig = {
  appId: "org.openbackstage.app",
  appName: "Thespis",
  webDir: "capacitor-web",
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith("http://"),
    allowNavigation: [
      "open-backstage.org",
      "*.open-backstage.org",
      "checkout.stripe.com",
    ],
  },
  ios: {
    contentInset: "never",
    allowsLinkPreview: false,
    backgroundColor: "#081124",
  },
  plugins: {
    StatusBar: {
      style: "DARK",
      backgroundColor: "#081124",
      overlaysWebView: false,
    },
  },
};

export default config;
