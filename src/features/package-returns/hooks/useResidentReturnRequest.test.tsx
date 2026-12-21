import "@/test/nativeMocks";
import { act, renderHook } from "@testing-library/react-native";
import { useResidentReturnRequest } from "@/features/package-returns/hooks/useResidentReturnRequest";
import { residentSession, stubFetch } from "@/test/testUtils";

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getResidentSession: jest.fn(),
}));

jest.mock("@/features/package-returns/services/packageReturnApi", () => ({
  requestPackageReturn: jest.fn(),
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");
const returnApi = jest.requireMock("@/features/package-returns/services/packageReturnApi");

describe("useResidentReturnRequest", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
  });

  it("submits an eligible delivered package", async () => {
    sessionApi.getResidentSession.mockResolvedValue(residentSession);
    returnApi.requestPackageReturn.mockResolvedValue({ id: "ret-1" });
    const onSucceeded = jest.fn();
    const { result } = renderHook(() =>
      useResidentReturnRequest({
        packageId: "pkg-1",
        status: "Delivered",
        deliveredAt: new Date().toISOString(),
        onSucceeded,
      }),
    );
    expect(result.current.eligibility.canRequest).toBe(true);
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.submitted).toBe(true);
    expect(onSucceeded).toHaveBeenCalled();
  });

  it("surfaces missing session and API errors", async () => {
    sessionApi.getResidentSession.mockResolvedValue(null);
    const { result } = renderHook(() =>
      useResidentReturnRequest({
        packageId: "pkg-1",
        status: "Delivered",
        deliveredAt: new Date().toISOString(),
      }),
    );
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.error).toMatch(/session has expired/);
  });
});
