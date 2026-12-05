import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProvider } from "@/components/AppState";
import { Shell } from "@/components/Shell";

export const metadata: Metadata = {
  title: "Pulse Plan",
  description: "Plan your day around your commitments, recovery and sleep.",
};
export const viewport: Viewport = { themeColor: "#0d0c0b", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppProvider>
          <Shell>{children}</Shell>
        </AppProvider>
      </body>
    </html>
  );
}
