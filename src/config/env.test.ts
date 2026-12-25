import { API, API_BASE_URL, PRIVACY_POLICY_URL } from "@/config/env";

describe("env", () => {
  it("exposes the API root and privacy policy URL", () => {
    expect(API_BASE_URL.length).toBeGreaterThan(0);
    expect(API).toBe(`${API_BASE_URL}/api/v2`);
    expect(PRIVACY_POLICY_URL).toMatch(/^https?:\/\//);
  });
});
