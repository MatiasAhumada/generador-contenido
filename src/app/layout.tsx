import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";
import "./globals.css";
import { StudioTheme } from "@/components/studio/theme";

export const metadata: Metadata = { title: { default: "Delta Labs Video Studio", template: "%s · Delta Labs Video Studio" },
  description: "Estudio privado de producción de video de Delta Labs.", icons: { icon: "/studio-media/delta.png" } };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="es" suppressHydrationWarning><body><StudioTheme>{children}</StudioTheme></body></html>;
}
