import {
  getAppVariant,
  isResidentApp,
  isStaffApp,
  showsResidentFlow,
  showsStaffFlow,
} from "@/config/appVariant";

const originalPublic = process.env.EXPO_PUBLIC_APP_VARIANT;
const originalApp = process.env.APP_VARIANT;

afterEach(() => {
  if (originalPublic === undefined) delete process.env.EXPO_PUBLIC_APP_VARIANT;
  else process.env.EXPO_PUBLIC_APP_VARIANT = originalPublic;
  if (originalApp === undefined) delete process.env.APP_VARIANT;
  else process.env.APP_VARIANT = originalApp;
});

describe("appVariant", () => {
  it("defaults to the combined app when no variant is set", () => {
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
    delete process.env.APP_VARIANT;
    expect(getAppVariant()).toBe("combined");
    expect(showsResidentFlow()).toBe(true);
    expect(showsStaffFlow()).toBe(true);
  });

  it("reads the resident variant", () => {
    process.env.EXPO_PUBLIC_APP_VARIANT = "resident";
    expect(getAppVariant()).toBe("resident");
    expect(isResidentApp()).toBe(true);
    expect(showsStaffFlow()).toBe(false);
  });

  it("reads the staff variant from APP_VARIANT", () => {
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
    process.env.APP_VARIANT = "STAFF";
    expect(getAppVariant()).toBe("staff");
    expect(isStaffApp()).toBe(true);
    expect(showsResidentFlow()).toBe(false);
  });
});
