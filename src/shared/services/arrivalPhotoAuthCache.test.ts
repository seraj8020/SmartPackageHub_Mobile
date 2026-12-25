import {
  clearArrivalPhotoHeadersCache,
  getArrivalPhotoHeadersInFlight,
  getArrivalPhotoHeadersSync,
  setArrivalPhotoHeadersCache,
  setArrivalPhotoHeadersInFlight,
} from "@/shared/services/arrivalPhotoAuthCache";

describe("arrivalPhotoAuthCache", () => {
  afterEach(() => {
    clearArrivalPhotoHeadersCache();
  });

  it("stores, reads, and clears headers and in-flight work", async () => {
    expect(getArrivalPhotoHeadersSync()).toBeUndefined();
    setArrivalPhotoHeadersCache({ Authorization: "Bearer a" });
    expect(getArrivalPhotoHeadersSync()).toEqual({ Authorization: "Bearer a" });

    const pending = Promise.resolve({ Authorization: "Bearer b" });
    setArrivalPhotoHeadersInFlight(pending);
    expect(getArrivalPhotoHeadersInFlight()).toBe(pending);

    clearArrivalPhotoHeadersCache();
    expect(getArrivalPhotoHeadersSync()).toBeUndefined();
    expect(getArrivalPhotoHeadersInFlight()).toBeNull();
  });
});
