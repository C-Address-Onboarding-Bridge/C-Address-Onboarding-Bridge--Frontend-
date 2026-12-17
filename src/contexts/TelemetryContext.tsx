"use client";

import React, { createContext, useContext, useState } from "react";
import {
  getConsentStatus,
  setConsentStatus,
  isFirstVisit,
  isTelemetryEnabled,
  type TelemetryConsent,
  captureEvent,
} from "@/lib/telemetry";
import { TelemetryConsentPrompt } from "@/components/TelemetryConsentPrompt";
import { useHydrated } from "@/hooks/useHydrated";

interface TelemetryContextType {
  consent: TelemetryConsent;
  setConsent: (consent: TelemetryConsent) => void;
  isFirstVisit: boolean;
  isEnabled: boolean;
  /**
   * True while the first-visit consent prompt is on screen. Other first-visit
   * surfaces (the guided onboarding modal) wait for this to clear so the user
   * never faces two stacked `aria-modal` dialogs at once.
   */
  isConsentPromptOpen: boolean;
  captureEvent: (eventName: string, properties?: Record<string, unknown>) => void;
}

const TelemetryContext = createContext<TelemetryContextType | undefined>(undefined);

interface TelemetryProviderProps {
  children: React.ReactNode;
}

export function TelemetryProvider({ children }: TelemetryProviderProps) {
  const hydrated = useHydrated();
  const [consentOverride, setConsentOverride] = useState<TelemetryConsent | null>(null);
  const [firstVisitOverride, setFirstVisitOverride] = useState<boolean | null>(null);
  const consent = consentOverride ?? (hydrated ? getConsentStatus() : "pending");
  const firstVisit = firstVisitOverride ?? (hydrated ? isFirstVisit() : true);
  const enabled = consentOverride !== null
    ? consentOverride === "granted"
    : hydrated ? isTelemetryEnabled() : false;
  // Mirrors the prompt's own visibility rule (pending consent on a first visit).
  const consentPromptOpen = hydrated && consent === "pending" && firstVisit;

  const handleSetConsent = (newConsent: TelemetryConsent) => {
    setConsentStatus(newConsent);
    setConsentOverride(newConsent);
    setFirstVisitOverride(false);

    // Capture consent event
    if (newConsent !== "pending") {
      captureEvent("telemetry_consent_changed", { consent: newConsent });
    }
  };

  const value: TelemetryContextType = {
    consent,
    setConsent: handleSetConsent,
    isFirstVisit: firstVisit,
    isEnabled: enabled,
    isConsentPromptOpen: consentPromptOpen,
    captureEvent,
  };

  // Always render the provider so the tree shape is stable across hydration.
  // Only storage-derived values and the consent prompt are gated on `hydrated`.
  return (
    <TelemetryContext.Provider value={value}>
      {children}
      {consentPromptOpen && <TelemetryConsentPrompt />}
    </TelemetryContext.Provider>
  );
}

/**
 * Like `useTelemetry`, but returns `undefined` instead of throwing when there
 * is no provider. For components (e.g. the landing page's onboarding flow)
 * that also render outside the app chrome, such as in isolated tests.
 */
export function useOptionalTelemetry(): TelemetryContextType | undefined {
  return useContext(TelemetryContext);
}

export function useTelemetry() {
  const context = useContext(TelemetryContext);
  if (!context) {
    throw new Error("useTelemetry must be used within TelemetryProvider");
  }
  return context;
}
