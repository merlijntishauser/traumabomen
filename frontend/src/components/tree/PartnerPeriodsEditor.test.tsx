import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { DecryptedRelationship } from "../../hooks/useTreeData";
import { PartnerStatus, RelationshipType } from "../../types/domain";
import { PartnerPeriodsEditor } from "./PartnerPeriodsEditor";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function makeRelationship(overrides: Partial<DecryptedRelationship> = {}): DecryptedRelationship {
  return {
    id: "r1",
    type: RelationshipType.Partner,
    source_person_id: "p1",
    target_person_id: "p2",
    periods: [
      { start_year: 2000, end_year: 2005, status: PartnerStatus.Together },
      { start_year: 2010, end_year: null, status: PartnerStatus.Together },
    ],
    active_period: null,
    ...overrides,
  };
}

function setup(relationship = makeRelationship()) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(
    <PartnerPeriodsEditor
      relationship={relationship}
      sourceDeathYear={null}
      targetDeathYear={null}
      onSave={onSave}
    />,
  );
  return onSave;
}

describe("PartnerPeriodsEditor", () => {
  it("changes only the status of the period being edited and commits at once", async () => {
    const user = userEvent.setup();
    const onSave = setup();

    await user.selectOptions(screen.getAllByRole("combobox")[1], PartnerStatus.Separated);

    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0][0].periods).toEqual([
      { start_year: 2000, end_year: 2005, status: PartnerStatus.Together },
      { start_year: 2010, end_year: null, status: PartnerStatus.Separated },
    ]);
  });

  it("commits a typed end year for the matching period only", () => {
    const onSave = setup();

    const endInputs = screen.getAllByRole("textbox", { name: "common.endYear" });
    expect(endInputs[1]).toHaveValue("");
    fireEvent.change(endInputs[1], { target: { value: "2020" } });
    fireEvent.blur(endInputs[1]);

    expect(onSave.mock.calls[0][0].periods).toEqual([
      { start_year: 2000, end_year: 2005, status: PartnerStatus.Together },
      { start_year: 2010, end_year: 2020, status: PartnerStatus.Together },
    ]);
  });

  it("commits a cleared end year as ongoing", () => {
    const onSave = setup();

    const endInputs = screen.getAllByRole("textbox", { name: "common.endYear" });
    fireEvent.change(endInputs[0], { target: { value: "" } });
    fireEvent.blur(endInputs[0]);

    expect(onSave.mock.calls[0][0].periods[0]).toEqual({
      start_year: 2000,
      end_year: null,
      status: PartnerStatus.Together,
    });
  });

  it("shows an empty field and stores zero when the start year is cleared", () => {
    const onSave = setup();

    const startInputs = screen.getAllByRole("textbox", { name: "common.startYear" });
    fireEvent.change(startInputs[1], { target: { value: "" } });
    expect(startInputs[1]).toHaveValue("");
    fireEvent.blur(startInputs[1]);

    expect(
      onSave.mock.calls[0][0].periods.map((p: { start_year: number }) => p.start_year),
    ).toEqual([0, 2000]);
  });

  it("adds an ongoing period for the current year and commits at once", async () => {
    const user = userEvent.setup();
    const onSave = setup(makeRelationship({ periods: [] }));

    await user.click(screen.getByText("relationship.addPeriod"));

    expect(onSave.mock.calls[0][0].periods).toEqual([
      { start_year: new Date().getFullYear(), end_year: null, status: PartnerStatus.Together },
    ]);
  });

  it("removes only the chosen period", async () => {
    const user = userEvent.setup();
    const onSave = setup();

    await user.click(screen.getAllByText("relationship.removePeriod")[0]);

    expect(onSave.mock.calls[0][0].periods).toEqual([
      { start_year: 2010, end_year: null, status: PartnerStatus.Together },
    ]);
  });
});

describe("PartnerPeriodsEditor remove buttons", () => {
  it("gives every period its own remove button name", () => {
    setup();
    expect(
      screen.getAllByRole("button", { name: "relationship.removePeriodNumbered" }),
    ).toHaveLength(2);
  });
});
