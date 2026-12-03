import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { NodeContextMenu, NodeContextMenuHost } from "./NodeContextMenu";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

function renderMenu(overrides?: Partial<Parameters<typeof NodeContextMenu>[0]>) {
  const props = {
    personId: "p1",
    x: 100,
    y: 100,
    onOpenSection: vi.fn(),
    onOpenDetails: vi.fn(),
    onAddRelated: vi.fn(),
    onDelete: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<NodeContextMenu {...props} />);
  return props;
}

describe("NodeContextMenu", () => {
  it("renders the three groups with two dividers", () => {
    const { container } = render(
      <NodeContextMenu
        personId="p1"
        x={0}
        y={0}
        onOpenSection={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddRelated={vi.fn()}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(container.querySelectorAll(".node-menu__divider")).toHaveLength(2);
    expect(screen.getByText("nodeMenu.addTrauma")).toBeInTheDocument();
    expect(screen.getByText("nodeMenu.addSibling")).toBeInTheDocument();
    expect(screen.getByText("nodeMenu.openDetails")).toBeInTheDocument();
  });

  it.each([
    ["nodeMenu.addTrauma", "trauma_event"],
    ["nodeMenu.addLifeEvent", "life_event"],
    ["nodeMenu.addTurningPoint", "turning_point"],
    ["nodeMenu.addClassification", "classification"],
  ] as const)("attach action %s opens section %s and closes", async (label, section) => {
    const user = userEvent.setup();
    const props = renderMenu();
    await user.click(screen.getByText(label));
    expect(props.onOpenSection).toHaveBeenCalledWith("p1", section);
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it.each([
    ["nodeMenu.addSibling", "sibling"],
    ["nodeMenu.addPartner", "partner"],
    ["nodeMenu.addParent", "parent"],
    ["nodeMenu.addChild", "child"],
  ] as const)("relation action %s adds %s and closes", async (label, kind) => {
    const user = userEvent.setup();
    const props = renderMenu();
    await user.click(screen.getByText(label));
    expect(props.onAddRelated).toHaveBeenCalledWith("p1", kind);
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it("open details selects the person", async () => {
    const user = userEvent.setup();
    const props = renderMenu();
    await user.click(screen.getByText("nodeMenu.openDetails"));
    expect(props.onOpenDetails).toHaveBeenCalledWith("p1");
  });

  it("delete requires a second click; cancel aborts", async () => {
    const user = userEvent.setup();
    const props = renderMenu();

    await user.click(screen.getByText("nodeMenu.deletePerson"));
    expect(props.onDelete).not.toHaveBeenCalled();
    expect(screen.getByText("nodeMenu.confirmDelete")).toBeInTheDocument();

    await user.click(screen.getByText("common.cancel"));
    expect(props.onDelete).not.toHaveBeenCalled();
    expect(screen.getByText("nodeMenu.deletePerson")).toBeInTheDocument();

    await user.click(screen.getByText("nodeMenu.deletePerson"));
    await user.click(screen.getByText("nodeMenu.confirmDelete"));
    expect(props.onDelete).toHaveBeenCalledWith("p1");
    expect(props.onClose).toHaveBeenCalled();
  });

  describe("keyboard", () => {
    it("is named, and moves focus to the first item when it opens", () => {
      renderMenu();
      expect(screen.getByRole("menu", { name: "nodeMenu.label" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "nodeMenu.addTrauma" })).toHaveFocus();
    });

    it("moves between items with the arrow keys, Home and End, wrapping at the ends", async () => {
      const user = userEvent.setup();
      renderMenu();
      await user.keyboard("{ArrowDown}");
      expect(screen.getByRole("menuitem", { name: "nodeMenu.addLifeEvent" })).toHaveFocus();
      await user.keyboard("{End}");
      expect(screen.getByRole("menuitem", { name: "nodeMenu.deletePerson" })).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(screen.getByRole("menuitem", { name: "nodeMenu.addTrauma" })).toHaveFocus();
      await user.keyboard("{ArrowUp}");
      expect(screen.getByRole("menuitem", { name: "nodeMenu.deletePerson" })).toHaveFocus();
      await user.keyboard("{Home}");
      expect(screen.getByRole("menuitem", { name: "nodeMenu.addTrauma" })).toHaveFocus();
    });

    it("activates the focused item with Enter", async () => {
      const user = userEvent.setup();
      const props = renderMenu();
      await user.keyboard("{ArrowDown}{Enter}");
      expect(props.onOpenSection).toHaveBeenCalledWith("p1", "life_event");
    });

    it("keeps focus on the delete control while confirming and cancelling", async () => {
      const user = userEvent.setup();
      renderMenu();
      await user.keyboard("{End}{Enter}");
      expect(screen.getByRole("menuitem", { name: "nodeMenu.confirmDelete" })).toHaveFocus();
      await user.keyboard("{ArrowDown}{Enter}");
      expect(screen.getByRole("menuitem", { name: "nodeMenu.deletePerson" })).toHaveFocus();
    });

    it("gives focus back to what had it before when it closes", () => {
      const trigger = document.createElement("button");
      document.body.appendChild(trigger);
      trigger.focus();
      try {
        const { unmount } = render(
          <NodeContextMenu
            personId="p1"
            x={0}
            y={0}
            onOpenSection={vi.fn()}
            onOpenDetails={vi.fn()}
            onAddRelated={vi.fn()}
            onDelete={vi.fn()}
            onClose={vi.fn()}
          />,
        );
        expect(trigger).not.toHaveFocus();
        unmount();
        expect(trigger).toHaveFocus();
      } finally {
        trigger.remove();
      }
    });

    it("leaves focus alone on close when it already moved elsewhere", () => {
      const trigger = document.createElement("button");
      const elsewhere = document.createElement("input");
      document.body.append(trigger, elsewhere);
      trigger.focus();
      try {
        const { unmount } = render(
          <NodeContextMenu
            personId="p1"
            x={0}
            y={0}
            onOpenSection={vi.fn()}
            onOpenDetails={vi.fn()}
            onAddRelated={vi.fn()}
            onDelete={vi.fn()}
            onClose={vi.fn()}
          />,
        );
        elsewhere.focus();
        unmount();
        expect(elsewhere).toHaveFocus();
      } finally {
        trigger.remove();
        elsewhere.remove();
      }
    });
  });

  it("closes on Escape and on outside click", () => {
    const onClose = vi.fn();
    renderMenu({ onClose });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("flips left/up when opened near the viewport edge", () => {
    const { container } = render(
      <NodeContextMenu
        personId="p1"
        x={window.innerWidth - 5}
        y={window.innerHeight - 5}
        onOpenSection={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddRelated={vi.fn()}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const menu = container.querySelector(".node-menu") as HTMLElement;
    // Anchored well left/up of the cursor rather than overflowing.
    expect(Number.parseFloat(menu.style.left)).toBeLessThan(window.innerWidth - 5);
    expect(Number.parseFloat(menu.style.top)).toBeLessThan(window.innerHeight - 5);
  });

  it("stays open for a click inside the menu and for keys other than Escape", () => {
    const onClose = vi.fn();
    renderMenu({ onClose });
    fireEvent.mouseDown(screen.getByRole("menu"));
    fireEvent.keyDown(document, { key: "Enter" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("re-measures the real menu size when the layout box is available", () => {
    const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(100);
    try {
      // Near the bottom edge: the 380px estimate flips up, the measured 100px does not.
      const y = window.innerHeight - 150;
      const { container } = render(
        <NodeContextMenu
          personId="p1"
          x={10}
          y={y}
          onOpenSection={vi.fn()}
          onOpenDetails={vi.fn()}
          onAddRelated={vi.fn()}
          onDelete={vi.fn()}
          onClose={vi.fn()}
        />,
      );
      const menu = container.querySelector(".node-menu") as HTMLElement;
      expect(menu.style.top).toBe(`${y}px`);
      expect(menu.style.left).toBe("10px");
    } finally {
      width.mockRestore();
      height.mockRestore();
    }
  });
});

describe("NodeContextMenuHost", () => {
  function renderHost(menu: { nodeId: string; x: number; y: number } | null, known = true) {
    const props = {
      selectPerson: vi.fn(),
      openSection: vi.fn(),
      markCreateNew: vi.fn(),
      clearPatternPanel: vi.fn(),
      onAddRelated: vi.fn(),
      onDelete: vi.fn(),
      onClose: vi.fn(),
    };
    const { container } = render(
      <NodeContextMenuHost menu={menu} hasPerson={() => known} {...props} />,
    );
    return { props, container };
  }

  it("renders nothing without a menu", () => {
    const { container } = renderHost(null);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the person no longer exists", () => {
    const { container } = renderHost({ nodeId: "gone", x: 0, y: 0 }, false);
    expect(container).toBeEmptyDOMElement();
  });

  it("opens a section's new-entry form on the selected person", async () => {
    const user = userEvent.setup();
    const { props } = renderHost({ nodeId: "p1", x: 0, y: 0 });
    await user.click(screen.getByText("nodeMenu.addTrauma"));
    expect(props.selectPerson).toHaveBeenCalledWith("p1");
    expect(props.openSection).toHaveBeenCalledWith("trauma_event");
    expect(props.markCreateNew).toHaveBeenCalledOnce();
    expect(props.clearPatternPanel).toHaveBeenCalledOnce();
  });

  it("opens the person details without a section", async () => {
    const user = userEvent.setup();
    const { props } = renderHost({ nodeId: "p1", x: 0, y: 0 });
    await user.click(screen.getByText("nodeMenu.openDetails"));
    expect(props.selectPerson).toHaveBeenCalledWith("p1");
    expect(props.openSection).toHaveBeenCalledWith(null);
    expect(props.markCreateNew).not.toHaveBeenCalled();
    expect(props.clearPatternPanel).toHaveBeenCalledOnce();
  });
});
