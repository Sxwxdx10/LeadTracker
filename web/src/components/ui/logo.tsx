import React from 'react';
import { cn } from '@/lib/utils';

/** The y of Relansly going up, cut out of a circle: the background shows through. The same drawing is in public/favicon.svg. */
export function LogoMark({ className }: { className?: string | undefined }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('h-8 w-8 flex-shrink-0', className)}>
      <path d="M6.57 12.58L25.99 32L6.57 51.42A32 32 0 0 1 6.57 12.58ZM12.58 6.57L32 25.99L37.24 20.75H28.5V12.25H51.75V35.5H43.25V26.76L12.58 57.43A32 32 0 1 0 12.58 6.57Z" fill="#059669" />
    </svg>
  );
}

/** "Relansly": one line underlines the name, then goes up through the y and ends in an arrow. It takes the color of the text. */
function Wordmark({ className }: { className?: string | undefined }) {
  return (
    <svg viewBox="12 14 464 132" aria-hidden="true" className={cn('h-9 w-auto', className)} fill="none" stroke="currentColor" strokeWidth="14">
      <path d="M22 107V32H42a18 18 0 0 1 0 36H22M42 68L66 107M80 81H118A20 20 0 1 0 109 97M142 26V107M206 53V107M206 80A20 20 0 1 1 166 80A20 20 0 1 1 206 80M230 107V53M230 80A18 20 0 0 1 266 80V107M318 67C314 62 309 60 303 60C295 60 290 64 290 69.500C290 76 296 78 304 80C312 82 318.500 84 318.500 90.500C318.500 97 312 100.500 304 100.500C297 100.500 291 98 288 93M342 26V107M371 55L404 88M15 136H342Q354 136 362 128L466 24M438 24H466V52" />
    </svg>
  );
}

/** The mark and the name, for headers. */
export function Logo({ className, markClassName, wordClassName }: { className?: string; markClassName?: string; wordClassName?: string }) {
  return (
    <span className={cn('flex items-center gap-2 text-gray-900', className)}>
      <LogoMark className={markClassName} />
      <Wordmark className={wordClassName} />
      <span className="sr-only">Relansly</span>
    </span>
  );
}
