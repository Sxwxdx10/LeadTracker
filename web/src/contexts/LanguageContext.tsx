'use client';

import React, { createContext, Fragment, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { isLanguageLoaded, loadLanguage, setCurrentLanguage, type Language } from '@/lib/i18n';

export type { Language };

export interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  availableLanguages: Language[];
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

interface LanguageProviderProps {
  children: ReactNode;
  defaultLanguage?: Language;
}

const STORAGE_KEY = 'leadtracker-language';

/**
 * French for everyone, English for those who chose it. The choice is kept in the browser, so the server and
 * the first render are always French.
 */
export function LanguageProvider({ children, defaultLanguage = 'fr' }: LanguageProviderProps) {
  const [language, setLanguageState] = useState<Language>('fr');
  const wanted = useRef<Language>('fr');

  const show = useCallback((lang: Language) => {
    wanted.current = lang;
    const apply = () => {
      if (wanted.current !== lang) return;
      setCurrentLanguage(lang);
      document.documentElement.lang = lang;
      setLanguageState(lang);
      document.body.removeAttribute('inert');
    };
    if (isLanguageLoaded(lang)) {
      apply();
    } else {
      // Until the texts are here, nothing can be typed that the new key below would erase.
      document.body.setAttribute('inert', '');
      loadLanguage(lang).then(apply, (error) => {
        console.error('Language not loaded:', error);
        document.body.removeAttribute('inert');
      });
    }
  }, []);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    show(stored === 'fr' || stored === 'en' ? stored : defaultLanguage);
  }, [show, defaultLanguage]);

  const setLanguage = (lang: Language) => {
    localStorage.setItem(STORAGE_KEY, lang);
    show(lang);
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, availableLanguages: ['fr', 'en'] }}>
      {/* Texts are read when a component renders: a new key renders them all again in the new language. */}
      <Fragment key={language}>{children}</Fragment>
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  
  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  
  return context;
}
