import './globals.css';
import type { Metadata } from 'next';

import { DM_Sans, Playfair_Display } from 'next/font/google';
import { GoogleAnalytics } from '@next/third-parties/google';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { AuthProvider } from '@/lib/context/AuthContext';
import { Toaster } from '@/components/ui/sonner';
import BocAssistantLoader from '@/components/boc-assistant/BocAssistantLoader';
import StickyMobileCta from '@/components/home/StickyMobileCta';
import InstallPrompt from '@/components/pwa/InstallPrompt';

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-body',
  display: 'swap',
});

const playfair = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://bossofclean.com'),
  title: {
    default: "Boss of Clean \u2014 Florida's Pro Service Marketplace",
    template: "%s | Boss of Clean",
  },
  description: 'Find local residential & commercial service pros in Florida. Free quotes for cleaning, office cleaning, pressure washing, landscaping, pool, and more. Purrfection is our Standard.',
  keywords: 'home services Florida, commercial cleaning Florida, office cleaning, commercial services, house cleaning, landscaping, handyman, pool service, pressure washing, carpet cleaning, Boss of Clean, Florida residential & commercial service marketplace, cleaning services',
  authors: [{ name: 'Boss of Clean' }],
  creator: 'Boss of Clean',
  publisher: 'Boss of Clean',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  manifest: '/site.webmanifest',
  themeColor: '#2563EB',
  // On Next 13 these belong in metadata; the standalone viewport export is Next 14+.
  // viewportFit lets env(safe-area-inset-*) report real values, so bottom bars clear
  // the iPhone home indicator when Boss of Clean runs as an installed app.
  viewport: {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Boss of Clean',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  verification: {
    google: '9OamLmj5CpbZMWeIGL_sbC_Vh2_c_FanbjQyQqZ8DX0',
  },
  openGraph: {
    title: "Boss of Clean \u2014 Florida's Pro Service Marketplace",
    description: 'Find local residential & commercial service pros in Florida. Get free quotes for cleaning, pressure washing, landscaping, pool cleaning, and more.',
    url: 'https://bossofclean.com',
    siteName: 'Boss of Clean',
    type: 'website',
    locale: 'en_US',
    images: [{ url: '/og-logo.png', width: 1200, height: 630, alt: 'Boss of Clean \u2014 Florida Pro Service Marketplace' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: "Boss of Clean \u2014 Florida's Pro Service Marketplace",
    description: 'Find local residential & commercial service pros in Florida. Get free quotes for cleaning, pressure washing, landscaping, pool cleaning, and more.',
    images: ['/og-logo.png'],
    creator: '@bossofclean',
  },
};

// Boss of Clean's own GA4 property. Literal fallback keeps analytics firing
// before the Netlify env var is set. This ID belongs to bossofclean.com only —
// never reuse a sibling brand's measurement ID here.
const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || 'G-C50MQ6QYXF';

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${dmSans.variable} ${playfair.variable} font-sans`}>
        <AuthProvider>
          {/* Skip to main content link for keyboard users */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[100] focus:bg-blue-600 focus:text-white focus:px-4 focus:py-2 focus:rounded-md focus:outline-none focus:ring-2 focus:ring-white"
          >
            Skip to main content
          </a>
          {/* In page flow above the header (not an overlay), so it never hides the nav. */}
          <InstallPrompt />
          <div className="min-h-screen flex flex-col">
            <Header />
            <main id="main-content" className="flex-grow" tabIndex={-1}>
              {children}
            </main>
            <Footer />
          </div>
          <Toaster />
          <StickyMobileCta />
          <BocAssistantLoader />
        </AuthProvider>
        <GoogleAnalytics gaId={GA_ID} />
      </body>
    </html>
  );
}