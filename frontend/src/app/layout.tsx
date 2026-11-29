import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AppHealthTele — AI-Native App & LLM Observability Hub",
  description:
    "Multi-tenant HTTP API, OpenTelemetry GenAI LLM, and Git commit observability hub with optional BYOK Incident-First RAG diagnostics.",
};

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem("aht_theme");var t=(s==="light"||s==="dark"||s==="default")?s:"default";var d=document.documentElement;d.removeAttribute("data-theme");d.classList.remove("dark","theme-default","theme-hc-dark");if(t==="default"){d.classList.add("dark","theme-default");}else if(t==="dark"){d.classList.add("dark","theme-hc-dark");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-bg-canvas text-text-primary antialiased selection:bg-accent-primary/20 selection:text-accent-primary">
        {children}
      </body>
    </html>
  );
}
