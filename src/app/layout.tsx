import type { Metadata, Viewport } from "next";
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { BrandSplash } from "@/components/brand-splash";
import "./globals.css";

const display = Plus_Jakarta_Sans({ variable: "--font-display", subsets: ["latin", "vietnamese"] });
const body = DM_Sans({ variable: "--font-body", subsets: ["latin", "latin-ext"] });
const mono = JetBrains_Mono({ variable: "--font-code", subsets: ["latin"] });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: {
    default: "An Việt Admin",
    template: "%s · An Việt Admin",
  },
  description: "Admin panel for An Việt homestays, trips, and bookings",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/brand/app-icon.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180" }],
  },
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable} h-full`}>
      <body className="min-h-full antialiased font-[family-name:var(--font-body),system-ui,sans-serif]">
        <BrandSplash />
        {children}
      </body>
    </html>
  );
}
