import { describe, it, expect } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { avatarInitials } from "@/lib/avatar";

describe("avatarInitials varies between G-addresses (#1116)", () => {
  it("gives same-prefix addresses different fallbacks", () => {
    const a = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
    const b = "GAXLJ2HLWJ6FZNRYMQFHCVQ5FNDDHXDJVOWH7UDNQCZGUS6SRDTWEAAA";
    expect(avatarInitials(a)).not.toBe(avatarInitials(b));
    expect(avatarInitials(a)).toBe("AZ");
  });
  it("many random keys yield many distinct initials", () => {
    const set = new Set(Array.from({ length: 60 }, () => avatarInitials(Keypair.random().publicKey())));
    expect(set.size).toBeGreaterThan(20);
  });
});
