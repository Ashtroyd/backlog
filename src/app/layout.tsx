import type { Metadata } from "next";
import { MotionConfig } from "motion/react";
import { themeScript } from "@/lib/theme-script";
import { bootScript } from "@/lib/boot-script";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Backlog",
    template: "%s · Backlog",
  },
  description:
    "Your games, movies, series and anime — what's next, what's in progress, what's done.",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: "/apple-touch-icon.png",
  },
  // Added to an iPhone home screen, open full-screen like a native app,
  // drawing under a translucent status bar (the layout pads for it).
  appleWebApp: {
    capable: true,
    title: "Backlog",
    statusBarStyle: "black-translucent",
  },
};

export const viewport = {
  // Lets the page extend under the notch / home indicator; safe-area insets
  // pad the top bar, tab bar and sheets.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

// Runs before first paint: picks San Francisco over Inter (globals.css).
const fontScript = `(function(){try{if(/Mac|iPhone|iPad|iPod/.test(navigator.platform))document.documentElement.setAttribute('data-apple','');}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className="h-full"
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: fontScript + themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body className="min-h-full">
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
        <ServiceWorker />
      </body>
    </html>
  );
}
