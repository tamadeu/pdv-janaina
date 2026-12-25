import type { Metadata, Viewport } from "next";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow-semi-condensed/latin-600.css";
import "@fontsource/barlow-semi-condensed/latin-700.css";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: "PDV Janaina",
  description: "Vendas, fiado e estoque no celular",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "PDV Janaina", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#22338f", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        {children}
        <Toaster position="top-center" duration={2500} />
      </body>
    </html>
  );
}
