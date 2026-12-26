'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { SearchBar } from '@/components/ui/SearchBar';
import { leadsApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18nScreens';

const TYPE_LABELS: Record<string, string> = { get name() { return t('common.nom'); }, get email() { return t('common.email2'); }, get company() { return t('leads.societe'); } };

interface LeadSearchProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/** The search box of the leads page, with the names, emails and companies that contain what is typed. */
export function LeadSearch({ value, onChange, className }: LeadSearchProps) {
  const listId = React.useId();
  const [isOpen, setIsOpen] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const [searched, setSearched] = React.useState('');

  // Ask once the typing pauses, not at every letter
  React.useEffect(() => {
    const timer = setTimeout(() => setSearched(value.trim()), 250);
    return () => clearTimeout(timer);
  }, [value]);

  const { data } = useQuery({
    queryKey: ['leads', 'suggestions', searched],
    queryFn: () => leadsApi.getSearchSuggestions(searched, 8),
    enabled: isOpen && searched.length >= 2,
  });
  // Never suggestions for an earlier text
  const suggestions = (searched === value.trim() && searched.length >= 2 && data) || [];
  const isShown = isOpen && suggestions.length > 0;

  const close = () => {
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const choose = (text: string) => {
    onChange(text);
    close();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      close();
    } else if (isShown && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index) => (index < 0 && step < 0 ? suggestions.length - 1 : (index + step + suggestions.length) % suggestions.length));
    } else if (event.key === 'Enter') {
      const active = isShown ? suggestions[activeIndex] : undefined;
      if (active) {
        choose(active.text);
      } else {
        close();
      }
    }
  };

  return (
    <div className={cn('relative', className)}>
      <SearchBar
        value={value}
        onChange={(text) => {
          onChange(text);
          setIsOpen(text !== '');
          setActiveIndex(-1);
        }}
        placeholder={t('leads.rechercherLeadsNomEmailSociete')}
        inputProps={{
          role: 'combobox',
          'aria-label': t('leads.rechercherLeads'),
          'aria-autocomplete': 'list',
          'aria-expanded': isShown,
          'aria-controls': listId,
          'aria-activedescendant': isShown && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined,
          autoComplete: 'off',
          onKeyDown: handleKeyDown,
          onBlur: close,
        }}
      />
      {isShown && (
        <ul id={listId} role="listbox" aria-label={t('leads.suggestions')} className="absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
          {suggestions.map((suggestion, index) => (
            <li
              key={`${suggestion.type}-${suggestion.text}`}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              // The input keeps the focus, so its blur does not close the list before the click
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(suggestion.text)}
              className={cn('flex cursor-pointer items-center justify-between gap-4 px-4 py-2 text-sm hover:bg-gray-50', index === activeIndex && 'bg-gray-100')}
            >
              <span className="truncate text-gray-900">{suggestion.text}</span>
              <span className="flex-shrink-0 text-xs text-gray-500">
                {TYPE_LABELS[suggestion.type] ?? suggestion.type}
                {suggestion.count > 1 && t('leads.suggestionLeads', { count: suggestion.count })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
