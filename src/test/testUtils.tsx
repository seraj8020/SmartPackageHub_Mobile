import React, { type ReactElement, type ReactNode } from "react";
import { render, type RenderOptions } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { HubPackage } from "@/shared/services/packageApi";
import type { ResidentSessionState, StaffSessionState } from "@/features/authentication/models/auth.types";

jest.setTimeout(20000);

export const LIVE_API_HOST = "34.47.185.139";

export function stubFetch(impl?: typeof fetch) {
  const fallback: typeof fetch = async () =>
    ({
      ok: false,
      status: 503,
      json: async () => ({ message: "Network disabled in tests" }),
      clone() {
        return this;
      },
    }) as Response;
  global.fetch = jest.fn(impl ?? fallback) as unknown as typeof fetch;
}

export function assertNoLiveApi() {
  const calls = (global.fetch as jest.Mock | undefined)?.mock?.calls ?? [];
  for (const call of calls) {
    const url = String(call[0] ?? "");
    expect(url).not.toContain(LIVE_API_HOST);
  }
}

export function wrapProviders(ui: ReactElement) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      {ui}
    </SafeAreaProvider>
  );
}

export function renderWithProviders(ui: ReactElement, options?: RenderOptions) {
  return render(wrapProviders(ui), options);
}

export function navProps(overrides: Record<string, unknown> = {}) {
  return {
    navigation: {
      navigate: jest.fn(),
      goBack: jest.fn(),
      dispatch: jest.fn(),
      replace: jest.fn(),
      canGoBack: jest.fn(() => true),
      getParent: jest.fn(() => ({
        canGoBack: jest.fn(() => true),
        goBack: jest.fn(),
        navigate: jest.fn(),
      })),
      ...((overrides.navigation as object) ?? {}),
    },
    route: {
      key: "test",
      name: "Test",
      params: {},
      ...((overrides.route as object) ?? {}),
    },
  };
}

export const residentSession: ResidentSessionState = {
  residentId: "res-1",
  societyId: "soc-1",
  fullName: "Rehan Khan",
  phoneNumber: "9876543210",
  towerWing: "A",
  flatNumber: "101",
  expiresAt: Date.now() + 86_400_000,
};

export const staffSession: StaffSessionState = {
  userId: "staff-1",
  username: "hub.staff",
  role: "Staff",
  societyIds: ["soc-1"],
  primarySocietyId: "soc-1",
  expiresAt: Date.now() + 86_400_000,
};

export function hubPackage(overrides: Partial<HubPackage> = {}): HubPackage {
  return {
    id: "pkg-1",
    residentId: "res-1",
    recipientName: "Rehan Khan",
    courier: "Amazon",
    tracking: "TRK123",
    tower: "A",
    towerWing: "A",
    floor: 1,
    flat: "101",
    flatNumber: "101",
    weight: "1 kg",
    receivedAt: "2026-12-20T10:00:00Z",
    category: "Parcel",
    status: "Shelved",
    pkgNumber: "PKG001",
    ...overrides,
  };
}

export function Children({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
