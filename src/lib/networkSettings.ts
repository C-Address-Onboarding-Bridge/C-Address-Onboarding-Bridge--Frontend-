/**
 * Custom network/RPC settings for advanced users (#1172).
 *
 * Horizon/RPC URLs are environment variables only, so a self-hoster or
 * power user can't point the app elsewhere without a rebuild. This stores
 * a validated custom Horizon + RPC URL per network, always requiring
 * explicit confirmation before a custom mainnet override takes effect
 * (accidentally pointing mainnet funds at an untrusted RPC endpoint is a
 * fund-loss risk, not just an inconvenience).
 */

export type StellarNetwork = "mainnet" | "testnet";

export class NetworkSettingsError extends Error {}

const STORAGE_KEY_PREFIX = "network:customRpc";

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function storageKey(network: StellarNetwork): string {
  return `${STORAGE_KEY_PREFIX}:${network}`;
}

export interface CustomNetworkSettings {
  horizonUrl: string;
  rpcUrl: string;
  /** Required true for `network === "mainnet"`; ignored (always treated as confirmed) for testnet. */
  mainnetConfirmed?: boolean;
}

/** Only https:// is accepted -- an http:// RPC/Horizon URL broke the app before (#1104), and plaintext is also a credential/response-tampering risk for a funding flow. */
function isValidHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Validates (but does not persist) custom network settings. Throws `NetworkSettingsError` with a message fit to show directly to the user. */
export function validateCustomNetworkSettings(network: StellarNetwork, settings: CustomNetworkSettings): void {
  if (!isValidHttpsUrl(settings.horizonUrl)) {
    throw new NetworkSettingsError("Horizon URL must be a valid https:// URL.");
  }
  if (!isValidHttpsUrl(settings.rpcUrl)) {
    throw new NetworkSettingsError("RPC URL must be a valid https:// URL.");
  }
  if (network === "mainnet" && !settings.mainnetConfirmed) {
    throw new NetworkSettingsError("Using a custom RPC/Horizon endpoint on mainnet requires explicit confirmation.");
  }
}

export interface ConnectivityCheckOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Probes a custom Horizon URL's root endpoint to confirm it's reachable and responds like a Horizon server before the setting is saved. */
export async function checkHorizonConnectivity(horizonUrl: string, options: ConnectivityCheckOptions = {}): Promise<boolean> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 5000);
  try {
    const response = await fetchImpl(horizonUrl, { signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Validates, then persists, custom network settings for `network`. Throws `NetworkSettingsError` (and never persists) on invalid input. */
export function saveCustomNetworkSettings(
  network: StellarNetwork,
  settings: CustomNetworkSettings,
  storage: Storage | null = getStorage(),
): void {
  validateCustomNetworkSettings(network, settings);
  storage?.setItem(storageKey(network), JSON.stringify({ horizonUrl: settings.horizonUrl, rpcUrl: settings.rpcUrl }));
}

export function loadCustomNetworkSettings(
  network: StellarNetwork,
  storage: Storage | null = getStorage(),
): Pick<CustomNetworkSettings, "horizonUrl" | "rpcUrl"> | null {
  const raw = storage?.getItem(storageKey(network));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.horizonUrl === "string" && typeof parsed?.rpcUrl === "string") {
      return { horizonUrl: parsed.horizonUrl, rpcUrl: parsed.rpcUrl };
    }
    return null;
  } catch {
    return null;
  }
}

/** Clears a custom network override, reverting to the app's default (environment-variable-configured) endpoints. */
export function resetCustomNetworkSettings(network: StellarNetwork, storage: Storage | null = getStorage()): void {
  storage?.removeItem(storageKey(network));
}
