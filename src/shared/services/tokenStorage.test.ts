const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const mockMemory = new Map<string, string>();

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key: string) => mockMemory.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockMemory.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockMemory.delete(key);
  }),
}));

import * as SecureStore from "expo-secure-store";
import { tokenStorage } from "@/shared/services/tokenStorage";
import { getArrivalPhotoHeadersSync, setArrivalPhotoHeadersCache } from "@/shared/services/arrivalPhotoAuthCache";

describe("tokenStorage", () => {
  beforeEach(async () => {
    mockMemory.clear();
    tokenStorage.clearMemoryCache();
    (SecureStore.getItemAsync as jest.Mock).mockClear();
    (SecureStore.setItemAsync as jest.Mock).mockClear();
    (SecureStore.deleteItemAsync as jest.Mock).mockClear();
    setArrivalPhotoHeadersCache({ Authorization: "Bearer cached" });
  });

  it("reads SecureStore once and reuses the memory cache", async () => {
    mockMemory.set("SPH_token", "tok-1");
    await expect(tokenStorage.getToken()).resolves.toBe("tok-1");
    await expect(tokenStorage.getToken()).resolves.toBe("tok-1");
    expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(1);
  });

  it("coalesces concurrent first reads", async () => {
    mockMemory.set("SPH_token", "tok-2");
    const [a, b] = await Promise.all([tokenStorage.getToken(), tokenStorage.getToken()]);
    expect(a).toBe("tok-2");
    expect(b).toBe("tok-2");
    expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(1);
  });

  it("treats SecureStore failures as a missing token", async () => {
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error("secure fail"));
    await expect(tokenStorage.getToken()).resolves.toBeNull();
    await expect(tokenStorage.getToken()).resolves.toBeNull();
  });

  it("writes and removes the token and clears photo headers", async () => {
    await tokenStorage.setToken("tok-3");
    await expect(tokenStorage.getToken()).resolves.toBe("tok-3");
    expect(mockMemory.get("SPH_token")).toBe("tok-3");

    await tokenStorage.removeToken();
    expect(getArrivalPhotoHeadersSync()).toBeUndefined();
    tokenStorage.clearMemoryCache();
    await expect(tokenStorage.getToken()).resolves.toBeNull();
  });
});
