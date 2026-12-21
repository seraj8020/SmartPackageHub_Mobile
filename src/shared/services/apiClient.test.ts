const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const mockGetToken = jest.fn();
const mockForceReauth = jest.fn();

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: {
    getToken: (...args: unknown[]) => mockGetToken(...args),
  },
}));

jest.mock("@/shared/services/sessionExpiry", () => ({
  isUnauthorizedResponse: (response: Response) => response.status === 401,
  forceReauthentication: (...args: unknown[]) => mockForceReauth(...args),
}));

import { API, apiFetch, authHeaders, authTokenHeader } from "@/shared/services/apiClient";

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    clone() {
      return this;
    },
  } as unknown as Response;
}

describe("apiClient", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    mockGetToken.mockReset();
    mockForceReauth.mockReset();
    mockForceReauth.mockResolvedValue(undefined);
  });

  it("exports the versioned API root", () => {
    expect(API).toMatch(/\/api\/v2$/);
  });

  it("adds bearer headers when a token exists", async () => {
    mockGetToken.mockResolvedValue("tok-1");
    await expect(authHeaders()).resolves.toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer tok-1",
    });
    await expect(authTokenHeader()).resolves.toEqual({ Authorization: "Bearer tok-1" });
  });

  it("omits Authorization when signed out", async () => {
    mockGetToken.mockResolvedValue(null);
    await expect(authHeaders()).resolves.toEqual({ "Content-Type": "application/json" });
    await expect(authTokenHeader()).resolves.toEqual({});
  });

  it("returns successful responses unchanged", async () => {
    const ok = jsonResponse(200, { ok: true });
    fetchMock.mockResolvedValue(ok);
    await expect(apiFetch("https://example.test/x")).resolves.toBe(ok);
    expect(mockForceReauth).not.toHaveBeenCalled();
  });

  it("forces re-login on 401 using message or Message", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { message: "expired" }));
    await apiFetch("https://example.test/x");
    expect(mockForceReauth).toHaveBeenCalledWith("expired");

    fetchMock.mockResolvedValueOnce(jsonResponse(401, { Message: "gone" }));
    await apiFetch("https://example.test/x");
    expect(mockForceReauth).toHaveBeenCalledWith("gone");

    const badJson = {
      ok: false,
      status: 401,
      clone() {
        return this;
      },
      json: async () => {
        throw new Error("no json");
      },
    } as unknown as Response;
    fetchMock.mockResolvedValueOnce(badJson);
    await apiFetch("https://example.test/x");
    expect(mockForceReauth).toHaveBeenCalledWith("Staff sign-in required.");
  });
});
