"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useHydrated } from '@/hooks/useHydrated';
import { FEATURE_FLAGS, isFeatureEnabled, getDevOverrides, setDevOverride, clearDevOverride, fetchRemoteFlags } from '@/lib/featureFlags';

interface FeatureFlagContextValue {
  isEnabled: (key: string) => boolean;
  devOverrides: Record<string, boolean>;
  setOverride: (key: string, enabled: boolean) => void;
  clearOverride: (key: string) => void;
  flags: typeof FEATURE_FLAGS;
}

const FeatureFlagContext = createContext<FeatureFlagContextValue | null>(null);

export function FeatureFlagProvider({ children }: { children: ReactNode }) {
  // #1045 — always start with {} so the server and hydration renders agree.
  // Dev overrides are loaded after hydration in the effect below.
  const [devOverrides, setDevOverrides] = useState<Record<string, boolean>>({});
  const hydrated = useHydrated();
  // Bumped after the remote fetch resolves so consumers re-render with the
  // served definitions instead of being stuck on the bundled defaults.
  const [, setRemoteVersion] = useState(0);

  // #1045 — load dev overrides from localStorage only on the client, after hydration.
  useEffect(() => {
    if (hydrated) {
      setDevOverrides(getDevOverrides());
    }
  }, [hydrated]);

  useEffect(() => {
    let cancelled = false;
    fetchRemoteFlags().then(() => {
      if (!cancelled) setRemoteVersion((v) => v + 1);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // #1045 — return the bundled server answer until hydrated, then the
  // client's localStorage-backed answer. This keeps server and hydration
  // renders in agreement.
  const isEnabled = (key: string) =>
    hydrated ? isFeatureEnabled(key) : FEATURE_FLAGS[key as keyof typeof FEATURE_FLAGS]?.defaultValue ?? false;

  const setOverride = (key: string, enabled: boolean) => {
    setDevOverride(key, enabled);
    setDevOverrides(getDevOverrides());
  };

  const clearOverride = (key: string) => {
    clearDevOverride(key);
    setDevOverrides(getDevOverrides());
  };

  return (
    <FeatureFlagContext.Provider 
      value={{ 
        isEnabled, 
        devOverrides, 
        setOverride, 
        clearOverride, 
        flags: FEATURE_FLAGS 
      }}
    >
      {children}
    </FeatureFlagContext.Provider>
  );
}

/**
 * Hook to check if a feature flag is enabled.
 * Usage: const isEnabled = useFeatureFlag('new_onboarding_flow');
 */
export function useFeatureFlag(key: string): boolean {
  const ctx = useContext(FeatureFlagContext);
  if (!ctx) {
    throw new Error('useFeatureFlag must be used within FeatureFlagProvider');
  }
  return ctx.isEnabled(key);
}

/**
 * Hook to access the full feature flag context (for the dev panel).
 */
export function useFeatureFlags() {
  const ctx = useContext(FeatureFlagContext);
  if (!ctx) {
    throw new Error('useFeatureFlags must be used within FeatureFlagProvider');
  }
  return ctx;
}
