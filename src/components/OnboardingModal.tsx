'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { useHydrated } from '@/hooks/useHydrated';

export interface OnboardingOption {
  id: string;
  label: string;
  description?: string;
  /** Route to hand off to when chosen; the flow completes and navigates. (#472) */
  href?: string;
  /** Step to jump to when chosen; defaults to the next step. (#472) */
  nextStep?: number;
}

export interface OnboardingStep {
  title: string;
  description: string;
  icon?: React.ReactNode;
  /** Optional choices rendered in place of the plain Next button. (#472) */
  options?: OnboardingOption[];
  /** Overrides the final button label on the last step (defaults to "Get Started"). (#472) */
  nextLabel?: string;
}

export interface OnboardingModalProps {
  /** Whether the modal is visible */
  isOpen: boolean;
  /** Called when the modal should close */
  onClose: () => void;
  /** Called when onboarding is completed */
  onComplete: () => void;
  /** The steps to display */
  steps: OnboardingStep[];
  /** Optional initial step index */
  initialStep?: number;
  /**
   * When set, progress is persisted to this localStorage key so the user can
   * skip the flow mid-way and resume where they left off next time. A stored
   * value of "completed" means the flow was finished and will not reopen. (#472)
   */
  storageKey?: string;
  /** Called with an option's route when a handoff option is chosen. (#472) */
  onNavigate?: (href: string) => void;
  /** Called whenever a step option is chosen, before navigation/advance. (#472) */
  onOption?: (option: OnboardingOption, stepIndex: number) => void;
}

/**
 * A multi-step onboarding modal that guides users through
 * the C-Address onboarding flow.
 */
export function OnboardingModal({
  isOpen,
  onClose,
  onComplete,
  steps,
  initialStep = 0,
  storageKey,
  onNavigate,
  onOption,
}: OnboardingModalProps) {
  const hydrated = useHydrated();
  const [stepOverride, setStepOverride] = useState<{ step: number; open: boolean } | null>(null);
  let resumedStep: number | null = null;
  if (hydrated && storageKey && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw && raw !== 'completed') {
        const parsed = Number(raw);
        if (Number.isInteger(parsed) && parsed >= 0 && parsed < steps.length) resumedStep = parsed;
      }
    } catch {
      // Storage unavailable — fall through to initialStep.
    }
  }
  const currentStep = stepOverride?.open === isOpen
    ? stepOverride.step
    : (isOpen ? resumedStep ?? initialStep : initialStep);
  const setCurrentStep = useCallback(
    (step: number | ((previous: number) => number)) => {
      const next = typeof step === 'function' ? step(currentStep) : step;
      setStepOverride({ step: next, open: isOpen });
    },
    [currentStep, isOpen],
  );

  // Persist progress on every step change so a skip + reopen resumes here.
  // Writing "completed" on finish is what keeps the flow from auto-reopening,
  // so never downgrade a stored "completed" value back to a step index. (#1040)
  useEffect(() => {
    if (!hydrated || !storageKey || !isOpen || typeof localStorage === 'undefined') return;
    try {
      if (localStorage.getItem(storageKey) === 'completed') return;
      localStorage.setItem(storageKey, String(currentStep));
    } catch {
      // Storage unavailable (private mode, quota) — persistence is best-effort.
    }
  }, [hydrated, storageKey, currentStep, isOpen]);

  const complete = useCallback(() => {
    if (storageKey && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(storageKey, 'completed');
      } catch {
        // Best-effort; the in-memory flow still completes.
      }
    }
    onComplete();
  }, [storageKey, onComplete]);

  const handleOption = useCallback(
    (option: OnboardingOption) => {
      onOption?.(option, currentStep);
      if (option.href) {
        onNavigate?.(option.href);
        complete();
        return;
      }
      const target = option.nextStep ?? currentStep + 1;
      if (target >= steps.length) {
        complete();
      } else {
        setCurrentStep(target);
      }
    },
    [onOption, onNavigate, complete, currentStep, steps.length, setCurrentStep],
  );

  const handleNext = useCallback(() => {
    if (currentStep < steps.length - 1) {
      setCurrentStep((prev) => prev + 1);
    } else {
      complete();
    }
  }, [currentStep, steps.length, complete, setCurrentStep]);

  const handleBack = useCallback(() => {
    if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  }, [currentStep, setCurrentStep]);


  // --- Focus management (#913) ------------------------------------------------
  // Move focus into the dialog when it opens, trap Tab within it, and restore
  // focus to the previously focused element when it closes. Escape is handled
  // at the document level so it works even before focus enters the dialog.
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  // Move focus to the step heading (or first focusable control) on open and on
  // every step change so screen-reader users hear the new step title.
  useEffect(() => {
    if (!isOpen) return;
    // Capture the element that had focus before the modal opened.
    if (!previouslyFocused.current) {
      previouslyFocused.current = document.activeElement as HTMLElement;
    }
    // Defer until after render so the heading exists.
    const id = requestAnimationFrame(() => {
      const heading = dialogRef.current?.querySelector<HTMLElement>('[data-testid="step-title"]');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus();
      }
    });
    return () => cancelAnimationFrame(id);
  }, [isOpen, currentStep]);

  // Restore focus to the trigger when the modal closes.
  useEffect(() => {
    if (isOpen) return;
    if (previouslyFocused.current) {
      previouslyFocused.current.focus();
      previouslyFocused.current = null;
    }
  }, [isOpen]);

  // Escape at the document level — works even if focus hasn't entered the dialog.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
      // Trap Tab within the dialog.
      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = container.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose]);

  // Legacy onKeyDown kept for completeness; the document-level handler above
  // is the authoritative Escape listener.
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    },
    [onClose],
  );

  if (!isOpen || steps.length === 0) return null;

  const step = steps[currentStep];
  const isFirst = currentStep === 0;
  const isLast = currentStep === steps.length - 1;
  const progress = ((currentStep + 1) / steps.length) * 100;

  return (
    <div
      className="onboarding-overlay fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-step-title"
      onKeyDown={handleKeyDown}
      data-testid="onboarding-modal"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
    >
      {/* max-h + overflow-y so a long description on a short viewport (mobile
          landscape, a small popup window) scrolls inside the dialog instead of
          pushing the Next/Back controls off-screen with no way to reach them. */}
      <div
        ref={dialogRef}
        className="onboarding-content card w-full max-w-[480px] max-h-[90vh] overflow-y-auto p-8 relative"
        style={{ boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)' }}
      >
        {/* Always-visible Skip/Close control (#913). On the first step this is
            labelled "Skip"; on later steps it closes (dismisses) the modal.
            Rendered outside the option/non-option branch so it appears on every
            step, including option-only steps where the old code had no Skip. */}
        <button
          type="button"
          onClick={onClose}
          data-testid="skip-button"
          aria-label={isFirst ? 'Skip onboarding' : 'Close onboarding'}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-2)] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Progress bar */}
        <div className="h-1 rounded-full bg-[var(--surface-2)] mb-6 overflow-hidden">
          <div
            data-testid="progress-bar"
            className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-300 ease-in-out"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Step indicator */}
        <p className="text-sm text-[var(--text-muted)] mb-2" data-testid="step-indicator">
          Step {currentStep + 1} of {steps.length}
        </p>

        {/* Step content */}
        {step.icon && <div className="mb-4">{step.icon}</div>}
        <h2
          id="onboarding-step-title"
          className="text-2xl font-semibold mb-3 text-[var(--foreground)]"
          data-testid="step-title"
        >
          {step.title}
        </h2>
        <p className="text-base text-[var(--text-muted)] mb-8 leading-relaxed" data-testid="step-description">
          {step.description}
        </p>

        {/* Navigation */}
        {step.options && step.options.length > 0 ? (
          <div className="space-y-2" data-testid="step-options">
            {step.options.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => handleOption(option)}
                data-testid={`option-${option.id}`}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-left hover:border-[var(--primary)]/50 hover:bg-[var(--primary)]/5 transition-colors"
              >
                <span>
                  <span className="block text-sm font-medium text-[var(--foreground)]">
                    {option.label}
                  </span>
                  {option.description && (
                    <span className="block text-xs text-[var(--text-muted)] mt-0.5">
                      {option.description}
                    </span>
                  )}
                </span>
                <ArrowRight className="w-4 h-4 text-[var(--text-muted)] flex-shrink-0" />
              </button>
            ))}
          </div>
        ) : (
          <div className="flex justify-between gap-3">
            {!isFirst && (
              <button
                type="button"
                onClick={handleBack}
                data-testid="back-button"
                className="px-6 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--foreground)] text-sm hover:bg-[var(--border)] transition-colors"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              data-testid="next-button"
              className="px-6 py-2.5 rounded-lg bg-[var(--primary)] text-white text-sm font-medium hover:bg-[var(--primary)]/90 transition-colors ml-auto"
            >
              {isLast ? (step.nextLabel ?? 'Get Started') : 'Next'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default OnboardingModal;
