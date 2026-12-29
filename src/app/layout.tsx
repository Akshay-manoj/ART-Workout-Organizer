import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ART Workout Organiser",
  description:
    "Minimal mobile-first bodybuilding workout program organiser with 4-week cycles, drop sets, supersets, giant sets, rest-pause, straight sets, and offline IndexedDB tracking.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ART Gym",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0e0d",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans antialiased bg-[#050707] text-[#f2f6f5]">
        {children}
      </body>
    </html>
  );
}
