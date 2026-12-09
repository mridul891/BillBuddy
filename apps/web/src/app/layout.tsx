import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "@billbuddy/ui/globals.css";

// Self-hosted by next/font at build time (no runtime Google request). The theme's
// --font-sans / --font-mono in packages/ui globals.css read these variables.
const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "BillBuddy",
  description: "GST-checked bookkeeping from your bill photos",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
