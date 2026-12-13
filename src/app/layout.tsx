import type { Metadata } from "next";
import { Fira_Code, Fira_Sans } from "next/font/google";
import { AppShell } from "@/components/layout/AppShell";
import { ShiftStoreProvider } from "@/lib/storage/store";
import "./globals.css";

const firaSans = Fira_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-fira-sans",
});

const firaCode = Fira_Code({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-fira-code",
});

export const metadata: Metadata = {
  title: "ShiftPilot | 24/7 Shift Coverage & Labor Compliance",
  description:
    "24/7 workforce shift coverage, 11-hour rest compliance engine, overtime cost ranking, 7-day roster, and ICS/CSV exports.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${firaSans.variable} ${firaCode.variable}`}>
      <body className="min-h-screen bg-[#020617] text-slate-100 antialiased">
        <ShiftStoreProvider>
          <AppShell>{children}</AppShell>
        </ShiftStoreProvider>
      </body>
    </html>
  );
}
