import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  loadFundingTemplates,
  createFundingTemplate,
  updateFundingTemplate,
  deleteFundingTemplate,
  validateFundingTemplate,
  isRenderableTemplate,
  MAX_FUNDING_TEMPLATES,
  TEMPLATE_LABEL_MAX_LENGTH,
} from "../fundingTemplates";

// A syntactically valid Soroban C-address, matching the shape batchFunding's
// validateBatchAddress accepts elsewhere in this repo's own tests.
const VALID_C_ADDRESS = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4";

beforeEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
});

describe("validateFundingTemplate", () => {
  it("accepts a well-formed template", () => {
    const result = validateFundingTemplate("Rent", VALID_C_ADDRESS, "10", "XLM");
    expect(result.ok).toBe(true);
  });

  it("rejects an empty label", () => {
    const result = validateFundingTemplate("  ", VALID_C_ADDRESS, "10", "XLM");
    expect(result.ok).toBe(false);
  });

  it("rejects a label over the max length", () => {
    const result = validateFundingTemplate("x".repeat(TEMPLATE_LABEL_MAX_LENGTH + 1), VALID_C_ADDRESS, "10", "XLM");
    expect(result.ok).toBe(false);
  });

  it("rejects an invalid target address", () => {
    const result = validateFundingTemplate("Rent", "not-an-address", "10", "XLM");
    expect(result.ok).toBe(false);
  });

  it("rejects an invalid amount", () => {
    const result = validateFundingTemplate("Rent", VALID_C_ADDRESS, "not-a-number", "XLM");
    expect(result.ok).toBe(false);
  });

  it("rejects an unsupported asset", () => {
    const result = validateFundingTemplate("Rent", VALID_C_ADDRESS, "10", "DOGE");
    expect(result.ok).toBe(false);
  });
});

describe("createFundingTemplate / loadFundingTemplates", () => {
  it("creates and loads a template, stamped with the given network", () => {
    const created = createFundingTemplate("Rent", VALID_C_ADDRESS, "10", "XLM", "TESTNET");
    expect(created).not.toBeNull();
    expect(created!.network).toBe("TESTNET");

    const loaded = loadFundingTemplates();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].label).toBe("Rent");
  });

  it("never persists anything resembling signed data", () => {
    const created = createFundingTemplate("Rent", VALID_C_ADDRESS, "10", "XLM", "PUBLIC")!;
    expect(created).not.toHaveProperty("signedXdr");
    expect(created).not.toHaveProperty("signature");
    expect(Object.keys(created).sort()).toEqual(
      ["amount", "asset", "createdAt", "id", "label", "network", "targetAddress", "updatedAt"].sort()
    );
  });

  it("returns null on invalid input and persists nothing", () => {
    expect(createFundingTemplate("", VALID_C_ADDRESS, "10", "XLM", "TESTNET")).toBeNull();
    expect(loadFundingTemplates()).toHaveLength(0);
  });

  it("enforces the cap", () => {
    for (let i = 0; i < MAX_FUNDING_TEMPLATES; i++) {
      expect(createFundingTemplate(`T${i}`, VALID_C_ADDRESS, "10", "XLM", "TESTNET")).not.toBeNull();
    }
    expect(createFundingTemplate("Overflow", VALID_C_ADDRESS, "10", "XLM", "TESTNET")).toBeNull();
    expect(loadFundingTemplates()).toHaveLength(MAX_FUNDING_TEMPLATES);
  });

  it("drops corrupted entries on read, including ones carrying signed data", () => {
    window.localStorage.setItem(
      "fundingTemplates:v1",
      JSON.stringify([
        {
          id: "1",
          label: "bad",
          targetAddress: VALID_C_ADDRESS,
          amount: "10",
          asset: "XLM",
          network: "TESTNET",
          createdAt: 1,
          updatedAt: 1,
          signedXdr: "AAAA...",
        },
      ])
    );
    expect(loadFundingTemplates()).toHaveLength(0);
  });
});

describe("updateFundingTemplate / deleteFundingTemplate", () => {
  it("updates editable fields by id", () => {
    const created = createFundingTemplate("Rent", VALID_C_ADDRESS, "10", "XLM", "TESTNET")!;
    expect(updateFundingTemplate(created.id, "Rent v2", VALID_C_ADDRESS, "20", "XLM")).toBe(true);
    const loaded = loadFundingTemplates();
    expect(loaded[0].label).toBe("Rent v2");
    expect(loaded[0].amount).toBe("20");
  });

  it("returns false updating a non-existent id", () => {
    expect(updateFundingTemplate("nope", "Rent", VALID_C_ADDRESS, "10", "XLM")).toBe(false);
  });

  it("deletes a template by id", () => {
    const created = createFundingTemplate("Rent", VALID_C_ADDRESS, "10", "XLM", "TESTNET")!;
    expect(deleteFundingTemplate(created.id)).toBe(true);
    expect(loadFundingTemplates()).toHaveLength(0);
  });

  it("returns false deleting a non-existent id", () => {
    expect(deleteFundingTemplate("nope")).toBe(false);
  });
});

describe("isRenderableTemplate", () => {
  it("rejects malformed values", () => {
    expect(isRenderableTemplate(null)).toBe(false);
    expect(isRenderableTemplate({})).toBe(false);
  });
});
