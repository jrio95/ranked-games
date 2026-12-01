import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ranked Games",
  description: "Minijuegos diarios de 1 minuto. Compite y escala el ranking.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0f19" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-dvh bg-[#0b0f19] text-slate-100 antialiased">
        <header className="mx-auto flex max-w-md items-center justify-between px-4 py-4">
          <Link href="/" className="text-lg font-bold tracking-tight">
            Ranked<span className="text-emerald-400">Games</span>
          </Link>
        </header>
        <main className="mx-auto max-w-md px-4 pb-16">{children}</main>
      </body>
    </html>
  );
}
