import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "STOX — Retail Intelligence",
  description: "AI-powered retail operations and commercial intelligence.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
