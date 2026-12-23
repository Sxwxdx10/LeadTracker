'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { CacheStats } from '@/hooks/useCache';

interface CacheUtils {
  getStats: () => CacheStats;
  clear: () => void;
  invalidateByTag: (tag: string) => number;
  invalidateByDependency: (dependency: string) => number;
}

interface CacheContextType {
  stats: CacheStats;
  clearCache: () => void;
  invalidateByTag: (tag: string) => number;
  invalidateByDependency: (dependency: string) => number;
  isOnline: boolean;
  syncStatus: 'idle' | 'syncing' | 'error';
}

const CacheContext = createContext<CacheContextType | undefined>(undefined);

const EMPTY_STATS: CacheStats = {
  hits: 0,
  misses: 0,
  size: 0,
  hitRate: 0,
  oldestEntry: 0,
  newestEntry: 0,
};

const AUTH_PAGES = ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email'];

export function useCacheContext() {
  const context = useContext(CacheContext);
  if (!context) {
    throw new Error('useCacheContext must be used within a CacheProvider');
  }
  return context;
}

interface CacheProviderProps {
  children: React.ReactNode;
}

export function CacheProvider({ children }: CacheProviderProps) {
  const pathname = usePathname();
  const cacheUtilsRef = useRef<CacheUtils | null>(null);
  const [stats, setStats] = useState<CacheStats>(EMPTY_STATS);
  const [isOnline, setIsOnline] = useState(true);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'error'>('idle');
  const isAuthPage = AUTH_PAGES.some((page) => pathname?.startsWith(page));

  useEffect(() => {
    if (isAuthPage) {
      return;
    }

    let cancelled = false;
    let interval: ReturnType<typeof setInterval> | undefined;

    void import('@/hooks/useCache').then((mod) => {
      if (cancelled) {
        return;
      }
      cacheUtilsRef.current = mod.cacheUtils;
      const updateStats = () => {
        if (cacheUtilsRef.current) {
          setStats(cacheUtilsRef.current.getStats());
        }
      };
      updateStats();
      interval = setInterval(updateStats, 30000);
    });

    return () => {
      cancelled = true;
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [isAuthPage]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSyncStatus('idle');
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!isOnline) {
      return;
    }

    setSyncStatus('syncing');

    const timeoutId = setTimeout(() => {
      setSyncStatus('idle');
    }, 2000);

    return () => clearTimeout(timeoutId);
  }, [isOnline]);

  const clearCache = () => {
    const cacheUtils = cacheUtilsRef.current;
    if (!cacheUtils) {
      return;
    }
    cacheUtils.clear();
    setStats(cacheUtils.getStats());
  };

  const invalidateByTag = (tag: string) => {
    const cacheUtils = cacheUtilsRef.current;
    if (!cacheUtils) {
      return 0;
    }
    const count = cacheUtils.invalidateByTag(tag);
    setStats(cacheUtils.getStats());
    return count;
  };

  const invalidateByDependency = (dependency: string) => {
    const cacheUtils = cacheUtilsRef.current;
    if (!cacheUtils) {
      return 0;
    }
    const count = cacheUtils.invalidateByDependency(dependency);
    setStats(cacheUtils.getStats());
    return count;
  };

  const value: CacheContextType = {
    stats,
    clearCache,
    invalidateByTag,
    invalidateByDependency,
    isOnline,
    syncStatus,
  };

  return (
    <CacheContext.Provider value={value}>
      {children}
    </CacheContext.Provider>
  );
}
