# Embedding the funding widget (#558)

A dApp that wants to accept funding for a C-address inside its own onboarding
flow doesn't have to send users away to this app or rebuild the flow against
the API — it can embed the funding widget directly.

There are two ways to do it. Both point at the same page
(`/widget`) and the same result contract; pick whichever fits your stack.

**Before either works, the deployment must list your origin in
`WIDGET_ALLOWED_ORIGINS`** — see [Allowed embedder origins](#allowed-embedder-origins).
An unlisted origin gets a widget that refuses to render.

## Option A — plain `<iframe>`

No script required. Build the query string yourself and drop in an iframe:

```html
<iframe
  src="https://<this-app-origin>/widget?address=C...&asset=XLM&amount=10&theme=light&parentOrigin=https%3A%2F%2Fyour-dapp.com"
  style="width: 100%; min-height: 220px; border: 0"
  title="Fund with C-Address Bridge"
></iframe>

<script>
  window.addEventListener("message", (event) => {
    if (event.origin !== "https://<this-app-origin>") return; // required — see "Security" below
    const msg = event.data;
    if (!msg || msg.source !== "caddress-widget") return;
    if (msg.type === "success") {
      console.log("funded", msg.txHash, msg.amount, msg.asset);
    }
  });
</script>
```

The widget posts `source: "caddress-widget"`. The older `"aframp-widget"`
tag is a deprecated alias that only the bundled loader script (Option B)
still accepts; the widget itself never sends it, so a plain-iframe host
filtering on `"aframp-widget"` receives nothing.

## Option B — the loader script

[`/aframp-widget.js`](/aframp-widget.js) wraps the same iframe in a small,
dependency-free script and handles sizing and message validation for you.
It defines a single global, `AframpWidget`:

```html
<div id="aframp-widget"></div>
<script src="https://<this-app-origin>/aframp-widget.js"></script>
<script>
  AframpWidget.mount(document.getElementById("aframp-widget"), {
    widgetOrigin: "https://<this-app-origin>",
    address: "C...", // required: destination C-address
    asset: "XLM", // optional, default "XLM" ("XLM" | "USDC")
    amount: "10", // optional preset amount; omit to let the payer choose
    theme: "light", // optional, "light" | "dark"
    network: "PUBLIC", // optional, default "TESTNET"
    onSuccess: (result) => console.log("funded", result.txHash, result.amount, result.asset),
    onError: (message) => console.error("funding failed", message),
    onCancel: () => console.log("payer cancelled"),
  });
</script>
```

`mount` returns `{ unmount() }`, which removes the iframe and its message
listener. It throws `AframpWidget.mount: config.widgetOrigin is required` or
`AframpWidget.mount: config.address is required` when those are missing.
The loader sets `parentOrigin` to your page's own origin for you.

## Config reference

| Param          | Required | Values                     | Notes                                          |
| -------------- | -------- | --------------------------- | ----------------------------------------------- |
| `address`      | yes      | a valid C-address            | Where the funds go.                             |
| `asset`        | no       | `XLM` \| `USDC`               | Defaults to `XLM`.                              |
| `amount`       | no       | a positive decimal string    | Preset amount; omitted lets the payer type one. |
| `theme`        | no       | `light` \| `dark`             | Defaults to `light`.                            |
| `network`      | no       | `TESTNET` \| `PUBLIC`         | Defaults to `TESTNET`.                          |
| `parentOrigin` | yes      | your page's own origin       | Must be on the deployment's allowlist — see "Security". The loader sets this for you. |

## Result messages

The widget posts one of these to the host page as the payer interacts with
it (`type: "resize"` is loader-internal — it's what auto-sizes the iframe,
and generally not something you need to handle yourself):

```ts
type WidgetMessage =
  | { source: "caddress-widget"; type: "ready" }
  | { source: "caddress-widget"; type: "resize"; height: number }
  | { source: "caddress-widget"; type: "success"; txHash: string; amount: string; asset: "XLM" | "USDC" }
  | { source: "caddress-widget"; type: "error"; message: string }
  | { source: "caddress-widget"; type: "cancel" };
```

The full, canonical shape lives in
[`src/lib/widget.ts`](../src/lib/widget.ts) (`WIDGET_MESSAGE_SOURCE`); the
loader script (`public/aframp-widget.js`) implements the same contract
independently, since it can't import from `src/` — the two are kept in sync
by `src/__tests__/widgetLoader.test.ts`. The loader additionally accepts the
deprecated `"aframp-widget"` source (`WIDGET_MESSAGE_SOURCE_DEPRECATED`) for
one release; don't rely on it in new integrations.

## Allowed embedder origins

The widget can only be embedded by origins the deployment has registered in
the server-only `WIDGET_ALLOWED_ORIGINS` environment variable:

```bash
WIDGET_ALLOWED_ORIGINS=https://your-dapp.com,https://staging.your-dapp.com
```

Rules, as enforced by `getAllowedEmbedderOrigins` in `src/lib/widget.ts`:

- Comma-separated; whitespace around entries is ignored, and so are duplicates.
- Each entry must be an **exact origin** — scheme, host and (non-default)
  port, with no path, query, trailing slash or wildcard. An entry that
  doesn't round-trip through `new URL(entry).origin` unchanged (e.g.
  `https://your-dapp.com/`, `https://*.your-dapp.com`, `your-dapp.com`) is
  silently dropped.
- Unset or empty means **no external origin is allowed**.

The list is enforced twice:

1. **Framing.** For `/widget`, `src/proxy.ts` builds the CSP
   `frame-ancestors` directive from `'self'` plus the allowlist
   (`buildWidgetCsp` → `buildFrameAncestorsCsp`). The browser refuses to
   render the widget inside any other origin's page — the host sees a blank
   or blocked iframe. `'self'` is always included so this app's own
   [`/widget-example`](/widget-example) page can frame it. Every route other
   than `/widget` keeps `frame-ancestors 'none'`.
2. **Trusting `parentOrigin`.** The widget page only renders the funding UI
   when `isTrustedParentOrigin` passes: the declared `parentOrigin` must be on
   the allowlist **and** agree with what the browser reports about the real
   embedder (`location.ancestorOrigins[0]` and/or `document.referrer`). If the
   browser provides neither signal, the check fails closed. Otherwise the
   widget shows "This page can't be embedded here. The embedding origin isn't
   recognized." Make sure your page's `Referrer-Policy` sends at least the
   origin to the widget (the default `strict-origin-when-cross-origin` does).

So an unlisted origin can neither frame the widget nor be trusted as its
`parentOrigin`. Because the variable is read on the server per request,
changing it requires restarting (not rebuilding) the server.

## Security

**The widget only ever posts a result to the exact `parentOrigin` you
declared** — never to `"*"` — so a result can't be delivered to (or read by)
any origin other than the one that configured that widget instance. That's
why `parentOrigin` is required: the widget has no reliable way to infer your
origin on its own (`document.referrer` is spoofable and often absent
entirely), so it uses the browser's framing information only to *verify* the
declared value, as described above.

**On your side, validate `event.origin` before trusting any `message`
event.** Any page can `postMessage` to any window it has a reference to, so
origin is the only thing that tells you a message genuinely came from this
widget rather than an unrelated script. If you use the loader script, this
is handled for you — it checks both the event's origin and that the message
came from the specific iframe it created before invoking your callbacks.

**Embedding is restricted, not open.** The allowlist is the first line of
defence against clickjacking — a site overlaying the widget to trick a user
into signing a funding transaction — and the postMessage origin checks on
both sides are the second.

## Live example

[`/widget-example`](/widget-example) (`src/app/widget-example/page.tsx`) is a
minimal host page served by this app that uses the loader script end to end —
open it to see both the embed and the message log.
