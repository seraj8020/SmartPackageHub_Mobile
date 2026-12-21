const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const mockClearStaff = jest.fn(async () => undefined);
const mockClearResident = jest.fn(async () => undefined);
const mockClearSessionMemory = jest.fn();
const mockClearTokenMemory = jest.fn();
const mockRemoveToken = jest.fn(async () => undefined);
const mockIsReady = jest.fn(() => true);
const mockDispatch = jest.fn();

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  clearStaffSession: (...args: unknown[]) => mockClearStaff(...args),
  clearResidentSession: (...args: unknown[]) => mockClearResident(...args),
  clearSessionMemoryCache: (...args: unknown[]) => mockClearSessionMemory(...args),
}));

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: {
    clearMemoryCache: (...args: unknown[]) => mockClearTokenMemory(...args),
    removeToken: (...args: unknown[]) => mockRemoveToken(...args),
  },
}));

jest.mock("@/app/navigation/navigationRef", () => ({
  navigationRef: {
    isReady: (...args: unknown[]) => mockIsReady(...args),
    dispatch: (...args: unknown[]) => mockDispatch(...args),
  },
}));

import { forceReauthentication, isUnauthorizedResponse } from "@/shared/services/sessionExpiry";

describe("sessionExpiry", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockClearStaff.mockClear();
    mockClearResident.mockClear();
    mockClearSessionMemory.mockClear();
    mockClearTokenMemory.mockClear();
    mockRemoveToken.mockClear();
    mockDispatch.mockClear();
    mockIsReady.mockReturnValue(true);
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(async () => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    (console.warn as jest.Mock).mockRestore?.();
  });

  it("detects 401 responses", () => {
    expect(isUnauthorizedResponse({ status: 401 } as Response)).toBe(true);
    expect(isUnauthorizedResponse({ status: 200 } as Response)).toBe(false);
  });

  it("clears sessions, tokens, and resets navigation", async () => {
    await forceReauthentication("expired");
    expect(mockClearSessionMemory).toHaveBeenCalled();
    expect(mockClearTokenMemory).toHaveBeenCalled();
    expect(mockClearStaff).toHaveBeenCalled();
    expect(mockClearResident).toHaveBeenCalled();
    expect(mockRemoveToken).toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalled();
  });

  it("skips navigation when the container is not ready and ignores overlapping 401s", async () => {
    mockIsReady.mockReturnValue(false);
    await forceReauthentication();
    expect(mockDispatch).not.toHaveBeenCalled();

    mockClearStaff.mockClear();
    await forceReauthentication("again");
    expect(mockClearStaff).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1500);
    mockIsReady.mockReturnValue(true);
    await forceReauthentication("later");
    expect(mockClearStaff).toHaveBeenCalled();
  });
});
