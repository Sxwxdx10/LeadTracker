import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers';
import { AuthProvider } from '@/contexts/AuthContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { LazySimpleToastContainer } from '@/components/ui/LazySimpleToastContainer';
import ErrorBoundary from '@/components/ErrorBoundary';
import { MainLayout } from '@/components/layout/MainLayout';

const inter = Inter({ subsets: ['latin'] });

const title = 'Relansly : chaque prospect, une prochaine action';
const description = 'Suivez vos prospects, vos tâches et votre pipeline de vente au même endroit.';
const allowIndexing = process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3001'),
  applicationName: 'Relansly',
  title: { template: '%s | Relansly', default: title },
  description,
  robots: { index: allowIndexing, follow: allowIndexing },
  openGraph: {
    type: 'website',
    locale: 'fr_CA',
    url: '/',
    siteName: 'Relansly',
    title,
    description,
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: title }],
  },
  twitter: { card: 'summary_large_image', title, description, images: ['/og-image.png'] },
  manifest: '/manifest.json',
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
    apple: '/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className={`${inter.className} min-h-screen bg-gray-50 text-gray-900`} suppressHydrationWarning>
        <Providers>
          <ErrorBoundary>
            <AuthProvider>
              <LanguageProvider>
                <MainLayout>
                  {children}
                </MainLayout>
              </LanguageProvider>
              <LazySimpleToastContainer />
            </AuthProvider>
          </ErrorBoundary>
        </Providers>
      </body>
    </html>
  );
}
