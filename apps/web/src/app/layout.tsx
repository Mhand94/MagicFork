import "@react-spectrum/s2/page.css";
import "./globals.css";

import type { Metadata } from "next";
import localFont from "next/font/local";

import { SpectrumProvider } from "@/components/spectrum-provider";

// Police libre d'Adobe (Source Sans 3, licence OFL), servie par le site depuis le paquet npm :
// aucune requête vers un service tiers, ni à la compilation ni dans le navigateur. Elle remplace
// Adobe Clean (réservée aux produits Adobe) via la variable prévue par Spectrum 2.
const sourceSans = localFont({
  src: "../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--s2-font-family-sans",
  display: "swap",
});

// Police du tableau de bord (Figtree, licence OFL), servie elle aussi par le site.
const figtree = localFont({
  src: "../../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2",
  weight: "300 900",
  variable: "--font-dash",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Magic Fork",
    template: "%s · Magic Fork",
  },
  description: "La plateforme qui simplifie la gestion de votre restaurant.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <SpectrumProvider className={`${sourceSans.variable} ${figtree.variable}`}>{children}</SpectrumProvider>
  );
}
