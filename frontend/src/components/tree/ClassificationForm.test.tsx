import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { DecryptedClassification, DecryptedPerson } from "../../hooks/useTreeData";
import { InspectorStatusProvider } from "../inspector/InspectorStatus";
import { ClassificationForm } from "./ClassificationForm";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

vi.mock("../../lib/classificationColors", () => ({
  getClassificationColor: (status: string) => (status === "suspected" ? "#fbbf24" : "#38bdf8"),
}));

function makePerson(overrides: Partial<DecryptedPerson> = {}): DecryptedPerson {
  return {
    id: "p1",
    name: "Alice",
    birth_year: 1960,
    birth_month: null,
    birth_day: null,
    death_year: null,
    death_month: null,
    death_day: null,
    cause_of_death: null,
    gender: "female",
    is_adopted: false,
    notes: null,
    ...overrides,
  };
}

function makeClassification(
  overrides: Partial<DecryptedClassification> = {},
): DecryptedClassification {
  return {
    id: "cls1",
    dsm_category: "anxiety",
    dsm_subcategory: null,
    status: "suspected",
    diagnosis_year: null,
    periods: [],
    notes: null,
    person_ids: ["p1"],
    ...overrides,
  };
}

const defaultProps = (classification: DecryptedClassification | null = null) => ({
  classification,
  allPersons: new Map([["p1", makePerson()]]),
  initialPersonIds: ["p1"],
  onSave: vi.fn(),
  onDelete: vi.fn(),
});

describe("ClassificationForm", () => {
  describe("new classification", () => {
    it("renders the category field", () => {
      render(<ClassificationForm {...defaultProps()} />);
      expect(screen.getByRole("combobox", { name: "classification.category" })).toHaveValue(
        "anxiety",
      );
    });

    it("shows status radio buttons defaulting to suspected", () => {
      render(<ClassificationForm {...defaultProps()} />);

      const radios = screen.getAllByRole("radio");
      expect(radios).toHaveLength(2);
      expect(radios[0]).toBeChecked();
      expect(radios[1]).not.toBeChecked();
    });

    it("shows diagnosis year field when status is diagnosed", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);

      await user.click(screen.getAllByRole("radio")[1]);

      expect(screen.getByText("classification.diagnosisYear")).toBeInTheDocument();
    });

    it("does not show diagnosis year field when status is suspected", () => {
      render(<ClassificationForm {...defaultProps()} />);
      expect(screen.queryByText("classification.diagnosisYear")).not.toBeInTheDocument();
    });

    it("adds a period when add period button is clicked", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);

      await user.click(screen.getByText("classification.addPeriod"));

      expect(screen.getByText("common.startYear")).toBeInTheDocument();
      expect(screen.getByText("common.endYear")).toBeInTheDocument();
    });

    it("removes a period when remove period button is clicked", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);

      await user.click(screen.getByText("classification.addPeriod"));
      expect(screen.getByText("common.startYear")).toBeInTheDocument();

      await user.click(screen.getByText("classification.removePeriod"));
      expect(screen.queryByText("common.startYear")).not.toBeInTheDocument();
    });

    it("gives each remove period button an accessible name of its own", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);

      await user.click(screen.getByText("classification.addPeriod"));

      expect(
        screen.getByRole("button", { name: "classification.removePeriodNumbered" }),
      ).toBeInTheDocument();
    });

    it("does not autosave while building a new classification", async () => {
      const user = userEvent.setup();
      const props = defaultProps();
      render(<ClassificationForm {...props} />);

      await user.click(screen.getAllByRole("radio")[1]);
      await user.click(screen.getByText("classification.addPeriod"));

      expect(props.onSave).not.toHaveBeenCalled();
      expect(screen.getByText("common.add")).toBeInTheDocument();
    });

    it("calls onSave when add is clicked", async () => {
      const user = userEvent.setup();
      const props = defaultProps();
      render(<ClassificationForm {...props} />);

      await user.type(screen.getByRole("textbox", { name: "classification.notes" }), "Test notes");
      await user.click(screen.getByText("common.add"));

      expect(props.onSave).toHaveBeenCalledOnce();
      const [data, personIds] = props.onSave.mock.calls[0];
      expect(data.dsm_category).toBe("anxiety");
      expect(data.status).toBe("suspected");
      expect(data.notes).toBe("Test notes");
      expect(personIds).toContain("p1");
    });

    it("auto-creates period from diagnosis year when no periods set", async () => {
      const user = userEvent.setup();
      const props = defaultProps();
      render(<ClassificationForm {...props} />);

      await user.click(screen.getAllByRole("radio")[1]);
      await user.type(
        screen.getByRole("textbox", { name: "classification.diagnosisYear" }),
        "2020",
      );
      await user.click(screen.getByText("common.add"));

      const savedData = props.onSave.mock.calls[0][0];
      expect(savedData.diagnosis_year).toBe(2020);
      expect(savedData.periods).toEqual([{ start_year: 2020, end_year: null }]);
    });

    it("does not show delete button for new classifications", () => {
      render(<ClassificationForm {...defaultProps()} />);
      expect(screen.queryByText("common.delete")).not.toBeInTheDocument();
    });
  });

  describe("existing classification", () => {
    it("shows delete and no save or add button", () => {
      render(<ClassificationForm {...defaultProps(makeClassification())} />);

      expect(screen.queryByText("common.save")).not.toBeInTheDocument();
      expect(screen.queryByText("common.add")).not.toBeInTheDocument();
      expect(screen.getByText("common.delete")).toBeInTheDocument();
    });

    it("selects the subcategory of an existing classification", () => {
      render(
        <ClassificationForm
          {...defaultProps(
            makeClassification({ dsm_category: "neurodevelopmental", dsm_subcategory: "adhd" }),
          )}
        />,
      );
      expect(screen.getByRole("combobox", { name: "classification.category" })).toHaveValue(
        "neurodevelopmental::adhd",
      );
    });

    it("calls onDelete when delete is confirmed", async () => {
      const user = userEvent.setup();
      const props = defaultProps(makeClassification({ id: "cls1" }));
      render(<ClassificationForm {...props} />);

      // Click delete, then confirm
      await user.click(screen.getByText("common.delete"));
      await user.click(screen.getByText("common.delete"));

      expect(props.onDelete).toHaveBeenCalledOnce();
    });

    it("commits a status change immediately", async () => {
      const user = userEvent.setup();
      const props = defaultProps(makeClassification({ id: "cls1", status: "suspected" }));
      render(<ClassificationForm {...props} />);

      await user.click(screen.getAllByRole("radio")[1]);

      expect(props.onSave).toHaveBeenCalledOnce();
      const [data, personIds] = props.onSave.mock.calls[0];
      expect(data.status).toBe("diagnosed");
      expect(personIds).toEqual(["p1"]);
    });

    it("commits the diagnosis year on blur", () => {
      const props = defaultProps(
        makeClassification({ id: "cls1", status: "diagnosed", diagnosis_year: 2015 }),
      );
      render(<ClassificationForm {...props} />);

      const yearInput = screen.getByRole("textbox", { name: "classification.diagnosisYear" });
      expect(yearInput).toHaveValue("2015");
      fireEvent.change(yearInput, { target: { value: "2018" } });
      fireEvent.blur(yearInput);

      expect(props.onSave).toHaveBeenCalledOnce();
      expect(props.onSave.mock.calls[0][0].diagnosis_year).toBe(2018);
    });

    it("commits adding a period immediately", async () => {
      const user = userEvent.setup();
      const props = defaultProps(makeClassification({ id: "cls1" }));
      render(<ClassificationForm {...props} />);

      await user.click(screen.getByText("classification.addPeriod"));

      expect(props.onSave).toHaveBeenCalledOnce();
      expect(props.onSave.mock.calls[0][0].periods).toEqual([
        { start_year: new Date().getFullYear(), end_year: null },
      ]);
    });

    it("commits removing a period immediately", async () => {
      const user = userEvent.setup();
      const props = defaultProps(
        makeClassification({ id: "cls1", periods: [{ start_year: 2010, end_year: 2015 }] }),
      );
      render(<ClassificationForm {...props} />);

      await user.click(screen.getByText("classification.removePeriod"));

      expect(props.onSave).toHaveBeenCalledOnce();
      expect(props.onSave.mock.calls[0][0].periods).toEqual([]);
    });

    it("commits a period year change on blur", () => {
      const props = defaultProps(
        makeClassification({ id: "cls1", periods: [{ start_year: 2010, end_year: 2015 }] }),
      );
      render(<ClassificationForm {...props} />);

      const startYearInput = screen.getByDisplayValue("2010");
      fireEvent.change(startYearInput, { target: { value: "2008" } });
      fireEvent.blur(startYearInput);

      expect(props.onSave).toHaveBeenCalledOnce();
      expect(props.onSave.mock.calls[0][0].periods).toEqual([{ start_year: 2008, end_year: 2015 }]);
    });

    it("does not save on blur without a change", () => {
      const props = defaultProps(
        makeClassification({ id: "cls1", periods: [{ start_year: 2010, end_year: 2015 }] }),
      );
      render(<ClassificationForm {...props} />);

      fireEvent.blur(screen.getByDisplayValue("2010"));

      expect(props.onSave).not.toHaveBeenCalled();
    });
  });

  describe("category search", () => {
    function optionValues() {
      return screen.getAllByRole("option").map((o) => (o as HTMLOptionElement).value);
    }

    it("narrows the list to categories whose label matches", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);

      await user.type(
        screen.getByRole("textbox", { name: "classification.searchPlaceholder" }),
        "dsm.anxiety",
      );

      const values = optionValues();
      expect(values).toContain("anxiety");
      expect(values).toContain("anxiety::panic_disorder");
      expect(values).not.toContain("neurodevelopmental");
    });

    it("keeps a whole category when its code matches", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);

      await user.type(
        screen.getByRole("textbox", { name: "classification.searchPlaceholder" }),
        "f40-f41",
      );

      const values = optionValues();
      expect(values).toContain("anxiety");
      expect(values).toContain("anxiety::social_anxiety");
      expect(values).not.toContain("depressive");
    });

    it("shows only the matching subcategories when a subcategory label matches", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);

      await user.type(
        screen.getByRole("textbox", { name: "classification.searchPlaceholder" }),
        "sub.adhd",
      );

      expect(optionValues()).toEqual(["anxiety", "neurodevelopmental", "neurodevelopmental::adhd"]);
    });

    it("matches a subcategory by its code", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);

      await user.type(
        screen.getByRole("textbox", { name: "classification.searchPlaceholder" }),
        "f90",
      );

      expect(optionValues()).toEqual(["anxiety", "neurodevelopmental", "neurodevelopmental::adhd"]);
    });

    it("lists no categories when nothing matches", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);

      await user.type(
        screen.getByRole("textbox", { name: "classification.searchPlaceholder" }),
        "zzzz",
      );

      // Only the current value stays, so the select is never empty or unmatched.
      expect(optionValues()).toEqual(["anxiety"]);
      expect(screen.getByRole("status")).toHaveTextContent("classification.noResults");
    });

    it("announces how many options match while searching", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);
      const status = screen.getByRole("status");
      expect(status).toBeEmptyDOMElement();

      await user.type(
        screen.getByRole("textbox", { name: "classification.searchPlaceholder" }),
        "f90",
      );

      expect(status).toHaveTextContent("classification.resultCount");
    });

    it("keeps the current value selected when the search filters it out", async () => {
      const user = userEvent.setup();
      render(<ClassificationForm {...defaultProps()} />);

      await user.type(
        screen.getByRole("textbox", { name: "classification.searchPlaceholder" }),
        "f90",
      );

      expect(screen.getByRole("combobox", { name: "classification.category" })).toHaveValue(
        "anxiety",
      );
    });

    it("commits a chosen subcategory and clears the search", async () => {
      const user = userEvent.setup();
      const props = defaultProps(makeClassification());
      render(<ClassificationForm {...props} />);
      const search = screen.getByRole("textbox", { name: "classification.searchPlaceholder" });

      await user.type(search, "adhd");
      await user.selectOptions(
        screen.getByRole("combobox", { name: "classification.category" }),
        "neurodevelopmental::adhd",
      );

      expect(search).toHaveValue("");
      expect(props.onSave).toHaveBeenCalledOnce();
      expect(props.onSave.mock.calls[0][0]).toMatchObject({
        dsm_category: "neurodevelopmental",
        dsm_subcategory: "adhd",
      });
    });

    it("clears the subcategory when a plain category is chosen", async () => {
      const user = userEvent.setup();
      const props = defaultProps(
        makeClassification({ dsm_category: "neurodevelopmental", dsm_subcategory: "adhd" }),
      );
      render(<ClassificationForm {...props} />);

      await user.selectOptions(
        screen.getByRole("combobox", { name: "classification.category" }),
        "depressive",
      );

      expect(props.onSave.mock.calls[0][0]).toMatchObject({
        dsm_category: "depressive",
        dsm_subcategory: null,
      });
    });
  });

  describe("period year editing", () => {
    it("commits a cleared end year as open ended", () => {
      const props = defaultProps(
        makeClassification({ periods: [{ start_year: 2010, end_year: 2015 }] }),
      );
      render(<ClassificationForm {...props} />);

      const endInput = screen.getByDisplayValue("2015");
      fireEvent.change(endInput, { target: { value: "" } });
      fireEvent.blur(endInput);

      expect(props.onSave.mock.calls[0][0].periods).toEqual([{ start_year: 2010, end_year: null }]);
    });

    it("commits a typed end year on an open ended period", () => {
      const props = defaultProps(
        makeClassification({ periods: [{ start_year: 2010, end_year: null }] }),
      );
      render(<ClassificationForm {...props} />);

      const endInput = screen.getByRole("textbox", { name: "common.endYear" });
      expect(endInput).toHaveValue("");
      fireEvent.change(endInput, { target: { value: "2020" } });
      fireEvent.blur(endInput);

      expect(props.onSave.mock.calls[0][0].periods).toEqual([{ start_year: 2010, end_year: 2020 }]);
    });

    it("shows an empty field and stores zero when the start year is cleared", () => {
      const props = defaultProps(
        makeClassification({ periods: [{ start_year: 2010, end_year: null }] }),
      );
      render(<ClassificationForm {...props} />);

      const startInput = screen.getByRole("textbox", { name: "common.startYear" });
      fireEvent.change(startInput, { target: { value: "" } });

      expect(startInput).toHaveValue("");
      fireEvent.blur(startInput);
      expect(props.onSave.mock.calls[0][0].periods[0].start_year).toBe(0);
    });

    it("only changes the start year of the period being edited", () => {
      const props = defaultProps(
        makeClassification({
          periods: [
            { start_year: 2000, end_year: 2001 },
            { start_year: 2010, end_year: 2011 },
          ],
        }),
      );
      render(<ClassificationForm {...props} />);

      const startInput = screen.getByDisplayValue("2010");
      fireEvent.change(startInput, { target: { value: "2009" } });
      fireEvent.blur(startInput);

      expect(props.onSave.mock.calls[0][0].periods).toEqual([
        { start_year: 2000, end_year: 2001 },
        { start_year: 2009, end_year: 2011 },
      ]);
    });

    it("only changes the period being edited", () => {
      const props = defaultProps(
        makeClassification({
          periods: [
            { start_year: 2000, end_year: 2001 },
            { start_year: 2010, end_year: 2011 },
          ],
        }),
      );
      render(<ClassificationForm {...props} />);

      const endInput = screen.getByDisplayValue("2011");
      fireEvent.change(endInput, { target: { value: "2012" } });
      fireEvent.blur(endInput);

      expect(props.onSave.mock.calls[0][0].periods).toEqual([
        { start_year: 2000, end_year: 2001 },
        { start_year: 2010, end_year: 2012 },
      ]);
    });
  });

  describe("linked people", () => {
    it("commits the new person list when another person is linked", async () => {
      const user = userEvent.setup();
      const props = defaultProps(makeClassification());
      props.allPersons = new Map([
        ["p1", makePerson()],
        ["p2", makePerson({ id: "p2", name: "Bob" })],
      ]);
      render(<ClassificationForm {...props} />);

      await user.click(screen.getByText("pattern.linkEntity"));
      await user.click(screen.getByRole("checkbox", { name: "Bob" }));

      expect(props.onSave.mock.calls[0][1]).toEqual(["p1", "p2"]);
    });

    it("does not add a classification that has no linked person", async () => {
      const user = userEvent.setup();
      const props = { ...defaultProps(), initialPersonIds: [] as string[] };
      render(<ClassificationForm {...props} />);

      await user.click(screen.getByText("common.add"));

      expect(props.onSave).not.toHaveBeenCalled();
    });
  });

  it("offers no delete button for an existing classification without onDelete", () => {
    const props = { ...defaultProps(makeClassification()), onDelete: undefined };
    render(<ClassificationForm {...props} />);

    expect(screen.queryByText("common.delete")).not.toBeInTheDocument();
  });

  describe("add reporting", () => {
    function renderWithReporter(onSave: (...a: unknown[]) => unknown) {
      const report = vi.fn();
      render(
        <InspectorStatusProvider value={report}>
          <ClassificationForm
            classification={null}
            allPersons={new Map([["p1", makePerson()]])}
            initialPersonIds={["p1"]}
            onSave={onSave}
          />
        </InspectorStatusProvider>,
      );
      return report;
    }

    it("reports saved once the add resolves", async () => {
      const user = userEvent.setup();
      const report = renderWithReporter(vi.fn().mockResolvedValue(undefined));
      await user.click(screen.getByText("common.add"));
      await waitFor(() => expect(report).toHaveBeenCalledWith("saved"));
      expect(report).not.toHaveBeenCalledWith("error");
    });

    it("reports error when the add rejects", async () => {
      const user = userEvent.setup();
      const report = renderWithReporter(vi.fn().mockRejectedValue(new Error("nope")));
      await user.click(screen.getByText("common.add"));
      await waitFor(() => expect(report).toHaveBeenCalledWith("error"));
      expect(report).not.toHaveBeenCalledWith("saved");
    });
  });

  it("commits a switch back to suspected immediately", async () => {
    const user = userEvent.setup();
    const props = defaultProps(makeClassification({ id: "cls1", status: "diagnosed" }));
    render(<ClassificationForm {...props} />);

    await user.click(screen.getAllByRole("radio")[0]);

    expect(props.onSave).toHaveBeenCalledOnce();
    expect(props.onSave.mock.calls[0][0].status).toBe("suspected");
  });

  describe("ClassificationForm groups", () => {
    it("names the status and periods groups with a legend", () => {
      render(<ClassificationForm {...defaultProps()} />);
      expect(screen.getByRole("group", { name: "classification.status" })).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "classification.periods" })).toBeInTheDocument();
    });
  });
});
