import { describe, it, expect } from "vitest";
import { hmacSign, hmacVerify, rateLimit } from "../lib/rate-limit";

describe("sécurité", () => {
  it("signature HMAC va-et-vient", () => {
    const sig = hmacSign("secret", "body", 1234);
    expect(hmacVerify("secret", "body", "1234", sig)).toBe(true);
  });

  it("signature fausse refusée (spec §14.4)", () => {
    const sig = hmacSign("secret", "body", 1234);
    expect(hmacVerify("other-secret", "body", "1234", sig)).toBe(false);
    expect(hmacVerify("secret", "body-altéré", "1234", sig)).toBe(false);
    expect(hmacVerify("secret", "body", "5678", sig)).toBe(false);
  });

  it("limite de débit 5/heure", () => {
    const key = `test-${Math.random()}`;
    for (let i = 0; i < 5; i++) expect(rateLimit(key, 5, 3600_000)).toBe(true);
    expect(rateLimit(key, 5, 3600_000)).toBe(false);
  });
});
