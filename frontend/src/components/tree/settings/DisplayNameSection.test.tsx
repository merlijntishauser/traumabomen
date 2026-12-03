import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DisplayNameSection } from "./DisplayNameSection";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

const mockGetProfile = vi.fn();
const mockUpdateProfile = vi.fn();
vi.mock("../../../lib/api", () => ({
  getProfile: (...a: unknown[]) => mockGetProfile(...a),
  updateProfile: (...a: unknown[]) => mockUpdateProfile(...a),
}));

describe("DisplayNameSection", () => {
  beforeEach(() => {
    mockGetProfile.mockReset().mockResolvedValue({ display_name: "Anna" });
    mockUpdateProfile.mockReset().mockResolvedValue({ display_name: null });
  });

  it("says the name is shown to others and stored without encryption", async () => {
    render(<DisplayNameSection />);
    expect(await screen.findByText("account.displayNameHelp")).toBeInTheDocument();
  });

  it("saves and clears the display name", async () => {
    render(<DisplayNameSection />);
    const input = await screen.findByDisplayValue("Anna");
    const save = screen.getByRole("button", { name: "common.save" });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "  Annie " } });
    fireEvent.click(save);
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenLastCalledWith("Annie"));
    expect(await screen.findByText("account.displayNameSaved")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "common.save" }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenLastCalledWith(null));
  });

  it("shows an error when saving fails", async () => {
    mockUpdateProfile.mockRejectedValue(new Error("network"));
    render(<DisplayNameSection />);
    fireEvent.change(await screen.findByDisplayValue("Anna"), { target: { value: "B" } });
    fireEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(await screen.findByText("account.displayNameError")).toBeInTheDocument();
  });

  it("shows an empty field when no name is set", async () => {
    mockGetProfile.mockResolvedValue({ display_name: null });
    render(<DisplayNameSection />);
    expect(await screen.findByDisplayValue("")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "common.save" })).toBeDisabled();
  });

  it("stops loading and leaves the field empty when the profile cannot be read", async () => {
    mockGetProfile.mockRejectedValue(new Error("offline"));
    render(<DisplayNameSection />);
    const input = await screen.findByRole("textbox");
    expect(input).toHaveValue("");
    expect(input).toBeEnabled();
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });
});

describe("DisplayNameSection announcements", () => {
  it("announces a save failure through the status region", async () => {
    mockGetProfile.mockReset().mockResolvedValue({ display_name: "Anna" });
    mockUpdateProfile.mockReset().mockRejectedValue(new Error("nope"));
    render(<DisplayNameSection />);
    const input = await screen.findByDisplayValue("Anna");
    expect(document.querySelector("[aria-live='polite']")).toBeEmptyDOMElement();
    fireEvent.change(input, { target: { value: "Bea" } });
    fireEvent.click(screen.getByRole("button", { name: "common.save" }));
    await waitFor(() =>
      expect(document.querySelector("[aria-live='polite']")).toHaveTextContent(
        "account.displayNameError",
      ),
    );
  });
});
