import type { Metadata } from "next";
import { DM_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "JoineryLab — AI Parametric 3D Furniture Builder & Cut-List Studio",
  description:
    "Generate buildable, structurally-verified parametric 3D furniture blueprints from text prompts or reference photos, complete with 2D guillotine sheet cut-lists, BOM, and assembly guides.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#F7F5F0] text-[#1C1917] font-sans selection:bg-[#B45309]/15 selection:text-[#1C1917]">
        {children}
      </body>
    </html>
  );
}
