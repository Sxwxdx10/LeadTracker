import React from 'react';
import { cn } from '@/lib/utils';

/** The y of Relansly, going up. The same drawing is in public/favicon.svg. */
export function LogoMark({ className }: { className?: string | undefined }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('h-8 w-8 flex-shrink-0', className)}>
      <rect width="64" height="64" rx="14" fill="#059669" />
      <path d="M17 25.5L29.5 44.5M13 52.5H18C25 52.5 28 49 30.500 43L45.5 12M33.4 16.8L45.5 12L49.2 24.5" fill="none" stroke="#fff" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** "Relansly": one line underlines the name, then goes up through the y and ends in an arrow. It takes the color of the text. */
function Wordmark({ className }: { className?: string | undefined }) {
  return (
    <svg viewBox="12 20 372 118" aria-hidden="true" className={cn('h-9 w-auto', className)} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 100V32H39a17 17 0 0 1 0 34H20M37 66L57 100M73 81H108A17.5 19.5 0 1 0 102 95M127 28V100M181 61V100M181 80.5A17.5 19.5 0 1 1 146 80.5A17.5 19.5 0 1 1 181 80.5M202 100V61M202 80C202 68 209 61 218 61S234 67 234 79V100M278 68C275 63 270 61 264 61C257 61 252 65 252 70.5C252 77 258 79 265 80.5C273 82 279.5 84 279.5 90.5C279.5 97 273 100.5 265.5 100.5C259 100.5 253 98 250 93M299 28V100M318 61L335 100M22 129C120 124 210 127 300 127C318 127 329 121 336 104L363 37M345.9 45.2L363 37L369.6 54.8" />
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
