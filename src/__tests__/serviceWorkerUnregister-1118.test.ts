import { describe, it, expect, vi, afterEach } from "vitest";
import { registerServiceWorker } from "@/lib/serviceWorker";

function makeNav() {
  const unregister = vi.fn().mockResolvedValue(true);
  const other = vi.fn().mockResolvedValue(true);
  const register = vi.fn().mockResolvedValue({});
  const nav = {
    serviceWorker: {
      register,
      getRegistrations: vi.fn().mockResolvedValue([
        { active: { scriptURL: "https://x.test/sw.js" }, unregister },
        { active: { scriptURL: "https://x.test/other.js" }, unregister: other },
      ]),
    },
  };
  return { nav, unregister, other, register };
}

afterEach(() => vi.unstubAllEnvs());

describe("service worker retirement (#1118)", () => {
  it("flag off unregisters existing /sw.js registrations only", async () => {
    vi.stubEnv("NEXT_PUBLIC_ENABLE_SW", "false");
    const { nav, unregister, other, register } = makeNav();
    expect(await registerServiceWorker(nav)).toBeNull();
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
  });

  it("flag on registers and unregisters nothing", async () => {
    vi.stubEnv("NEXT_PUBLIC_ENABLE_SW", "true");
    const { nav, unregister, register } = makeNav();
    await registerServiceWorker(nav);
    expect(register).toHaveBeenCalled();
    expect(unregister).not.toHaveBeenCalled();
  });
});
