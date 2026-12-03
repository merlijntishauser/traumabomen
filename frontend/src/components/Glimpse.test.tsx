import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Glimpse } from "./Glimpse";

describe("Glimpse", () => {
  it("gives each capture its intrinsic size so the layout does not shift", () => {
    const { container } = render(<Glimpse name="timeline" alt="Timeline" />);
    const dark = container.querySelector(".glimpse-shot--dark");
    const light = container.querySelector(".glimpse-shot--light");
    expect(dark).toHaveAttribute("width", "1000");
    expect(dark).toHaveAttribute("height", "442");
    expect(light).toHaveAttribute("height", "366");
  });
});
