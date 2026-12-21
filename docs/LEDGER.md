# Ledger hardware wallet signing (#1178)

The app signs transactions through `@creit.tech/stellar-wallets-kit`
(`src/lib/stellar.ts`'s `signPreparedTransaction` /
`buildAndSubmitPayment`). The kit's `StellarWalletsKit.signTransaction`
call is wallet-agnostic — it signs whatever XDR the active wallet module
hands back, so a Ledger device plugged in behind a kit-compatible wallet
module (e.g. a browser extension that bridges to the device, such as
Freighter with a Ledger connected) goes through the exact same code path
as any other wallet, with no Ledger-specific branch in this codebase.

## Known limitations

- **No Ledger-native module is registered.** `initWalletKit` in
  `src/lib/stellar.ts` only registers Freighter, xBull, Lobstr, Albedo, and
  Rabet (`stellar-wallets-kit`'s own bundled modules). A direct
  Ledger-via-WebUSB/WebHID module is not installed or wired in — Ledger
  support today is only as good as whichever registered wallet (typically
  Freighter) bridges to the device itself. Adding a first-class Ledger
  module is out of scope for this change.
- **Soroban calls are blind-signed on current Ledger Stellar app
  firmware.** The Ledger Stellar app does not parse/display Soroban
  `invokeHostFunction` operation bodies the way it can a plain payment —
  the device shows only the operation type and a hash/opaque payload, not
  the decoded contract call. A user approving on the device is trusting
  the host app's description, not verifying it against the device screen.
  `src/lib/ledgerSigning.ts`'s `assessLedgerSigningRisk` flags this so a UI
  can surface a warning before sending a Soroban-invoking XDR to any
  wallet (Ledger-backed or not — the kit can't tell).
- No physical Ledger device was available to test this end-to-end; the
  test (`src/lib/__tests__/ledgerSigning.test.ts`) mocks the signing path
  and verifies the blind-signing warning logic only.

## Guide: using a Ledger device today

1. Install a kit-supported wallet extension that supports connecting a
   Ledger (Freighter is the most commonly used for this).
2. Pair the Ledger device with that extension per the extension's own
   instructions (outside this app).
3. Connect through this app's normal wallet-selection modal
   (`openWalletSelectionModal`) and pick that extension.
4. For a plain payment, the Ledger device shows the destination and
   amount and the user confirms on-device.
5. For any Soroban-invoking transaction (bridge/claim operations in this
   app), expect the device to show only an opaque payload — review the
   operation summary in this app's own UI carefully before approving on
   the device, since the device itself cannot corroborate it.
