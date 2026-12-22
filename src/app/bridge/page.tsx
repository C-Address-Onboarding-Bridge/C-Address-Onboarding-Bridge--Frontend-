"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRightLeft, Wallet, Send, ArrowRight, Check, AlertCircle, Loader2, ExternalLink, HelpCircle, Lock as LockIcon } from "lucide-react";
import { useWallet } from "@/components/wallet-provider";
import { isValidStellarAddress, isCAddress, isValidStellarAmount, bridgeViaContract, getExplorerUrl, getAccountBalances, getAccountMinimumBalance, formatNetworkLabel, getEstimatedFeeXLM, toSafeErrorMessage, assertActiveAccountMatches, signPreparedTransaction } from "@/lib/stellar";
import type { AccountBalances, SimulationResult } from "@/lib/stellar";
import { createLock, getFeeTierPreview, prepareBatchFunding, submitSignedBatchFunding } from "@/lib/api";
import { validateUnlockTime, type Lock as LockRecord } from "@/lib/locks";
import { useDebounce } from "@/hooks/useDebounce";
import { useMainnetConfirmation } from "@/hooks/useMainnetConfirmation";
import { MAINNET_CONFIRMATION_MESSAGES } from "@/lib/mainnetConfirmation";
import { useStepTransition } from "@/hooks/useStepTransition";
import LiveRegion from "@/components/live-region";
import BatchFundingForm from "@/components/BatchFundingForm";
import { useHelp } from "@/contexts/HelpContext";
import { useFeatureFlag } from "@/contexts/FeatureFlagContext";
import type { FeeTierStatus } from "@/lib/feeTiers";
import FeeTierDisplay from "@/components/fee-tier-display";
import { addNotification } from "@/lib/notifications";
import { setInFlightTransaction, clearInFlightTransaction } from "@/components/error-boundary";
import { parseLocaleAmount } from "@/lib/i18n";
import { parseFundingLink, hasFundingLinkParams } from "@/lib/fundingLink";

type FlowMode = "single" | "batch";
type Step = "form" | "review" | "confirm";
type TxStatus = "idle" | "signing" | "submitting" | "success" | "error";

// Classic Stellar payments cannot target a Soroban C-address, and the
// Soroban smart-contract transfer path (SAC invocation via prepareTransaction)
// hasn't shipped yet — see issue #284. Block submission with an honest
// message instead of letting users hit an opaque "destination is invalid"
// error after signing.
const BRIDGING_UNAVAILABLE_MESSAGE =
  "G → C bridging isn't live yet: classic Stellar payments can't reach Soroban contract addresses, and the Soroban transfer path hasn't shipped. Follow progress in issue #284.";

// Mobile wallet approval/signing can hand off to a separate wallet app (or,
// on some mobile browsers, just get the tab suspended or reloaded outright)
// and back. sessionStorage survives that round trip even when React state
// doesn't, so the in-progress form is mirrored there continuously and
// restored on the way back in. Only "form"/"review" are ever persisted — a
// finished ("confirm") flow has nothing worth resurrecting. (#487)
const BRIDGE_FORM_STORAGE_KEY = "bridge:form-state:v1";

type PersistedStep = Extract<Step, "form" | "review">;

interface PersistedBridgeFormState {
  toAddress: string;
  amount: string;
  asset: string;
  step: PersistedStep;
}

function isPersistedStep(value: unknown): value is PersistedStep {
  return value === "form" || value === "review";
}

/** Reads the saved form snapshot. Any storage/parse failure yields null so callers can fall back to defaults. */
function readPersistedFormState(): PersistedBridgeFormState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(BRIDGE_FORM_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const candidate = parsed as Record<string, unknown>;
    if (
      typeof candidate.toAddress !== "string" ||
      typeof candidate.amount !== "string" ||
      typeof candidate.asset !== "string" ||
      !isPersistedStep(candidate.step)
    ) {
      return null;
    }
    return candidate as unknown as PersistedBridgeFormState;
  } catch {
    return null;
  }
}

function writePersistedFormState(state: PersistedBridgeFormState): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(BRIDGE_FORM_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Best-effort only — private browsing or a full quota shouldn't break the form.
  }
}

function clearPersistedFormState(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(BRIDGE_FORM_STORAGE_KEY);
  } catch {
    // ignore
  }
}

const ASSET_DECIMALS: Record<string, number> = {
  XLM: 7,
  USDC: 7,
};

function normalizeAmountInput(value: string, decimals: number): string {
  // Normalize a locale decimal separator (e.g. "12,5") to a dot before the
  // digit-only cleanup below, so comma-locale input isn't silently mangled
  // into "125" (#1194). An ambiguous value (ex: "1,234.56") falls back to
  // stripping non-digit/dot characters as before, which drops the comma and
  // lets the existing invalid-amount validation catch the resulting value.
  const localeNormalized = parseLocaleAmount(value);
  const source = localeNormalized ?? value;
  const cleaned = source.replace(/[^\d.]/g, "");
  const [whole = "", ...fractionRest] = cleaned.split(".");
  const fraction = fractionRest.join("").slice(0, decimals);
  return fractionRest.length > 0 ? `${whole}.${fraction}` : whole;
}

export default function BridgePage() {
  const searchParams = useSearchParams();
  const {
    isConnected,
    address,
    network,
    networkStatus,
    walletNetworkName,
    isNetworkSupported,
    isOnline,
    recentlyChangedNetwork,
    connect,
  } = useWallet();
  const { openHelp } = useHelp();
  // Locked transfers/claims call /locks routes that don't exist on the
  // backend yet, and claiming sent nothing proving the caller controls the
  // claimant account — hidden until both are resolved. (#672)
  const lockedTransfersEnabled = useFeatureFlag("locked_transfers");
  // The source is always Freighter's connected account, never free text.
  // Freighter signs with its active account regardless of what the transaction
  // names as its source, so any other value could only ever produce a
  // tx_bad_auth failure after the user had already approved the signature. (#287)
  const fromAddress = address ?? "";
  const notificationScope = address ? { address, network } : null;
  const [flowMode, setFlowMode] = useState<FlowMode>("single");
  const [toAddress, setToAddress] = useState("");
  const [rawAmount, setRawAmount] = useState("");
  const [asset, setAsset] = useState("XLM");
  const [fundingLinkNetwork, setFundingLinkNetwork] = useState<"TESTNET" | "PUBLIC" | null>(null);
  const [fundingLinkError, setFundingLinkError] = useState<string | null>(null);
  // Locking is an optional add-on to the same form, not a separate flow: the
  // address/amount/asset fields above are shared, and only the submit path
  // branches (createLock vs. bridgeViaContract). See src/lib/locks.ts and
  // src/lib/api.ts for why this is a placeholder interface. (#467)
  const [isLocked, setIsLocked] = useState(false);
  const [unlockAt, setUnlockAt] = useState("");
  const [lockResult, setLockResult] = useState<LockRecord | null>(null);
  const [step, setStep] = useState<Step>("form");
  const [txStatus, setTxStatus] = useState<TxStatus>("idle");
  const [txHash, setTxHash] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [sourceBalances, setSourceBalances] = useState<AccountBalances | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  // null covers both "no tiers configured" and "not loaded yet" — FeeTierDisplay
  // hides itself either way, so no separate loading state is needed. (#468)
  const [feeTierResult, setFeeTierResult] = useState<{ key: string; status: FeeTierStatus | null } | null>(null);
  const feeTierKey = `${address ?? ""}:${network}:${isNetworkSupported}`;
  const feeTierStatus = feeTierResult?.key === feeTierKey ? feeTierResult.status : null;
  // Fee estimate fetched from Horizon when the user moves to the review step.
  // Falls back to the static placeholder if the fetch fails. (#257)
  const FALLBACK_FEE = "~0.00001 XLM";
  const [estimatedFee, setEstimatedFee] = useState<string>(FALLBACK_FEE);
  const assetDecimals = ASSET_DECIMALS[asset] ?? 7;
  const amount = rawAmount ? normalizeAmountInput(rawAmount, assetDecimals) : rawAmount;
  // Simulation result fetched from /api/simulate before the signing step is
  // presented. `null` means no simulation has run for the current form values;
  // `simulating` covers the in-flight fetch. (#478)
  const [simulation, setSimulation] = useState<SimulationResult | null>(null);
  const [simulating, setSimulating] = useState(false);
  // Mainnet transactions wait for an explicit confirmation: once per session,
  // and again right after a network switch. (#480, #759)
  const {
    prompt: mainnetPrompt,
    request: confirmMainnetIfNeeded,
    answer: answerMainnetPrompt,
  } = useMainnetConfirmation(network, recentlyChangedNetwork);

  // Keyboard + screen-reader step transitions: focus the new step's heading and
  // announce the change. Implemented in useStepTransition. (#476)
  const { headingRef, announcement: stepAnnouncement } = useStepTransition(step);

  const validFrom = !fromAddress || isValidStellarAddress(fromAddress);
  // Debounce address/amount validation to avoid running StrKey CRC checks on
  // every keystroke — validation fires 300 ms after the user stops typing.
  const debouncedToAddress = useDebounce(toAddress, 300);
  const debouncedAmount = useDebounce(amount, 300);
  const validTo = !debouncedToAddress || (isValidStellarAddress(debouncedToAddress) && isCAddress(debouncedToAddress));
  const networkLabel = formatNetworkLabel(networkStatus, walletNetworkName);
  const validAmount = !debouncedAmount || isValidStellarAmount(debouncedAmount);

  // Balances are only meaningful for a connected wallet on a supported
  // network; anything cached from before a disconnect or a switch to an
  // unsupported network is hidden rather than shown as current. (#289)
  const activeBalances = isConnected && isNetworkSupported ? sourceBalances : null;

  // Balance available for the currently-selected asset. XLM lives in `total`;
  // other assets (e.g. USDC) come from the matching entry in `balances`.
  // Only the asset dropdown and the fetched balances should trigger this
  // lookup — memoized so typing in the address/amount fields on every
  // keystroke doesn't re-run the `.find()` over the balances list. (#366)
  const availableBalance = useMemo(
    () =>
      activeBalances === null
        ? null
        : asset === "XLM"
          ? activeBalances.total
          : (activeBalances.balances.find((b) => b.asset === asset)?.amount ?? "0"),
    [activeBalances, asset]
  );

  // Spendable balance leaves the XLM minimum reserve untouched; the reserve is
  // only held in XLM, so non-XLM assets can be sent down to zero.
  const spendableBalance = useMemo(
    () =>
      availableBalance === null
        ? null
        : asset === "XLM"
          ? Number(availableBalance) - Number(getAccountMinimumBalance(activeBalances ?? undefined))
          : Number(availableBalance),
    [activeBalances, availableBalance, asset]
  );

  const insufficientBalance =
    spendableBalance !== null &&
    amount !== "" &&
    !Number.isNaN(Number(amount)) &&
    Number(amount) > spendableBalance;

  // No Soroban transfer path is implemented yet, so no destination this form
  // accepts (validTo requires a C-address) can actually be bridged. See #284.
  // This blocks only the instant path — a locked transfer goes through the
  // timelock contract via the API instead of a classic payment, so it isn't
  // affected by the same limitation. (#467)
  const bridgingBlocked = Boolean(debouncedToAddress) && validTo && !isLocked;

  const unlockValidation = isLocked ? validateUnlockTime(unlockAt) : null;

  const canProceed =
    isConnected &&
    isNetworkSupported &&
    isOnline &&
    fromAddress &&
    toAddress &&
    amount &&
    validFrom &&
    validTo &&
    !insufficientBalance &&
    !bridgingBlocked &&
    !networkMismatch &&
    (!isLocked || unlockValidation?.ok === true) &&
    debouncedToAddress === toAddress &&
    debouncedAmount === amount &&
    !simulating &&
    txStatus === "idle";

  // Balances follow the connected account: no manual "use connected wallet"
  // step, and a network switch re-reads them against the right chain. A slow
  // response for the previous account/network must not overwrite fresh data.
  useEffect(() => {
    if (!address || !isNetworkSupported) return;
    let cancelled = false;
    getAccountBalances(address, network)
      .then((result) => {
        if (!cancelled) {
          setSourceBalances(result);
          setBalanceError(null);
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setSourceBalances(null);
        setBalanceError(toSafeErrorMessage(e, "Couldn't load your balance. Please try again."));
      });
    return () => {
      cancelled = true;
    };
  }, [address, network, isNetworkSupported]);

  // Fee tier preview follows the connected account the same way balances do.
  // getFeeTierPreview never throws (it resolves null on any failure), so
  // there's nothing to catch here — a failed fetch degrades to the same
  // "hide the tier display" state as tiers genuinely not being configured. (#468)
  useEffect(() => {
    if (!address || !isNetworkSupported) {
      return;
    }
    let cancelled = false;
    getFeeTierPreview(address, network).then((result) => {
      if (!cancelled) setFeeTierResult({ key: feeTierKey, status: result });
    });
    return () => {
      cancelled = true;
    };
  }, [address, network, isNetworkSupported, feeTierKey]);

  // Restore the sessionStorage snapshot after hydration (never in the
  // useState initialisers, which would break SSR/hydration parity), then let
  // funding-link params override it. Runs once on mount. (#1012)
  useEffect(() => {
    const persisted = readPersistedFormState();
    if (persisted) {
      setToAddress(persisted.toAddress);
      setRawAmount(persisted.amount);
      setAsset(persisted.asset);
      setStep(persisted.step);
    }
    // Parse funding-link query params (target, amount, asset, network) and pre-fill the form.
    // If the wallet is on a different network than the link specifies, store the mismatch
    // so we can warn the user. (#895) Funding-link params win over the snapshot.
    if (hasFundingLinkParams(searchParams)) {
      const result = parseFundingLink(searchParams);
      if (result.ok) {
        setFundingLinkError(null);
        setToAddress(result.params.target);
        if (result.params.amount) setRawAmount(result.params.amount);
        if (result.params.asset) setAsset(result.params.asset);
        setFundingLinkNetwork(result.params.network);
      } else {
        // A malformed link must not be dropped silently. (#1014)
        setFundingLinkError(result.message);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mirror the in-progress form into sessionStorage so a mobile wallet
  // hand-off (app switch / tab reload) doesn't lose it. Only "form" and
  // "review" are persisted. (#487, #1012)
  useEffect(() => {
    if (step !== "form" && step !== "review") return;
    writePersistedFormState({ toAddress, amount: rawAmount, asset, step });
  }, [toAddress, rawAmount, asset, step]);

  // A disconnected wallet has no in-progress hand-off to resume. (#1012)
  useEffect(() => {
    if (!isConnected) clearPersistedFormState();
  }, [isConnected]);

  // Block proceeding if the wallet is on a different network than the funding
  // link specified — the target address is only valid on the link's network. (#1014)
  const networkMismatch = Boolean(fundingLinkNetwork && fundingLinkNetwork !== network);

  const handleSubmit = async () => {
    // Guard against double clicks: a second submit while the simulation is in
    // flight would fire a duplicate /api/simulate request. (#1011)
    if (simulating || !canProceed) return;
    setTxError(null);
    setSimulation(null);
    setSimulating(true);
    // Fetch a fresh fee estimate in the background; if it fails the
    // fallback value already set in state is shown instead. (#257)
    getEstimatedFeeXLM(network).then((fee) => setEstimatedFee(fee)).catch(() => {
      // getEstimatedFeeXLM never throws (it falls back internally), but
      // guard here for defence in depth.
      setEstimatedFee(FALLBACK_FEE);
    });
    // Simulate before presenting the signing step: the review screen shows
    // the predicted fee, net amount, recipient, and any specific failure
    // reason instead of asking the user to sign blind. The endpoint always
    // resolves; if it can't run (offline / unreachable), the review screen
    // degrades to the static fee estimate and lets the user continue. (#478)
    try {
      const response = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceAddress: fromAddress,
          destinationAddress: toAddress,
          amount,
          assetCode: asset,
          network,
        }),
      });
      if (response.ok) {
        setSimulation((await response.json()) as SimulationResult);
      } else {
        setSimulation({
          ok: false,
          reason: "simulation_unavailable",
          message: "The transaction couldn't be simulated right now. Review the details and try again.",
        });
      }
    } catch {
      setSimulation({
        ok: false,
        reason: "simulation_unavailable",
        message: "The transaction couldn't be simulated right now. Review the details and try again.",
      });
    } finally {
      setSimulating(false);
      setStep("review");
    }
  };

  const performConfirm = async () => {
    if (!fromAddress || !toAddress || !amount) return;
    // Never build against a network the app only guessed at. (#289)
    if (!isNetworkSupported) {
      setTxError(
        networkStatus === "UNSUPPORTED"
          ? `Your wallet is on ${networkLabel}. Switch to Testnet or Mainnet to use the bridge.`
          : "Your wallet's network couldn't be read. Unlock the extension and reload before submitting."
      );
      setTxStatus("error");
      return;
    }
    if (isLocked) {
      if (!unlockValidation || !unlockValidation.ok) return;
      setTxStatus("submitting");
      setTxError(null);
      try {
        const lock = await createLock({
          from: fromAddress,
          recipient: toAddress,
          amount,
          asset,
          unlockTime: unlockValidation.unlockTime,
          network,
        });
        setLockResult(lock);
        setTxStatus("success");
        setStep("confirm");
      } catch (e: unknown) {
        setTxError(toSafeErrorMessage(e, "Lock creation failed. Please try again."));
        setTxStatus("error");
      }
      return;
    }

    setTxStatus("signing");
    setTxError(null);

    try {
      const result = await bridgeViaContract(
        fromAddress,
        toAddress,
        amount,
        asset,
        network,
        (phase) => setTxStatus(phase)
      );
      setTxHash(result.hash);
      // Record the submitted hash so the error boundary can link back to it
      // if the page crashes before the user leaves the confirm screen. (#868)
      setInFlightTransaction({
        hash: result.hash,
        network,
        from: fromAddress,
        to: toAddress,
        amount,
        asset,
      });
      setTxStatus("success");
      setStep("confirm");
      // Record the outcome in the notification centre so the result survives
      // navigation away from the review/confirm screen. (#477)
      // Scoped to this wallet+network (#694) so the navbar's notification
      // centre, which reads the same scope, shows it (#844).
      addNotification(
        {
          kind: "transaction",
          title: "Transaction submitted",
          message: `${amount} ${asset} to ${toAddress.slice(0, 8)}…${toAddress.slice(-6)}`,
          href: getExplorerUrl(network, "tx", result.hash),
        },
        notificationScope
      );
    } catch (e: unknown) {
      const message = toSafeErrorMessage(e, "Transaction failed. Please try again.");
      setTxError(message);
      setTxStatus("error");
      setStep("confirm");
      addNotification(
        {
          kind: "failure",
          title: "Transaction failed",
          message: `${message.slice(0, 120)}${message.length > 120 ? "…" : ""}`,
          href: "/bridge",
        },
        notificationScope
      );
    }
  };

  const handleConfirm = async () => {
    if (!fromAddress || !toAddress || !amount) return;
    // Never build against a network the app only guessed at. (#289)
    if (!isNetworkSupported) {
      setTxError(
        networkStatus === "UNSUPPORTED"
          ? `Your wallet is on ${networkLabel}. Switch to Testnet or Mainnet to use the bridge.`
          : "Your wallet's network couldn't be read. Unlock the extension and reload before submitting."
      );
      setTxStatus("error");
      return;
    }
    // Real funds are at stake on mainnet: confirm once per session, and again
    // right after a network switch, which may have been a mistake. (#480, #759)
    if (!(await confirmMainnetIfNeeded())) return;
    await performConfirm();
  };

  const handleReset = () => {
    setStep("form");
    setTxStatus("idle");
    setTxHash(null);
    setTxError(null);
    setLockResult(null);
    clearInFlightTransaction();
  };

  // Batch funding invokes the contract's batch_fund_c_address, which moves
  // the connected wallet's funds and therefore needs the wallet's signature
  // — the backend prepares the unsigned transaction, the wallet signs it,
  // and only the signed XDR is submitted. (#465, #671)
  const handleBatchSubmit = async (recipients: { address: string; amount: string }[]) => {
    if (!isNetworkSupported) {
      throw new Error(
        networkStatus === "UNSUPPORTED"
          ? `Your wallet is on ${networkLabel}. Switch to Testnet or Mainnet to use the bridge.`
          : "Your wallet's network couldn't be read. Unlock the extension and reload before submitting."
      );
    }
    if (!(await confirmMainnetIfNeeded())) {
      throw new Error("Mainnet transaction cancelled. Nothing was sent.");
    }
    await assertActiveAccountMatches(fromAddress);
    const { xdr } = await prepareBatchFunding(fromAddress, recipients, network);
    const signedXdr = await signPreparedTransaction(xdr, network, fromAddress);
    const response = await submitSignedBatchFunding(signedXdr, network);
    return response.results;
  };

  const batchDisabled = !isConnected || !isNetworkSupported || !isOnline;

  // Announcements for screen readers, derived from the existing status state.
  // The visible UI copy is unchanged; these strings follow exactly the wording
  // requested in #224 and the same sense as the visible button/screen copy.
  // Two permanently-mounted regions avoid the "some AT cache the politeness
  // value on first registration" pitfall — whichever isn't active is simply
  // left as the empty string so only one ever has content.
  const isTxError = txStatus === "error";
  const politeAnnouncement =
    txStatus === "signing"
      ? "Signing transaction."
      : txStatus === "submitting"
        ? "Submitting transaction."
        : txStatus === "success"
          ? "Transaction submitted successfully."
          : "";
  const assertiveAnnouncement = isTxError
    ? `Transaction failed. ${txError ?? "An unexpected error occurred."}`
    : "";

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">G → C Bridge</h1>
        <p className="text-[var(--text-muted)]">
          Fund a Soroban smart account (C-address) from an existing Stellar G-address.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          <div className="card p-4 sm:p-6">
            <LiveRegion message={politeAnnouncement} />
            <LiveRegion politeness="assertive" message={assertiveAnnouncement} />
            <LiveRegion message={stepAnnouncement} />

            {mainnetPrompt && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                onKeyDown={(e) => {
                  if (e.key === "Escape") answerMainnetPrompt(false);
                }}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="mainnet-confirm-title"
                  aria-describedby="mainnet-confirm-body"
                  className="w-full max-w-md rounded-xl border border-[var(--warning)]/30 bg-[var(--surface)] p-6 shadow-lg"
                >
                  <div role="alert" className="flex items-start gap-3 mb-6">
                    <AlertCircle className="w-5 h-5 text-[var(--warning)] flex-shrink-0 mt-0.5" />
                    <div>
                      <h2 id="mainnet-confirm-title" className="text-base font-semibold">
                        {MAINNET_CONFIRMATION_MESSAGES[mainnetPrompt].title}
                      </h2>
                      <p id="mainnet-confirm-body" className="text-sm text-[var(--text-muted)] mt-1">
                        {MAINNET_CONFIRMATION_MESSAGES[mainnetPrompt].body}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      autoFocus
                      onClick={() => answerMainnetPrompt(false)}
                      className="flex-1 px-4 py-2 min-h-[44px] rounded-xl border border-[var(--border)] font-medium hover:bg-[var(--surface-2)] transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => answerMainnetPrompt(true)}
                      className="flex-1 px-4 py-2 min-h-[44px] rounded-xl bg-[var(--warning)] text-black font-medium hover:bg-[var(--warning)]/90 transition-colors"
                    >
                      Continue on Mainnet
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div
              role="tablist"
              aria-label="Funding mode"
              className="flex gap-1 p-1 mb-6 rounded-lg bg-[var(--surface-2)] w-fit"
              onKeyDown={(e) => {
                const tabs = (e.currentTarget as HTMLElement).querySelectorAll('[role="tab"]');
                const currentIndex = Array.from(tabs).findIndex((tab) => tab === e.currentTarget.activeElement);
                if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                  e.preventDefault();
                  const nextTab = tabs[(currentIndex + 1) % tabs.length] as HTMLButtonElement;
                  nextTab.focus();
                  nextTab.click();
                } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const prevTab = tabs[(currentIndex - 1 + tabs.length) % tabs.length] as HTMLButtonElement;
                  prevTab.focus();
                  prevTab.click();
                }
              }}
            >
              <button
                type="button"
                role="tab"
                id="tab-single"
                aria-selected={flowMode === "single"}
                aria-controls="panel-single"
                tabIndex={flowMode === "single" ? 0 : -1}
                data-testid="flow-mode-single"
                onClick={() => setFlowMode("single")}
                disabled={txStatus === "signing" || txStatus === "submitting"}
                className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors disabled:opacity-50 ${
                  flowMode === "single" ? "bg-[var(--primary)] text-white" : "text-[var(--text-muted)]"
                }`}
              >
                Single Recipient
              </button>
              <button
                type="button"
                role="tab"
                id="tab-batch"
                aria-selected={flowMode === "batch"}
                aria-controls="panel-batch"
                tabIndex={flowMode === "batch" ? 0 : -1}
                data-testid="flow-mode-batch"
                onClick={() => setFlowMode("batch")}
                disabled={txStatus === "signing" || txStatus === "submitting"}
                className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors disabled:opacity-50 ${
                  flowMode === "batch" ? "bg-[var(--primary)] text-white" : "text-[var(--text-muted)]"
                }`}
              >
                Batch (CSV)
              </button>
            </div>

            {flowMode === "batch" && (
              <div id="panel-batch" role="tabpanel" aria-labelledby="tab-batch" className="space-y-6">
                <h2 className="text-xl font-semibold mb-4">Batch Fund C-Addresses</h2>

                {!isOnline && (
                  <div className="p-4 rounded-lg bg-[var(--error)]/10 border border-[var(--error)]/20 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-[var(--error)] flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-[var(--text-muted)]">
                      You&apos;re offline, so the batch can&apos;t submit right now.
                    </p>
                  </div>
                )}
                {isConnected && !isNetworkSupported && (
                  <div className="p-4 rounded-lg bg-[var(--error)]/10 border border-[var(--error)]/20 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-[var(--error)] flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-[var(--text-muted)]">
                      {networkStatus === "UNSUPPORTED"
                        ? `Your wallet is on ${networkLabel}. Switch to Testnet or Mainnet to use the bridge.`
                        : "Your wallet's network couldn't be read. Unlock the extension and reload."}
                    </p>
                  </div>
                )}
                {!isConnected && (
                  <div className="p-4 rounded-lg bg-[var(--surface-2)] border border-dashed border-[var(--border)]">
                    <p className="text-xs text-[var(--text-muted)]">
                      Connect your wallet to choose the source account before submitting a batch.
                    </p>
                  </div>
                )}

                <BatchFundingForm
                  onSubmit={handleBatchSubmit}
                  estimateFee={() => getEstimatedFeeXLM(network)}
                  disabled={batchDisabled}
                />
              </div>
            )}

            {flowMode === "single" && (
              <div id="panel-single" role="tabpanel" aria-labelledby="tab-single">
            {step === "form" && (
              <div className="space-y-6">
                <h2
                  id="step-form-heading"
                  ref={headingRef}
                  tabIndex={-1}
                  className="text-xl font-semibold mb-4 focus:outline-none"
                >
                  Enter Bridge Details
                </h2>

                {!isOnline && (
                  <div className="p-4 rounded-lg bg-[var(--error)]/10 border border-[var(--error)]/20 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-[var(--error)] flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-[var(--text-muted)]">
                      You&apos;re offline, so the bridge can&apos;t submit right now.
                      Your details are kept; reconnect to send the transaction.
                    </p>
                  </div>
                )}
                {isConnected && !isNetworkSupported && (
                  <div className="p-4 rounded-lg bg-[var(--error)]/10 border border-[var(--error)]/20 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-[var(--error)] flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-medium text-[var(--error)]">
                        {networkStatus === "UNSUPPORTED"
                          ? `Your wallet is on ${networkLabel}`
                          : "Your wallet's network couldn't be read"}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] mt-1">
                        {networkStatus === "UNSUPPORTED"
                          ? "Switch to Testnet or Mainnet in your wallet to use the bridge. Balances and transactions are blocked until then, because the app can't tell which chain to use."
                          : "Unlock your wallet and reload the page. Nothing is submitted while the network is unknown — assuming Testnet would build transactions for the wrong chain."}
                      </p>
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="from-address" className="block text-sm font-medium mb-2">
                    From (connected wallet)
                  </label>
                  {isConnected ? (
                    <>
                      <div className="relative">
                        <Wallet className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
                        <input
                          id="from-address"
                          type="text"
                          value={fromAddress}
                          readOnly
                          aria-describedby="from-address-help"
                          className="w-full pl-10 pr-4 py-3 min-h-[44px] rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-sm font-mono text-[var(--text-muted)] cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2"
                        />
                      </div>
                      <p id="from-address-help" className="text-xs text-[var(--text-muted)] mt-1">
                        Your wallet signs with its active account, so the source must be the connected
                        wallet. To send from a different account, switch accounts in your wallet.
                      </p>
                    </>
                  ) : (
                    <div className="p-4 rounded-lg bg-[var(--surface-2)] border border-dashed border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-[var(--text-muted)]">
                        Connect your wallet to choose the source account.
                      </p>
                      <button
                        onClick={connect}
                        className="flex-shrink-0 inline-flex items-center justify-center gap-2 px-3 py-2 min-h-[44px] w-full sm:w-auto rounded-lg bg-[var(--primary)] text-white text-xs font-medium hover:bg-[var(--primary)]/90 transition-colors"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Connect Wallet
                      </button>
                    </div>
                  )}
                  {!validFrom && fromAddress && (
                    <p className="text-xs text-[var(--error)] mt-1">Invalid Stellar address</p>
                  )}
                  {availableBalance !== null && (
                    <p className="text-xs text-[var(--text-muted)] mt-1">
                      Balance: {parseFloat(availableBalance).toFixed(7)} {asset}
                    </p>
                  )}
                  {balanceError && isConnected && isNetworkSupported && (
                    <p className="text-xs text-[var(--error)] mt-1" role="alert">
                      {balanceError}
                    </p>
                  )}
                  {fundingLinkError && (
                    <p className="text-xs text-[var(--error)] mt-1" role="alert">
                      This funding link couldn&apos;t be read: {fundingLinkError}
                    </p>
                  )}
                  {networkMismatch && isConnected && (

                    <p className="text-xs text-[var(--warning)] mt-1" role="alert">
                      ⚠️ This funding link is for {fundingLinkNetwork}. Your wallet is on {network}. Ensure the address and amounts are correct before sending.
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-center">
                  <div className="w-10 h-10 rounded-full bg-[var(--primary)]/10 flex items-center justify-center">
                    <ArrowRightLeft className="w-5 h-5 text-[var(--primary-light)]" />
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <label htmlFor="to-address" className="block text-sm font-medium">To (C-address)</label>
                    <button
                      type="button"
                      onClick={openHelp}
                      className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors"
                      aria-label="Learn about C-addresses"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="relative">
                    <Send className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
                    <input
                      id="to-address"
                      type="text"
                      value={toAddress}
                      onChange={(e) => setToAddress(e.target.value)}
                      placeholder="CABC...DEF"
                      aria-invalid={!validTo && !!toAddress}
                      aria-describedby={!validTo && toAddress ? "to-address-error" : undefined}
                        className="w-full pl-10 pr-4 py-3 min-h-[44px] rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-sm font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus:border-[var(--primary)] transition-colors"
                        disabled={txStatus !== "idle"}
                    />
                  </div>
                  {!validTo && toAddress && (
                    <p id="to-address-error" className="text-xs text-[var(--error)] mt-1" role="alert">
                      Invalid C-address (must start with C and be 56 characters)
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="bridge-amount" className="block text-sm font-medium mb-2">Amount</label>
                  {/* Stacks below `sm` so the asset select gets a full-width, comfortably
                      tappable target instead of being squeezed next to the amount field. (#487) */}
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <input
                        id="bridge-amount"
                        type="text"
                        // Numeric amounts need the decimal point too (Stellar amounts allow
                        // up to 7 decimal places), so `inputMode="decimal"` — not "numeric" —
                        // brings up a digit keyboard that still has a "." key. The `pattern`
                        // is kept as a fallback hint for browsers that key off it instead. (#487)
                        inputMode="decimal"
                        pattern="[0-9]*\.?[0-9]*"
                        value={amount}
                        onChange={(e) => setRawAmount(normalizeAmountInput(e.target.value, assetDecimals))}
                        placeholder="0.00"
                        aria-invalid={(!validAmount && !!amount) || insufficientBalance}
                        aria-describedby={
                          (!validAmount && debouncedAmount) ? "amount-format-error" :
                          insufficientBalance ? "amount-balance-error" : undefined
                        }
                        className="w-full px-4 py-3 min-h-[44px] rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus:border-[var(--primary)] transition-colors"
                        disabled={txStatus !== "idle"}
                      />
                      {spendableBalance !== null && spendableBalance > 0 && txStatus === "idle" && (
                        <button
                          type="button"
                          onClick={() => setRawAmount(Math.max(spendableBalance, 0).toFixed(7))}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1.5 min-h-[36px] rounded text-xs font-semibold bg-[var(--primary)]/10 text-[var(--primary-light)] hover:bg-[var(--primary)]/20 transition-colors"
                          aria-label="Fill maximum available balance"
                        >
                          Max
                        </button>
                      )}
                    </div>
                    <select
                      value={asset}
                      onChange={(e) => setAsset(e.target.value)}
                      aria-label="Asset to send"
                      className="px-4 py-3 min-h-[44px] w-full sm:w-auto rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus:border-[var(--primary)] transition-colors"
                      disabled={txStatus !== "idle"}
                    >
                      <option>XLM</option>
                      <option>USDC</option>
                    </select>
                  </div>
                  {!validAmount && debouncedAmount && (
                    <p id="amount-format-error" className="text-xs text-[var(--error)] mt-1" role="alert">
                      Invalid amount. Enter a positive number with up to 7 decimal places (e.g. &quot;10&quot; or &quot;0.5&quot;).
                    </p>
                  )}
                  {insufficientBalance && (
                    <p id="amount-balance-error" className="text-xs text-[var(--error)] mt-1" role="alert">
                      Insufficient balance. Available:{" "}
                      {spendableBalance !== null ? Math.max(spendableBalance, 0).toFixed(7) : "0.00"} {asset}
                      {asset === "XLM" ? " (after minimum reserve)" : ""}
                    </p>
                  )}
                </div>

                {lockedTransfersEnabled && (
                  <div className="p-4 rounded-lg bg-[var(--surface-2)] border border-[var(--border)]">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isLocked}
                        onChange={(e) => setIsLocked(e.target.checked)}
                        disabled={txStatus !== "idle"}
                        data-testid="lock-toggle"
                        className="w-4 h-4 rounded border-[var(--border)] accent-[var(--primary)]"
                      />
                      <span className="text-sm font-medium inline-flex items-center gap-1.5">
                        <LockIcon className="w-3.5 h-3.5" />
                        Lock until a future date
                      </span>
                    </label>
                    <p className="text-xs text-[var(--text-muted)] mt-1 ml-7">
                      Optional — instead of sending instantly, the recipient can claim this once the
                      unlock time passes. Manage incoming locks from the Dashboard.
                    </p>
                    {isLocked && (
                      <div className="mt-3 ml-7">
                        <label htmlFor="unlock-at" className="block text-xs text-[var(--text-muted)] mb-1">
                          Unlock date &amp; time
                        </label>
                        <input
                          id="unlock-at"
                          type="datetime-local"
                          value={unlockAt}
                          onChange={(e) => setUnlockAt(e.target.value)}
                          disabled={txStatus !== "idle"}
                          aria-invalid={!!unlockAt && unlockValidation?.ok === false}
                          aria-describedby={unlockAt && unlockValidation?.ok === false ? "unlock-at-error" : undefined}
                          className="w-full sm:w-auto px-4 py-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus:border-[var(--primary)] transition-colors"
                        />
                        {unlockAt && unlockValidation?.ok === false && (
                          <p id="unlock-at-error" className="text-xs text-[var(--error)] mt-1" role="alert">
                            {unlockValidation.error}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Also shown on the form step, not only on review: while #284
                    blocks instant bridging, review is unreachable for every
                    valid C-address, so the tier and discounted quote would
                    otherwise never be seen. The quote only appears once the
                    amount is valid. (#468, #655) */}
                <FeeTierDisplay
                  status={feeTierStatus}
                  amount={
                    debouncedAmount && isValidStellarAmount(debouncedAmount)
                      ? Number(debouncedAmount)
                      : undefined
                  }
                  asset={asset}
                />

                {!isLocked && bridgingBlocked && (
                  <div className="p-4 rounded-lg bg-[var(--error)]/10 border border-[var(--error)]/20 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-[var(--error)] flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-[var(--text-muted)]">{BRIDGING_UNAVAILABLE_MESSAGE}</p>
                  </div>
                )}

                <button
                  onClick={handleSubmit}
                  disabled={!canProceed}
                  aria-disabled={!canProceed}
                  title={!isOnline ? "Reconnect to the network to continue" : undefined}
                  className="w-full flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-[var(--primary)] text-white font-medium hover:bg-[var(--primary)]/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-light)]"
                >
                  {simulating ? (
                    <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {simulating
                    ? "Simulating…"
                    : isLocked
                      ? "Review Locked Transfer"
                      : "Review Bridge Transaction"}
                </button>
              </div>
            )}

            {step === "review" && (
              <div className="space-y-6">
                <h2
                  id="step-review-heading"
                  ref={headingRef}
                  tabIndex={-1}
                  className="font-semibold text-lg focus:outline-none"
                >
                  {isLocked ? "Review Locked Transfer" : "Review Transaction"}
                </h2>

                {/* Rows stack label-over-value below `sm` — a 56-character address held
                    to one line next to a label would either overflow the card or get
                    squeezed unreadably small on a phone-width screen. (#487) */}
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 p-4 rounded-lg bg-[var(--surface-2)]">
                    <span className="text-sm text-[var(--text-muted)]">From</span>
                    <span className="text-sm font-mono break-all">{fromAddress}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 p-4 rounded-lg bg-[var(--surface-2)]">
                    <span className="text-sm text-[var(--text-muted)]">To</span>
                    <span className="text-sm font-mono break-all">{toAddress}</span>
                  </div>
                  <div className="flex justify-between items-center p-4 rounded-lg bg-[var(--surface-2)]">
                    <span className="text-sm text-[var(--text-muted)]">Amount</span>
                    <span className="text-sm font-semibold">{amount} {asset}</span>
                  </div>
                  {isLocked && unlockValidation?.ok && (
                    <div className="flex justify-between items-center p-4 rounded-lg bg-[var(--surface-2)]">
                      <span className="text-sm text-[var(--text-muted)]">Unlocks</span>
                      <span className="text-sm">{new Date(unlockValidation.unlockTime).toLocaleString()}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center p-4 rounded-lg bg-[var(--surface-2)]">
                    <span className="text-sm text-[var(--text-muted)]">Network</span>
                    <span className="text-sm">{networkLabel}</span>
                  </div>
                  <div className="flex justify-between items-center p-4 rounded-lg bg-[var(--surface-2)]">
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-[var(--text-muted)]">Fee</span>
                      <button
                        type="button"
                        onClick={openHelp}
                        className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors"
                        aria-label="Learn about fees"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="text-sm">{estimatedFee}</span>
                  </div>
                </div>

                <FeeTierDisplay status={feeTierStatus} amount={Number(amount)} asset={asset} />

                {/* Simulation result from /api/simulate. A real predicted
                    failure blocks signing; "simulation_unavailable" only warns
                    and keeps Confirm enabled. (#1013) */}
                {simulating && (
                  <div className="p-4 rounded-lg bg-[var(--surface-2)] flex items-center gap-3">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--text-muted)] flex-shrink-0" />
                    <p className="text-sm text-[var(--text-muted)]">Simulating transaction…</p>
                  </div>
                )}

                {!simulating && simulation?.ok === true && (
                  <div className="p-4 rounded-lg bg-[var(--surface-2)] space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-[var(--text-muted)]">Predicted fee</span>
                      <span className="text-sm font-semibold">{simulation.feeXlm} XLM</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-[var(--text-muted)]">Net amount</span>
                      <span className="text-sm font-semibold">{simulation.netXlm} XLM</span>
                    </div>
                  </div>
                )}

                {!simulating && simulation?.ok === false && simulation.reason === "simulation_unavailable" && (
                  <div role="alert" className="p-4 rounded-lg bg-[var(--warning)]/10 border border-[var(--warning)]/20 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-[var(--warning)] flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-medium text-[var(--warning)]">Simulation unavailable</p>
                      <p className="text-xs text-[var(--text-muted)] mt-1">
                        {simulation.message ?? "The transaction couldn't be simulated right now. Review the details and try again."}
                      </p>
                    </div>
                  </div>
                )}

                {!simulating && simulation?.ok === false && simulation.reason !== "simulation_unavailable" && (
                  <div role="alert" className="p-4 rounded-lg bg-[var(--error)]/10 border border-[var(--error)]/20 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-[var(--error)] flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-medium text-[var(--error)]">Simulation failed</p>
                      <p className="text-xs text-[var(--text-muted)] mt-1">
                        {simulation.message ?? "This transaction is predicted to fail."}
                      </p>
                    </div>
                  </div>
                )}

                {txError && (
                  <div className="p-4 rounded-lg bg-[var(--error)]/10 border border-[var(--error)]/20 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-[var(--error)] flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-medium text-[var(--error)]">Transaction Failed</p>
                      <p className="text-xs text-[var(--text-muted)] mt-1">{txError}</p>
                    </div>
                  </div>
                )}

                <div className="flex gap-3">
                  <button
                    onClick={handleReset}
                    disabled={txStatus === "signing" || txStatus === "submitting"}
                    className="flex-1 px-6 py-3 min-h-[44px] rounded-xl border border-[var(--border)] text-[var(--foreground)] font-medium hover:bg-[var(--surface-2)] transition-colors disabled:opacity-50"
                  >
                    Edit
                  </button>
                  <button
                    onClick={handleConfirm}
                    disabled={
                      txStatus === "signing" ||
                      txStatus === "submitting" ||
                      mainnetPrompt !== null ||
                      !isOnline ||
                      (simulation !== null && !simulation.ok)
                    }
                    title={
                      simulation !== null && !simulation.ok
                        ? "Fix the issue shown by the simulation before signing"
                        : undefined
                    }
                    className="flex-1 flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[var(--primary)] text-white font-medium hover:bg-[var(--primary)]/90 transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-light)]"
                  >
                    {txStatus === "signing" || txStatus === "submitting" ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" />
                        {txStatus === "signing" ? "Signing..." : isLocked ? "Locking..." : "Submitting..."}
                      </>
                    ) : isLocked ? (
                      <>
                        <LockIcon className="w-4 h-4" />
                        Confirm & Lock
                      </>
                    ) : (
                      <>
                        <ArrowRight className="w-4 h-4" />
                        Confirm & Sign
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {step === "confirm" && txStatus === "success" && isLocked && lockResult && (
              <div className="text-center py-12">
                <div className="w-16 h-16 rounded-full bg-[var(--success)]/10 flex items-center justify-center mx-auto mb-4">
                  <LockIcon className="w-8 h-8 text-[var(--success)]" />
                </div>
                <h2
                  id="step-confirm-heading"
                  ref={headingRef}
                  tabIndex={-1}
                  className="text-lg font-semibold mb-2 focus:outline-none"
                >
                  Transfer Locked
                </h2>
                <p className="text-sm text-[var(--text-muted)] mb-6">
                  {lockResult.amount} {lockResult.asset} is locked for {toAddress}. It unlocks{" "}
                  {new Date(lockResult.unlockTime).toLocaleString()}, after which the recipient can
                  claim it from their Dashboard.
                </p>
                <div className="mt-4">
                  <button
                    onClick={handleReset}
                    className="px-6 py-3 rounded-xl bg-[var(--primary)] text-white font-medium hover:bg-[var(--primary)]/90 transition-colors"
                  >
                    New Bridge Transaction
                  </button>
                </div>
              </div>
            )}

            {step === "confirm" && txStatus === "success" && !isLocked && (
              <div className="text-center py-12">
                <div className="w-16 h-16 rounded-full bg-[var(--success)]/10 flex items-center justify-center mx-auto mb-4">
                  <Check className="w-8 h-8 text-[var(--success)]" />
                </div>
                <h2
                  id="step-confirm-heading"
                  ref={headingRef}
                  tabIndex={-1}
                  className="text-lg font-semibold mb-2 focus:outline-none"
                >
                  Transaction Submitted
                </h2>
                <p className="text-sm text-[var(--text-muted)] mb-4">
                  Your bridge transaction has been submitted to the network.
                </p>
                {txHash && (
                  <a
                    href={getExplorerUrl(network, "tx", txHash)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm text-[var(--primary-light)] hover:underline mb-6"
                  >
                    <ExternalLink className="w-3 h-3" />
                    View on Stellar Expert
                  </a>
                )}
                <div className="mt-4">
                  <button
                    onClick={handleReset}
                    className="px-6 py-3 min-h-[44px] rounded-xl bg-[var(--primary)] text-white font-medium hover:bg-[var(--primary)]/90 transition-colors"
                  >
                    New Bridge Transaction
                  </button>
                </div>
              </div>
            )}

            {step === "confirm" && txStatus === "error" && (
              <div className="text-center py-12">
                <div className="w-16 h-16 rounded-full bg-[var(--error)]/10 flex items-center justify-center mx-auto mb-4">
                  <AlertCircle className="w-8 h-8 text-[var(--error)]" />
                </div>
                <h2
                  id="step-confirm-error-heading"
                  ref={headingRef}
                  tabIndex={-1}
                  className="text-lg font-semibold mb-2 focus:outline-none"
                >
                  Transaction Failed
                </h2>
                <p className="text-sm text-[var(--text-muted)] mb-6">{txError || "An unexpected error occurred"}</p>
                <button
                  onClick={() => { setStep("review"); setTxStatus("idle"); setTxError(null); }}
                  className="px-6 py-3 min-h-[44px] rounded-xl bg-[var(--primary)] text-white font-medium hover:bg-[var(--primary)]/90 transition-colors"
                >
                  Try Again
                </button>
              </div>
            )}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <h3 className="font-semibold mb-3">About G → C Bridging</h3>
            <ul className="space-y-3 text-sm text-[var(--text-muted)]">
              <li className="flex gap-2">
                <AlertCircle className="w-4 h-4 text-[var(--error)] flex-shrink-0 mt-0.5" />
                <span>Not yet available — the Soroban contract-transfer step hasn&apos;t shipped (issue #284)</span>
              </li>
              <li className="flex gap-2">
                <Check className="w-4 h-4 text-[var(--success)] flex-shrink-0 mt-0.5" />
                <span>Will support XLM or USDC from any G-address once live</span>
              </li>
              <li className="flex gap-2">
                <Check className="w-4 h-4 text-[var(--success)] flex-shrink-0 mt-0.5" />
                <span>Low network fees via Stellar network</span>
              </li>
            </ul>
          </div>

          <div className="card p-5">
            <h3 className="font-semibold mb-3">Quick Info</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Network</span>
                <span className="font-mono text-xs">{isConnected ? networkStatus : network}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Bridge Contract</span>
                <span className="font-mono text-xs">v0.1.0</span>
              </div>
            </div>
          </div>

          {!isConnected && (
            <button
              onClick={connect}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-xl border border-[var(--primary)]/30 text-[var(--primary-light)] font-medium hover:bg-[var(--primary)]/5 transition-colors text-sm"
            >
              <Wallet className="w-4 h-4" />
              Connect Wallet
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
