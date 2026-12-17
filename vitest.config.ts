import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

/**
 * Vite's `vite:client-inject` plugin rewrites `process.env.NODE_ENV` in any
 * non-SSR module that mentions it, parsing the file as plain JavaScript. In
 * this jsdom setup it sees our TypeScript source *before* the TS transform, so
 * every module containing that literal (src/lib/stellar.ts,
 * src/hooks/useHealthStatus.ts, …) failed to load with "oxc transform error",
 * taking every suite that imports them down too (#1070).
 *
 * Test-only fix: read NODE_ENV through an equivalent bracket access so the
 * client-inject pass never fires. App code keeps the literal
 * `process.env.NODE_ENV`, which Next.js needs to inline at build time (e.g. so
 * the e2e wallet hook in stellar.ts is compiled out of production bundles).
 */
function keepNodeEnvFromClientInject(): Plugin {
  return {
    name: 'test:keep-node-env-from-client-inject',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0];
      if (!/\/src\/.*\.(ts|tsx)$/.test(file) || !code.includes('process.env.NODE_ENV')) return;
      return { code: code.replace(/\bprocess\.env\.NODE_ENV\b/g, 'process.env["NODE_ENV"]'), map: null };
    },
  };
}

/**
 * Vitest configuration (#332).
 *
 * The `@/*` alias has to be declared here as well as in `tsconfig.json`: Vitest
 * resolves imports through Vite, which does not read `compilerOptions.paths`.
 * Without it, every test importing `@/lib/...` or `@/components/...` fails to
 * collect with "Failed to resolve import".
 */
export default defineConfig({
  plugins: [keepNodeEnvFromClientInject(), react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // No alias for @stellar/freighter-api: the app reaches wallets only
      // through @creit.tech/stellar-wallets-kit (#459, #846), so a reintroduced
      // import must fail loudly instead of resolving to a stub (#1070).
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    // Build output and dependencies never hold tests worth collecting; keeping
    // them out of the glob keeps collection off large directory trees.
    exclude: ['node_modules/**', '.next/**', 'public/**'],
    server: {
      deps: {
        // api.ts (and the @/ modules it imports) are TypeScript source — they
        // must go through the TS→JS transform pipeline rather than Vite's
        // client-inject oxc pass, which treats them as pre-compiled JS and
        // chokes on TS type syntax. Inlining forces the full transform. (#920)
        inline: [/@\//],
      },
    },
  },
});
