import type { Metadata } from 'next';
import './globals.css';
import AppShell from '@/components/layout/AppShell';
import ServiceWorkerRegistrar from '@/components/layout/ServiceWorkerRegistrar';

const basePath = process.env.GITHUB_ACTIONS === 'true' ? '/Xeroc-Utility' : '';

export const metadata: Metadata = {
  title: {
    default: 'UtilityHub by Xeroc — 61 Privacy-First Tools',
    template: '%s | UtilityHub',
  },
  description:
    'UtilityHub by Xeroc: 61 local-first browser tools for Colour, Images, Audio/Video, PDF, Security, Typography, Dev Tools, QR/Barcodes, and Calculators.',
  authors: [{ name: 'Xeroc' }],
  creator: 'Xeroc',
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://mightycgm.github.io/Xeroc-Utility',
    siteName: 'UtilityHub',
    title: 'UtilityHub by Xeroc — 61 Privacy-First Tools',
    description: '61 local-first browser tools running completely client-side.',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="manifest" href={`${basePath}/manifest.json`} />
        <meta name="theme-color" content="#e11d2e" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Noto+Sans+Thai:wght@400;500;600;700&family=Outfit:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem('uh-theme')==='light'){document.documentElement.classList.add('light');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="antialiased">
        <ServiceWorkerRegistrar />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
