import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { ThemeSync } from "@/components/theme";
import { WorkspaceFrame } from "@/components/workspace-frame";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const sans = localFont({
  src: [{ path: "./fonts/plex-sans-var.woff2", weight: "300 600", style: "normal" }],
  variable: "--font-sans",
  display: "swap",
  fallback: ["Helvetica Neue", "Helvetica", "Arial", "sans-serif"],
});

const mono = localFont({
  src: [
    { path: "./fonts/plex-mono-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/plex-mono-500.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-mono",
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
});

export const metadata: Metadata = {
  title: "Job Automate — control plane",
  description:
    "A local control plane for job discovery, AI-reviewed applications, and verified submissions.",
  applicationName: "Job Automate",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Job Automate", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111014" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(() => {
          let theme;
          try { theme = localStorage.getItem("job-automate:theme"); } catch {}
          document.documentElement.dataset.theme = theme === "light" || theme === "dark"
            ? theme : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
        })();`,
          }}
        />
      </head>
      <body className={`${sans.variable} ${mono.variable} min-h-dvh antialiased`}>
        <ThemeSync />
        <TooltipProvider>
          <WorkspaceFrame>{children}</WorkspaceFrame>
        </TooltipProvider>
        <Toaster />
      </body>
    </html>
  );
}
