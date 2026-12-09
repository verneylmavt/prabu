import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "./globals.css";
import "./public.css";

export const metadata: Metadata = {
  title: { default: "PRABU TB", template: "%s | PRABU TB" },
  applicationName: "PRABU TB",
  description: "Platform Respons, Aksi, dan Bina Upaya Tuberkulosis. Skrining gejala TB, catatan minum obat, dan jadwal kontrol untuk warga Driyorejo.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#075bea",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
