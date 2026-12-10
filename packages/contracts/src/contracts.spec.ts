import {
  CONTRACT_VERSION,
  CURRENCY_POLICY,
  DOMAIN_EVENT_TYPES,
  FILE_AND_RETENTION_POLICY,
} from "./index.js";

describe("@wgms/contracts", () => {
  it("exposes approved v1 G0 currency and file policies", () => {
    expect(CONTRACT_VERSION).toBe("v1");
    expect(CURRENCY_POLICY.KHR).toEqual({ decimals: 0, maxAmount: "400000000" });
    expect(CURRENCY_POLICY.USD).toEqual({ decimals: 2, maxAmount: "100000.00" });
    expect(FILE_AND_RETENTION_POLICY.maxUploadBytes).toBe(10 * 1024 * 1024);
    expect(FILE_AND_RETENTION_POLICY.exportExpiryDays).toBe(7);
  });

  it("uses dot-delimited AMQP topic routing keys", () => {
    for (const key of Object.values(DOMAIN_EVENT_TYPES)) {
      expect(key).toMatch(/^[a-z]+\.[a-z_]+$/);
    }
  });
});
