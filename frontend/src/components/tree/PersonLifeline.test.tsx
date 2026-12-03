import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  DecryptedClassification,
  DecryptedEvent,
  DecryptedPerson,
} from "../../hooks/useTreeData";
import { TraumaCategory } from "../../types/domain";
import { PersonLifeline } from "./PersonLifeline";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
    i18n: { language: "en" },
  }),
}));

function makePerson(overrides: Partial<DecryptedPerson> = {}): DecryptedPerson {
  return {
    id: "p1",
    name: "Alice Smith",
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

function makeEvent(overrides: Partial<DecryptedEvent> = {}): DecryptedEvent {
  return {
    id: "e1",
    title: "Moved away",
    description: "",
    category: TraumaCategory.Loss,
    approximate_date: "1985",
    severity: 5,
    tags: [],
    person_ids: ["p1"],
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

const handlers = {
  onSaveEvent: vi.fn(),
  onDeleteEvent: vi.fn(),
  onSaveLifeEvent: vi.fn(),
  onDeleteLifeEvent: vi.fn(),
  onSaveTurningPoint: vi.fn(),
  onDeleteTurningPoint: vi.fn(),
  onSaveClassification: vi.fn(),
  onDeleteClassification: vi.fn(),
};

const editing = {
  editing: null,
  isOpen: () => false,
  toggle: vi.fn(),
  startNew: vi.fn(),
  close: vi.fn(),
};

function renderLifeline(
  overrides: {
    person?: DecryptedPerson;
    events?: DecryptedEvent[];
    classifications?: DecryptedClassification[];
    readOnly?: boolean;
  } = {},
) {
  const person = overrides.person ?? makePerson();
  render(
    <PersonLifeline
      person={person}
      allPersons={new Map([[person.id, person]])}
      handlers={handlers}
      editing={editing}
      onHover={vi.fn()}
      readOnly={overrides.readOnly}
      events={overrides.events ?? []}
      lifeEvents={[]}
      turningPoints={[]}
      classifications={overrides.classifications ?? []}
    />,
  );
}

describe("PersonLifeline", () => {
  it("names someone missing from the tree with a question mark", () => {
    renderLifeline({ events: [makeEvent({ person_ids: ["p1", "ghost"] })] });
    expect(screen.getByText(/personPage\.with:\{"names":"\?"\}/)).toBeInTheDocument();
  });

  it("shows only the status for a classification without a year", () => {
    renderLifeline({ classifications: [makeClassification()] });
    expect(screen.getByText("classification.status.suspected")).toBeInTheDocument();
  });

  it("shows no way to add from a long silence on a tree shared read-only", () => {
    const events = [
      makeEvent({ id: "a", approximate_date: "1971" }),
      makeEvent({ id: "b", approximate_date: "1989" }),
    ];
    renderLifeline({ events, readOnly: true });
    expect(screen.getByText(/personPage\.gap/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "personPage.addSomething" })).toBeNull();
    expect(screen.queryByRole("button", { name: /personPage\.addTo/ })).toBeNull();
  });

  it("uses the whole name for the add button when it has no first word", () => {
    renderLifeline({ person: makePerson({ name: " Alice" }) });
    expect(
      screen.getByRole("button", { name: 'personPage.addTo:{"name":" Alice"}' }),
    ).toBeVisible();
  });

  it("uses the first word of the name for the add button", () => {
    renderLifeline({});
    expect(screen.getByRole("button", { name: 'personPage.addTo:{"name":"Alice"}' })).toBeVisible();
  });
});

describe("PersonLifeline add menu", () => {
  const addButton = () => screen.getByRole("button", { name: 'personPage.addTo:{"name":"Alice"}' });

  it("closes on Escape and returns focus to the trigger", () => {
    renderLifeline({});
    fireEvent.click(addButton());
    expect(addButton()).toHaveAttribute("aria-expanded", "true");
    expect(addButton()).toHaveAttribute("aria-controls");
    const handled = fireEvent.keyDown(document, { key: "Escape" });
    expect(addButton()).toHaveAttribute("aria-expanded", "false");
    expect(addButton()).toHaveFocus();
    // Marked handled, so the workspace keeps the person page open.
    expect(handled).toBe(false);
  });

  it("closes on a press outside the menu", () => {
    renderLifeline({});
    fireEvent.click(addButton());
    fireEvent.mouseDown(document.body);
    expect(addButton()).toHaveAttribute("aria-expanded", "false");
  });
});
