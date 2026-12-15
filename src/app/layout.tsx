import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
});

import { BRAND_FVF } from "@/lib/config/brand";

export const metadata: Metadata = {
  title: `${BRAND_FVF.nombreCorto} - ${BRAND_FVF.nombreOficial}`,
  description: BRAND_FVF.descripcionSeo,
  keywords: ["voleibol", "voley", "tierra del fuego", "ushuaia", "tolhuin", "rio grande", "fvf", "federacion"],
  manifest: "/manifest.json",
  icons: {
    icon: BRAND_FVF.logoUrl,
    apple: BRAND_FVF.logoUrl,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1A2A44",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${inter.variable} ${playfairDisplay.variable}`}>
      <body className="antialiased min-h-screen flex flex-col">
        {children}
      </body>
    </html>
  );
}
