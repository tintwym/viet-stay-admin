import type { Metadata, Viewport } from "next";
import { Fraunces, Manrope } from "next/font/google";
import { BrandSplash } from "@/components/brand-splash";
import { DesktopOnlyGate } from "@/components/desktop-only-gate";
import "./globals.css";

const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  axes: ["SOFT", "WONK", "opsz"],
});

const body = Manrope({
  variable: "--font-body",
  subsets: ["latin", "latin-ext"],
});

export const viewport: Viewport = {
  width: 1280,
  initialScale: 1,
};

export const metadata: Metadata = {
  title: {
    default: "An Việt Admin",
    template: "%s · An Việt Admin",
  },
  description: "Host console for An Việt inquiries and trip plans",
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
    <html lang="en" className={`${display.variable} ${body.variable} h-full`}>
      <body className="min-h-full font-[family-name:var(--font-body),system-ui,sans-serif]">
        <BrandSplash />
        <DesktopOnlyGate>{children}</DesktopOnlyGate>
      </body>
    </html>
  );
}
