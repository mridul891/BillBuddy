import type { Metadata } from "next";
import { DM_Sans, Geist_Mono, Space_Grotesk } from "next/font/google";
import "@billbuddy/ui/globals.css";
import "./landing.css";

// Self-hosted by next/font at build time (no runtime Google request). Same pairing as
// notyetlaunched.xyz (D32): Space Grotesk for headings, buttons and labels, DM Sans for body.
// Geist Mono stays for code and tabular figures. packages/ui globals.css reads the variables.
const heading = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk" });
const body = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "BillBuddy",
  description: "GST-checked bookkeeping from your bill photos",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${heading.variable} ${body.variable} ${mono.variable}`}>
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
