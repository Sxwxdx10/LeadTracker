import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers';
import { AuthProvider } from '@/contexts/AuthContext';
import { LazySimpleToastContainer } from '@/components/ui/LazySimpleToastContainer';
import ErrorBoundary from '@/components/ErrorBoundary';
import { MainLayout } from '@/components/layout/MainLayout';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3001'),
  title: {
    template: '%s | Lead Tracker',
    default: 'Lead Tracker - Multi-tenant Lead Management System',
  },
  description: 'Powerful multi-tenant lead management system with Kanban boards, task management, and analytics.',
  keywords: ['lead management', 'CRM', 'sales', 'kanban', 'multi-tenant'],
  authors: [{ name: 'Lead Tracker Team' }],
  creator: 'Lead Tracker Team',
  publisher: 'Lead Tracker',
  robots: {
    index: process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true',
    follow: process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true',
  },
  openGraph: {
    type: 'website',
    locale: 'fr_FR',
    url: 'https://leadtracker.com',
    siteName: 'Lead Tracker',
    title: 'Lead Tracker - Multi-tenant Lead Management System',
    description: 'Powerful multi-tenant lead management system with Kanban boards, task management, and analytics.',
    images: [
      {
        url: '/og-image.svg',
        width: 1200,
        height: 630,
        alt: 'Lead Tracker',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Lead Tracker - Multi-tenant Lead Management System',
    description: 'Powerful multi-tenant lead management system with Kanban boards, task management, and analytics.',
    images: ['/og-image.svg'],
  },
  manifest: '/manifest.json',
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
    apple: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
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
      <body className={inter.className} suppressHydrationWarning>
        <Providers>
          <ErrorBoundary>
            <AuthProvider>
              <MainLayout>
                {children}
              </MainLayout>
              <LazySimpleToastContainer />
            </AuthProvider>
          </ErrorBoundary>
        </Providers>
      </body>
    </html>
  );
}
