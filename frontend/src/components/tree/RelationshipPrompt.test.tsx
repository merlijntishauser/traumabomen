import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DecryptedPerson } from "../../hooks/useTreeData";
import { RelationshipPrompt } from "./RelationshipPrompt";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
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

describe("RelationshipPrompt", () => {
  const person = makePerson({ id: "p1", name: "Alice" });
  const allPersons = new Map<string, DecryptedPerson>([
    ["p1", person],
    ["p2", makePerson({ id: "p2", name: "Bob", birth_year: 1990 })],
  ]);

  const defaultProps = {
    person,
    allPersons,
    onCreateRelationship: vi.fn(),
    onDismiss: vi.fn(),
  };

  it("renders the initial ask step with prompt text", () => {
    render(<RelationshipPrompt {...defaultProps} />);
    expect(screen.getByText("relationship.promptConnect")).toBeInTheDocument();
    expect(screen.getByText("common.yes")).toBeInTheDocument();
    expect(screen.getByText("common.no")).toBeInTheDocument();
  });

  it("transitions to pickPerson step when yes is clicked", () => {
    render(<RelationshipPrompt {...defaultProps} />);
    fireEvent.click(screen.getByText("common.yes"));
    expect(screen.getByText("relationship.promptConnectTo")).toBeInTheDocument();
    // Should show other persons (Bob) but not the current person (Alice)
    expect(screen.getByText("Bob (1990)")).toBeInTheDocument();
  });

  it("transitions to pickType step after selecting a person", () => {
    render(<RelationshipPrompt {...defaultProps} />);
    fireEvent.click(screen.getByText("common.yes"));
    fireEvent.click(screen.getByText("Bob (1990)"));
    // Should now show relationship type buttons and swap
    expect(screen.getByText("relationship.swap")).toBeInTheDocument();
  });

  describe("pickType step", () => {
    function toPickType(person: DecryptedPerson, other: DecryptedPerson, label: string) {
      const onCreateRelationship = vi.fn();
      render(
        <RelationshipPrompt
          person={person}
          allPersons={
            new Map([
              [person.id, person],
              [other.id, other],
            ])
          }
          onCreateRelationship={onCreateRelationship}
          onDismiss={vi.fn()}
        />,
      );
      fireEvent.click(screen.getByText("common.yes"));
      fireEvent.click(screen.getByText(label));
      return onCreateRelationship;
    }

    it("makes the older person the source when the new person is older", () => {
      const onCreate = toPickType(
        makePerson({ id: "p1", name: "Alice", birth_year: 1960 }),
        makePerson({ id: "p2", name: "Bob", birth_year: 1990 }),
        "Bob (1990)",
      );
      expect(screen.getByText(/Alice\s*→\s*Bob/)).toBeInTheDocument();

      fireEvent.click(screen.getByText("relationship.type.partner"));
      expect(onCreate).toHaveBeenCalledWith("p1", "p2", "partner");
    });

    it("makes the other person the source when the new person is younger", () => {
      const onCreate = toPickType(
        makePerson({ id: "p1", name: "Alice", birth_year: 1990 }),
        makePerson({ id: "p2", name: "Bob", birth_year: 1960 }),
        "Bob (1960)",
      );
      expect(screen.getByText(/Bob\s*→\s*Alice/)).toBeInTheDocument();

      fireEvent.click(screen.getByText("relationship.type.partner"));
      expect(onCreate).toHaveBeenCalledWith("p2", "p1", "partner");
    });

    it("defaults the new person as source when a birth year is unknown", () => {
      const onCreate = toPickType(
        makePerson({ id: "p1", name: "Alice", birth_year: null }),
        makePerson({ id: "p2", name: "Bob", birth_year: null }),
        "Bob",
      );
      expect(screen.getByText(/Alice\s*→\s*Bob/)).toBeInTheDocument();

      fireEvent.click(screen.getByText("relationship.type.friend"));
      expect(onCreate).toHaveBeenCalledWith("p1", "p2", "friend");
    });

    it("swaps the direction and toggles back", () => {
      const onCreate = toPickType(
        makePerson({ id: "p1", name: "Alice", birth_year: 1960 }),
        makePerson({ id: "p2", name: "Bob", birth_year: 1990 }),
        "Bob (1990)",
      );

      fireEvent.click(screen.getByText("relationship.swap"));
      expect(screen.getByText(/Bob\s*→\s*Alice/)).toBeInTheDocument();
      fireEvent.click(screen.getByText("relationship.type.partner"));
      expect(onCreate).toHaveBeenLastCalledWith("p2", "p1", "partner");

      fireEvent.click(screen.getByText("relationship.swap"));
      expect(screen.getByText(/Alice\s*→\s*Bob/)).toBeInTheDocument();
    });
  });

  it("dismisses from the ask step", () => {
    const onDismiss = vi.fn();
    render(<RelationshipPrompt {...defaultProps} onDismiss={onDismiss} />);

    fireEvent.click(screen.getByText("common.no"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("dismisses from the pick person and pick type steps", () => {
    const onDismiss = vi.fn();
    render(<RelationshipPrompt {...defaultProps} onDismiss={onDismiss} />);

    fireEvent.click(screen.getByText("common.yes"));
    fireEvent.click(screen.getByText("common.cancel"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("lists a person without a birth year by name alone", () => {
    const people = new Map<string, DecryptedPerson>([
      ["p1", person],
      ["p3", makePerson({ id: "p3", name: "Carol", birth_year: null })],
    ]);
    render(<RelationshipPrompt {...defaultProps} allPersons={people} />);
    fireEvent.click(screen.getByText("common.yes"));

    expect(screen.getByText("Carol")).toBeInTheDocument();
    expect(screen.queryByText("Alice")).not.toBeInTheDocument();
  });

  it("labels the prompt and focuses it so the step is announced", () => {
    render(<RelationshipPrompt {...defaultProps} />);
    const dialog = screen.getByRole("region", { name: "relationship.promptConnect" });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it("keeps focus inside the prompt when the step changes", () => {
    render(<RelationshipPrompt {...defaultProps} />);
    fireEvent.click(screen.getByText("common.yes"));
    const dialog = screen.getByRole("region", { name: "relationship.promptConnectTo" });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    fireEvent.click(screen.getByText("Bob (1990)"));
    expect(screen.getByRole("region")).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("dismisses on Escape", () => {
    const onDismiss = vi.fn();
    render(<RelationshipPrompt {...defaultProps} onDismiss={onDismiss} />);
    fireEvent.keyDown(screen.getByText("common.yes"), { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
