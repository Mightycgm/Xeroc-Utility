import type { Metadata } from 'next';
import './globals.css';
import AppShell from '@/components/layout/AppShell';

export const metadata: Metadata = {
  title: {
    default: 'UtilityHub by Mightycgm — 56 Privacy-First Tools',
    template: '%s | UtilityHub',
  },
  description:
    'UtilityHub by Mightycgm: 56 local-first browser tools for Colour, Images, Audio/Video, PDF, Typography, Dev Tools, QR/Barcodes, and Calculators.',
  authors: [{ name: 'Mightycgm' }],
  creator: 'Mightycgm',
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://mightycgm.github.io/Mightycgm-Utility',
    siteName: 'UtilityHub',
    title: 'UtilityHub by Mightycgm — 56 Privacy-First Tools',
    description: '56 local-first browser tools running completely client-side.',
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
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
