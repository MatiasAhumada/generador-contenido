import { STUDIO_NAME } from "@/constants/brand.constant";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";
import { StudioTheme } from "@/components/studio/theme";
import { StudioMotion } from "@/components/ui/studio-motion";

const inter = localFont({ src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2", variable: "--font-body", weight: "100 900", display: "swap" });
const jakarta = localFont({ src: "../../node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2", variable: "--font-display", weight: "200 800", display: "swap" });

export const metadata: Metadata = { title: { default: STUDIO_NAME, template: `%s · ${STUDIO_NAME}` },
  description: "Estudio privado de producción de video.", icons: { icon: "/studio-media/delta-labs-logo.png" } };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="es" className={`${inter.variable} ${jakarta.variable}`} suppressHydrationWarning><body><StudioTheme><StudioMotion>{children}</StudioMotion></StudioTheme></body></html>;
}
