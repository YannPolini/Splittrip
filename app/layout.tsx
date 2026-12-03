import type { Metadata } from "next";
import { cookies } from "next/headers";
import { parseTheme, themeKey } from "@/client/theme-preference";
import { Geist } from "next/font/google";
import { themeStyles } from "@/client/palette";
import { IconHints } from "@/client/icon-hints";
import { WebNavigation } from "@/client/web-navigation";
import "./globals.css";
import "./styles/receipt-entry.css";
import "./styles/postcard.css";
import "./styles/settings.css";
import "./styles/login.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const viewport = { width: "device-width", initialScale: 1 };

export const metadata: Metadata = {
  title: "Splittrip — Put it on the trip.",
  description: "Split receipts item by item and see who owes whom at the end of the trip.",
  applicationName: "Splittrip",
  manifest: "/site.webmanifest",
  themeColor: "#fff0a1",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Splittrip",
  },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme={parseTheme((await cookies()).get(themeKey)?.value)}>
      <head><meta name="color-scheme" content="light dark" /><style href="splittrip-theme" precedence="default">{themeStyles}</style></head>
      <body className={geistSans.variable}><WebNavigation /><IconHints />{children}</body>
    </html>
  );
}
