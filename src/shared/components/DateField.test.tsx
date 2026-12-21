import "@/test/nativeMocks";
import { fireEvent, screen } from "@testing-library/react-native";
import { DateField, parseDateOnlyLocal, toDateOnlyLocal } from "@/shared/components/DateField";
import { renderWithProviders } from "@/test/testUtils";

describe("DateField", () => {
  it("shows a placeholder and opens the picker", () => {
    const onChange = jest.fn();
    renderWithProviders(<DateField label="Start date" value="" onChange={onChange} />);
    expect(screen.getByText("Select date")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Start date date picker"));
    expect(screen.getByText("Mock date picker")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Mock date picker"));
    expect(onChange).toHaveBeenCalledWith("2026-12-25");
  });

  it("formats a valid date and a custom placeholder", () => {
    renderWithProviders(
      <DateField label="End date" value="2026-12-21" onChange={jest.fn()} placeholder="Pick end date" />,
    );
    expect(screen.queryByText("Pick end date")).toBeNull();
    expect(screen.getByText(/2026|Dec/)).toBeTruthy();
  });

  it("parses and formats date-only strings", () => {
    expect(toDateOnlyLocal(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(parseDateOnlyLocal("2026-01-05")?.getDate()).toBe(5);
    expect(parseDateOnlyLocal("bad")).toBeNull();
    expect(parseDateOnlyLocal("2026-02-31")).toBeNull();
  });
});
