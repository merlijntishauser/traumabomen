import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TreeRowMenu } from "./TreeRowMenu";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, opts?: Record<string, unknown>) => (opts?.name ? `${k}:${opts.name}` : k),
  }),
}));

function setup() {
  const onRename = vi.fn();
  const onDelete = vi.fn();
  render(<TreeRowMenu treeName="Mother's side" onRename={onRename} onDelete={onDelete} />);
  const trigger = screen.getByRole("button", { name: "tree.optionsFor:Mother's side" });
  return { onRename, onDelete, trigger };
}

describe("TreeRowMenu sharing", () => {
  it("Share is absent from the row menu without the flag", () => {
    render(<TreeRowMenu treeName="Mother's side" onRename={vi.fn()} onDelete={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "tree.optionsFor:Mother's side" }));
    expect(screen.queryByRole("menuitem", { name: "share.menu" })).not.toBeInTheDocument();
  });

  it("offers Share between rename and delete when allowed, and closes on choose", () => {
    const onShare = vi.fn();
    render(
      <TreeRowMenu
        treeName="Mother's side"
        onRename={vi.fn()}
        onShare={onShare}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "tree.optionsFor:Mother's side" }));
    const names = screen.getAllByRole("menuitem").map((el) => el.textContent);
    expect(names).toEqual(["tree.rename", "share.menu", "tree.deleteTree"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "share.menu" }));
    expect(onShare).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

describe("TreeRowMenu for a shared tree", () => {
  it("offers only removing from the list, and calls it on choose", () => {
    const onRemoveFromList = vi.fn();
    render(<TreeRowMenu treeName="Their tree" onRemoveFromList={onRemoveFromList} />);
    fireEvent.click(screen.getByRole("button", { name: "tree.optionsFor:Their tree" }));
    const names = screen.getAllByRole("menuitem").map((el) => el.textContent);
    expect(names).toEqual(["share.removeFromList"]);
    expect(document.activeElement).toBe(
      screen.getByRole("menuitem", { name: "share.removeFromList" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "share.removeFromList" }));
    expect(onRemoveFromList).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

describe("TreeRowMenu item order", () => {
  it("arrow keys follow the rendered order with every item present", () => {
    render(
      <TreeRowMenu
        treeName="T"
        onRename={vi.fn()}
        onShare={vi.fn()}
        onRemoveFromList={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "tree.optionsFor:T" }));
    const items = screen.getAllByRole("menuitem");
    const menu = screen.getByRole("menu");
    const visited = [document.activeElement];
    for (let i = 1; i < items.length; i++) {
      fireEvent.keyDown(menu, { key: "ArrowDown" });
      visited.push(document.activeElement);
    }
    expect(visited).toEqual(items);
  });
});

describe("TreeRowMenu", () => {
  it("names the tree in the trigger and starts closed", () => {
    const { trigger } = setup();
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens with focus on the first item", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "tree.rename" }));
  });

  it("moves between items with the arrow keys, wrapping around", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "tree.deleteTree" }));
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "tree.rename" }));
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "tree.deleteTree" }));
  });

  it("runs the chosen action and closes", () => {
    const { trigger, onRename, onDelete } = setup();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "tree.deleteTree" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes on Escape and returns focus to the trigger", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on a click outside", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

describe("TreeRowMenu without rename", () => {
  it("offers only delete and focuses it on open", () => {
    render(<TreeRowMenu treeName="Unreadable tree" onDelete={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "tree.optionsFor:Unreadable tree" }));
    expect(screen.queryByRole("menuitem", { name: "tree.rename" })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "tree.deleteTree" }));
  });

  describe("TreeRowMenu pointer and keys", () => {
    it("stays open on a mouse down inside the menu", () => {
      const { trigger } = setup();
      fireEvent.click(trigger);
      fireEvent.mouseDown(screen.getByRole("menuitem", { name: "tree.rename" }));
      expect(screen.getByRole("menu")).toBeInTheDocument();
    });

    it("leaves focus alone for keys other than the arrows", () => {
      const { trigger } = setup();
      fireEvent.click(trigger);
      const first = screen.getByRole("menuitem", { name: "tree.rename" });
      const notPrevented = fireEvent.keyDown(screen.getByRole("menu"), { key: "a" });
      expect(notPrevented).toBe(true);
      expect(document.activeElement).toBe(first);
      expect(screen.getByRole("menu")).toBeInTheDocument();
    });
  });
});

describe("TreeRowMenu focus leaving", () => {
  it("closes when focus moves outside the menu", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    act(() => outside.focus());
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    outside.remove();
  });
});
