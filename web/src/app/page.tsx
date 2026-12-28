'use client';

import { useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Phone } from 'lucide-react';
import { LanguageSelector } from '@/components/LanguageSelector';
import { buttonVariants } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';
import { useAuth } from '@/contexts/AuthContext';
import { getLanguage, t } from '@/lib/i18nScreens';

/** What a day looks like in the product, with invented people. Read as one picture. */
function Example() {
  const others = [
    { name: 'Marc Gagnon', stage: t('home.exempleEtape1'), dot: 'bg-gray-400' },
    { name: 'Sofia Rossi', stage: t('home.exempleEtape2'), dot: 'bg-brand-500' },
    { name: 'Omar Diallo', stage: t('home.exempleEtape3'), dot: 'bg-brand-900' },
  ];
  return (
    <figure className="w-full max-w-md justify-self-center lg:justify-self-end">
      <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-xl shadow-gray-900/5">
        <div className="rounded-lg border border-gold-300 bg-gold-50 p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-gold-800">
            <span className="h-2 w-2 rounded-full bg-gold-500" />
            {t('nextAction.titre')}
          </p>
          <p className="mt-2 text-xl font-bold text-gray-900">{t('home.exempleAction')}</p>
          <p className="mt-1 text-sm text-gray-700">{t('home.exempleQuand')}</p>
          <span className="mt-4 inline-flex h-10 items-center rounded-md bg-brand-700 px-4 text-sm font-medium text-white">
            <Phone className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('home.exempleAppeler')}
          </span>
        </div>
        <ul className="divide-y divide-gray-100 px-2 pt-1 text-sm">
          {others.map(({ name, stage, dot }) => (
            <li key={name} className="flex items-center justify-between py-3">
              <span className="font-medium text-gray-900">{name}</span>
              <span className="flex items-center gap-2 text-gray-600">
                <span className={`h-2 w-2 rounded-full ${dot}`} />
                {stage}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="mt-2 text-center text-xs text-gray-600">{t('home.exemple')}</figcaption>
    </figure>
  );
}

export default function HomePage() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.push('/my-day');
    }
  }, [isAuthenticated, isLoading, router]);

  const steps = [
    { title: t('home.etape1'), how: t('home.etape1Comment') },
    { title: t('home.etape2'), how: t('home.etape2Comment') },
    { title: t('home.etape3'), how: t('home.etape3Comment') },
  ];

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 sm:px-6">
      <header className="flex h-16 items-center justify-between">
        <Logo className="gap-1.5" markClassName="h-7 w-7 sm:h-8 sm:w-8" wordClassName="h-7 sm:h-9" />
        <div className="flex items-center gap-1 sm:gap-3">
          <LanguageSelector showFlag={false} />
          <Link href="/login" className={buttonVariants({ variant: 'ghost', className: 'px-2 sm:px-4' })}>{t('home.connexion')}</Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col justify-center gap-14 py-10">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <h1 className="text-balance text-4xl font-bold leading-[1.1] tracking-tight text-gray-900 sm:text-5xl lg:text-6xl">
              {t('home.titre')}
            </h1>
            <p className="mt-5 max-w-md text-lg text-gray-600">{t('home.sousTitre')}</p>
            <Link href="/register" className={buttonVariants({ className: 'mt-8 h-12 px-6 text-base' })}>
              {t('home.creerCompteGratuit')}
            </Link>
          </div>
          <Example />
        </div>

        <ol className="grid gap-6 border-t border-gray-200 pt-8 sm:grid-cols-3">
          {steps.map(({ title, how }, index) => (
            <li key={title} className="flex gap-3">
              <span className="text-lg font-bold text-brand-700" aria-hidden="true">{index + 1}</span>
              <div>
                <h2 className="font-semibold leading-7 text-gray-900">{title}</h2>
                <p className="text-sm text-gray-600">{how}</p>
              </div>
            </li>
          ))}
        </ol>
      </main>

      <footer className="flex items-center justify-between gap-4 border-t border-gray-200 py-4 text-sm text-gray-600">
        <span>{t('home.relanslyTousDroitsReserves', { getFullYear: new Date().getFullYear() })}</span>
        <Image unoptimized src={`/badge-${getLanguage()}.svg`} alt={t('home.sloganRelansly')} width={72} height={72} />
      </footer>
    </div>
  );
}
