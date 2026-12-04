import type { Metadata } from "next";
import { Geist, Noto_Sans_Oriya } from "next/font/google";
import { Providers } from "@/providers/Providers";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const notoOdia = Noto_Sans_Oriya({ variable: "--font-noto-odia", subsets: ["oriya", "latin"], weight: ["400", "500", "600", "700"], display: "swap" });

export const metadata: Metadata = {
  title: "SYNJAL Authority Portal",
  description: "Intelligent Pump Scheduling and Water Audit Copilot for Odisha's Lift Irrigation Schemes",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${notoOdia.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full font-sans">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-forest focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to main content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
