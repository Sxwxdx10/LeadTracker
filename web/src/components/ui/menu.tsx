'use client';

import * as React from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface MenuItem {
  label: string;
  onSelect: () => void;
  /** Only for what can be on or off */
  checked?: boolean;
}

interface MenuProps {
  /** What the button says. With an icon, it is only read aloud. */
  label: string;
  icon?: React.ReactNode;
  /** Shows the label next to the icon */
  showLabel?: boolean;
  items: MenuItem[];
  className?: string;
}

/** The actions that are not needed every day, behind one button. */
export function Menu({ label, icon, showLabel = false, items, className }: MenuProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [opensToTheRight, setOpensToTheRight] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const button = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!isOpen) return undefined;
    root.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
    const closeOutside = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [isOpen]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      setIsOpen(false);
      button.current?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const options = [...(root.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
      const step = event.key === 'ArrowDown' ? 1 : -1;
      options[(options.indexOf(document.activeElement as HTMLElement) + step + options.length) % options.length]?.focus();
    }
  };

  return (
    <div ref={root} className={cn('relative', className)} onKeyDown={handleKeyDown}>
      <Button
        ref={button}
        type="button"
        variant={icon ? 'outline' : 'ghost'}
        size={!icon ? 'sm' : showLabel ? 'default' : 'icon'}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        {...(icon && !showLabel ? { 'aria-label': label, title: label } : {})}
        onClick={() => {
          // Near the left edge of a phone, the menu would leave the screen
          setOpensToTheRight((root.current?.getBoundingClientRect().right ?? 0) < 224);
          setIsOpen(!isOpen);
        }}
      >
        {icon}
        {(!icon || showLabel) && label}
      </Button>
      {isOpen && (
        <div role="menu" aria-label={label} className={cn('absolute z-30 mt-1 min-w-[13rem] rounded-lg border border-gray-200 bg-white py-1 shadow-lg', opensToTheRight ? 'left-0' : 'right-0')}>
          {items.map(({ label: text, onSelect, checked }) => (
            <button
              key={text}
              type="button"
              role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
              aria-checked={checked}
              onClick={() => {
                setIsOpen(false);
                onSelect();
              }}
              className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none"
            >
              {text}
              {checked && <Check className="h-4 w-4 text-brand-700" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
