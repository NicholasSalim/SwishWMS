import type { Metadata } from "next";
import { idMessages } from "@/i18n/id";
import "./globals.css";

export const metadata: Metadata = {
  title: idMessages.app.title,
  description: idMessages.app.description,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
