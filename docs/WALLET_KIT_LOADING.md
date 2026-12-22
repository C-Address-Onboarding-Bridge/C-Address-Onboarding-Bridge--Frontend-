# Wallet kit loading (#1162)

`src/lib/stellar.ts` already imports `@creit.tech/stellar-wallets-kit/sdk`
(and its modules) only through dynamic `import()` inside the wallet functions
(init, connect, sign, address/network reads); nothing from the kit is on the
static import path. No code change was needed. Before/after sizes were not
measured (no build run); maintainers should confirm with `npm run analyze`.
