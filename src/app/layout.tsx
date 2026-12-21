import type { Metadata } from "next";
import { AppPreferencesProvider } from "@/components/providers/app-preferences";
import { ConfirmDialogProvider } from "@/components/ui/confirm-dialog";
import { ToastProvider } from "@/components/ui/toast";
import { idMessages } from "@/i18n/id";
import "./globals.css";

export const metadata: Metadata = {
  title: idMessages.app.title,
  description: idMessages.app.description,
  robots: {
    index: false,
    follow: false,
  },
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('swish_wms_theme');
    var isDark = saved !== 'light';
    document.documentElement.classList.toggle('dark', isDark);
  } catch (e) {
    document.documentElement.classList.add('dark');
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className="dark" suppressHydrationWarning>
      <body className="min-h-dvh antialiased" suppressHydrationWarning>
        <script
          id="swish-theme-init"
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
        <AppPreferencesProvider>
          <ToastProvider>
            <ConfirmDialogProvider>{children}</ConfirmDialogProvider>
          </ToastProvider>
        </AppPreferencesProvider>
      </body>
    </html>
  );
}
