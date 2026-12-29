import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { PwaRegister } from "@/components/pwa/PwaRegister";
import { LaunchSplash } from "@/components/shared/LaunchSplash";

export const metadata: Metadata = {
  title: "Velurex HMS — Smart Hospitality. Seamless Operations.",
  description:
    "Production-grade hotel management system for Indian hospitality: PMS, bookings, F&B POS, night audit, GST billing, housekeeping and WhatsApp automation.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#0F2622",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        {/* iOS/Android home-screen icon — the same artwork the launch animation shows */}
        <link rel="apple-touch-icon" href="/icons/icon-512.png" />
        <link rel="icon" type="image/png" sizes="512x512" href="/icons/icon-512.png" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;0,9..144,600;0,9..144,700;1,9..144,500&family=Great+Vibes&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased">
        {/* Launch animation — plays on every app open, above every screen */}
        <LaunchSplash />
        {children}
        <Toaster />
        <PwaRegister />
      </body>
    </html>
  );
}
