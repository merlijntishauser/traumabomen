import { describe, expect, it } from "vitest";
import {
  chaikin,
  type FieldSpec,
  type Grid,
  makeGrid,
  marchingSquares,
  sampleField,
  toPath,
} from "./contourField";

const singlePeak: FieldSpec = {
  peaks: [{ x: 0, y: 0, amp: 1, sigma: 100 }],
  ripples: [],
};

describe("sampleField", () => {
  it("is highest at the peak and falls off with distance", () => {
    const atPeak = sampleField(singlePeak, 0, 0);
    const nearby = sampleField(singlePeak, 50, 0);
    const far = sampleField(singlePeak, 500, 0);
    expect(atPeak).toBeCloseTo(1, 5);
    expect(nearby).toBeLessThan(atPeak);
    expect(far).toBeLessThan(nearby);
  });

  it("sums multiple peaks", () => {
    const two: FieldSpec = {
      peaks: [
        { x: 0, y: 0, amp: 1, sigma: 100 },
        { x: 0, y: 0, amp: 0.5, sigma: 100 },
      ],
      ripples: [],
    };
    expect(sampleField(two, 0, 0)).toBeCloseTo(1.5, 5);
  });
});

describe("makeGrid", () => {
  it("samples the field over the requested bounds", () => {
    const grid = makeGrid(singlePeak, { x0: -200, y0: -200, x1: 200, y1: 200 }, 50);
    expect(grid.nx).toBeGreaterThan(2);
    expect(grid.values).toHaveLength(grid.nx * grid.ny);
    // The centre sample should dominate the corner sample
    const centre = grid.values[Math.floor(grid.ny / 2) * grid.nx + Math.floor(grid.nx / 2)];
    expect(centre).toBeGreaterThan(grid.values[0]);
  });
});

describe("marchingSquares", () => {
  const grid = makeGrid(singlePeak, { x0: -300, y0: -300, x1: 300, y1: 300 }, 20);

  it("extracts a closed loop around a single peak", () => {
    const lines = marchingSquares(grid, 0.5);
    expect(lines.length).toBeGreaterThanOrEqual(1);
    const loop = lines[0];
    expect(loop.length).toBeGreaterThan(8);
    // Closed: first and last points coincide
    expect(loop[0].x).toBeCloseTo(loop[loop.length - 1].x, 1);
    expect(loop[0].y).toBeCloseTo(loop[loop.length - 1].y, 1);
  });

  it("level-set radius matches the analytic contour of the gaussian", () => {
    const threshold = 0.5;
    const expected = Math.sqrt(-2 * 100 * 100 * Math.log(threshold));
    const [loop] = marchingSquares(grid, threshold);
    for (const p of loop) {
      const r = Math.hypot(p.x, p.y);
      expect(Math.abs(r - expected)).toBeLessThan(15);
    }
  });

  it("nested thresholds produce nested loops", () => {
    const outer = marchingSquares(grid, 0.3)[0];
    const inner = marchingSquares(grid, 0.7)[0];
    const maxInner = Math.max(...inner.map((p) => Math.hypot(p.x, p.y)));
    const minOuter = Math.min(...outer.map((p) => Math.hypot(p.x, p.y)));
    expect(maxInner).toBeLessThan(minOuter);
  });

  it("returns nothing above the field maximum", () => {
    expect(marchingSquares(grid, 2)).toHaveLength(0);
  });
});

describe("chaikin", () => {
  it("smooths while preserving open endpoints", () => {
    const line = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    const smooth = chaikin(line, 2);
    expect(smooth.length).toBeGreaterThan(line.length);
    expect(smooth[0]).toEqual(line[0]);
    expect(smooth[smooth.length - 1]).toEqual(line[line.length - 1]);
  });

  it("keeps closed loops closed", () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
      { x: 0, y: 0 },
    ];
    const smooth = chaikin(square, 2);
    expect(smooth[0].x).toBeCloseTo(smooth[smooth.length - 1].x, 5);
    expect(smooth[0].y).toBeCloseTo(smooth[smooth.length - 1].y, 5);
  });
});

describe("toPath", () => {
  it("renders a move followed by line segments", () => {
    const d = toPath([
      { x: 0, y: 0 },
      { x: 10, y: 5 },
    ]);
    expect(d).toBe("M0.0,0.0L10.0,5.0");
  });

  it("returns empty for degenerate input", () => {
    expect(toPath([{ x: 1, y: 1 }])).toBe("");
  });
});

describe("marchingSquares saddle cells", () => {
  // One cell: values are [top-left, top-right, bottom-left, bottom-right].
  function cell(tl: number, tr: number, bl: number, br: number): Grid {
    return {
      values: Float64Array.from([tl, tr, bl, br]),
      nx: 2,
      ny: 2,
      x0: 0,
      y0: 0,
      dx: 1,
      dy: 1,
    };
  }
  function edgeOf(p: { x: number; y: number }): string {
    if (p.x === 0) return "left";
    if (p.x === 1) return "right";
    return p.y === 0 ? "top" : "bottom";
  }
  function edgePairs(lines: { x: number; y: number }[][]): string[] {
    return lines.map((l) => [edgeOf(l[0]), edgeOf(l[l.length - 1])].sort().join("-")).sort();
  }

  it("cuts off the two low corners when the centre is above the level (diagonal tr and bl high)", () => {
    const lines = marchingSquares(cell(0, 10, 10, 0), 1);
    expect(edgePairs(lines)).toEqual(["bottom-right", "left-top"]);
  });

  it("joins the high corners when the centre is below the level (diagonal tr and bl high)", () => {
    const lines = marchingSquares(cell(-9, 1.5, 1.5, -9), 1);
    expect(edgePairs(lines)).toEqual(["bottom-left", "right-top"]);
  });

  it("cuts off the two low corners when the centre is above the level (diagonal tl and br high)", () => {
    const lines = marchingSquares(cell(10, 0, 0, 10), 1);
    expect(edgePairs(lines)).toEqual(["bottom-left", "right-top"]);
  });

  it("joins the high corners when the centre is below the level (diagonal tl and br high)", () => {
    const lines = marchingSquares(cell(1.5, -9, -9, 1.5), 1);
    expect(edgePairs(lines)).toEqual(["bottom-right", "left-top"]);
  });
});

describe("marchingSquares open contours", () => {
  it("chains an arch from its middle outwards into one open line", () => {
    // The peak sits on the bottom edge, so the contour is an arch whose apex
    // is scanned first and whose two legs both end on the grid boundary.
    const spec: FieldSpec = { peaks: [{ x: 0, y: 300, amp: 1, sigma: 100 }], ripples: [] };
    const grid = makeGrid(spec, { x0: -300, y0: -300, x1: 300, y1: 300 }, 20);
    const lines = marchingSquares(grid, 0.5);
    expect(lines).toHaveLength(1);
    const [arch] = lines;
    const first = arch[0];
    const last = arch[arch.length - 1];
    expect(Math.hypot(first.x - last.x, first.y - last.y)).toBeGreaterThan(50);
    expect(first.y).toBeCloseTo(300, 0);
    expect(last.y).toBeCloseTo(300, 0);
  });
});
