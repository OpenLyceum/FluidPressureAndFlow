/**
 * ChamberPoolModel.test.ts
 *
 * The hydraulic press. These tests pin the two behaviours the scene exists to
 * show — weight on the narrow column lifts the wide one, and the press returns
 * to level when unloaded — plus the coupling ratio, which is the one number a
 * well-meaning future edit is most likely to "correct" from widths to areas.
 * See doc/model.md for why it is widths.
 */

import { Vector2 } from "scenerystack/dot";
import { beforeEach, describe, expect, it } from "vitest";
import { EARTH_GRAVITY, GASOLINE_DENSITY, WATER_DENSITY } from "../../src/FluidPressureAndFlowConstants.js";
import {
  CHAMBER_LEFT_OPENING_CENTER_X,
  ChamberPoolModel,
  TOP_OF_GRASS,
} from "../../src/under-pressure/model/ChamberPoolModel.js";
import type { MassModel } from "../../src/under-pressure/model/MassModel.js";
import type { PressureContext } from "../../src/under-pressure/model/Pool.js";

const CONTEXT: PressureContext = {
  getAirPressure: () => 101325,
  fluidDensity: WATER_DENSITY,
  gravity: EARTH_GRAVITY,
};

describe("ChamberPoolModel", () => {
  let pool: ChamberPoolModel;

  beforeEach(() => {
    pool = new ChamberPoolModel();
  });

  it("starts with both columns level", () => {
    expect(pool.getLeftSurfaceY()).toBeCloseTo(pool.getRightSurfaceY(), 9);
  });

  it("raises the wide column when the narrow one is pushed down", () => {
    const restingRight = pool.getRightSurfaceY();
    pool.leftColumnHeightProperty.value = 0.5;
    expect(pool.getLeftSurfaceY()).toBeLessThan(restingRight);
    expect(pool.getRightSurfaceY()).toBeGreaterThan(restingRight);
  });

  it("moves the wide column by a fifth of the narrow one's displacement", () => {
    // The openings are 0.5 m and 2.5 m wide, so the ratio is 5:1.
    const restingRight = pool.getRightSurfaceY();
    const pushDown = 0.5;
    pool.leftColumnHeightProperty.value = 1 - pushDown;
    expect(pool.getRightSurfaceY() - restingRight).toBeCloseTo(pushDown / 5, 9);
  });

  it("reports the pressure from the higher of the two surfaces", () => {
    pool.leftColumnHeightProperty.value = 0.5;
    expect(pool.getPressureSurfaceY(0)).toBeCloseTo(pool.getRightSurfaceY(), 9);
  });

  it("reads a higher pressure in the loaded press than in the unloaded one", () => {
    const deepPoint = { x: -3, y: -2.5 };
    const unloaded = pool.getPressureAt(deepPoint.x, deepPoint.y, CONTEXT) as number;
    pool.leftColumnHeightProperty.value = 0.5;
    const loaded = pool.getPressureAt(deepPoint.x, deepPoint.y, CONTEXT) as number;
    expect(loaded).toBeGreaterThan(unloaded);
  });

  it("relaxes back toward level once nothing is resting on it", () => {
    pool.leftColumnHeightProperty.value = 0.5;
    const displacementBefore = Math.abs(1 - pool.leftColumnHeightProperty.value);

    for (let i = 0; i < 60; i++) {
      pool.step(1 / 60, CONTEXT);
    }

    const displacementAfter = Math.abs(1 - pool.leftColumnHeightProperty.value);
    expect(displacementAfter).toBeLessThan(displacementBefore);
    expect(pool.getLeftSurfaceY()).toBeCloseTo(pool.getRightSurfaceY(), 2);
  });

  it("drops a released mass toward the ground", () => {
    const mass = pool.masses[0];
    expect(mass).toBeDefined();
    if (!mass) {
      return;
    }
    mass.setBottomY(2);
    const startY = mass.getBottomY();
    for (let i = 0; i < 10; i++) {
      pool.step(1 / 60, CONTEXT);
    }
    expect(mass.getBottomY()).toBeLessThan(startY);
  });

  it("holds a mass the student is dragging", () => {
    const mass = pool.masses[0];
    expect(mass).toBeDefined();
    if (!mass) {
      return;
    }
    mass.setBottomY(2);
    mass.isDraggingProperty.value = true;
    for (let i = 0; i < 10; i++) {
      pool.step(1 / 60, CONTEXT);
    }
    expect(mass.getBottomY()).toBe(2);
  });

  it("pushes the narrow column down when a mass is stacked in the opening", () => {
    const mass = pool.masses[0];
    expect(mass).toBeDefined();
    if (!mass) {
      return;
    }
    // Set the block down on the water in the narrow opening.
    mass.positionProperty.value = new Vector2(CHAMBER_LEFT_OPENING_CENTER_X, mass.getBottomY());
    mass.setBottomY(pool.getLeftSurfaceY());
    for (let i = 0; i < 30; i++) {
      pool.step(1 / 60, CONTEXT);
    }
    expect(pool.getLeftSurfaceY()).toBeLessThan(pool.getRightSurfaceY());
  });

  describe("a weight let go over the narrow opening", () => {
    /** Releases a block over the shaft and runs the press until it is at rest. */
    const release = (index: number, bottomY: number, context = CONTEXT, x = CHAMBER_LEFT_OPENING_CENTER_X) => {
      const mass = pool.masses[index] as MassModel;
      mass.positionProperty.value = new Vector2(x, bottomY);
      pool.releaseMass(mass);
      for (let i = 0; i < 600; i++) {
        pool.step(1 / 60, context);
      }
      return mass;
    };

    // Resting depth d below level satisfies ρ · d · (1 + 1/5) = m, and level is y = −0.75.
    for (const [index, restingY] of [
      [0, -0.75 - 0.5 / 1.2],
      [1, -0.75 - 0.25 / 1.2],
    ] as const) {
      for (const bottomY of [3, 0.3, 0.03, -0.1, -0.3, -0.5, -0.75, -1.5]) {
        it(`settles weight ${index + 1} on the water when released at y = ${bottomY}`, () => {
          const mass = release(index, bottomY);
          expect(mass.getBottomY()).toBeCloseTo(restingY, 3);
          expect(pool.getLeftSurfaceY()).toBeCloseTo(restingY, 3);
          expect(pool.isSettled()).toBe(true);
        });
      }
    }

    it("leaves the water alone until the block reaches it", () => {
      const mass = pool.masses[1] as MassModel;
      mass.positionProperty.value = new Vector2(CHAMBER_LEFT_OPENING_CENTER_X, 0.5);
      while (mass.getBottomY() > pool.getLeftSurfaceY() + 0.2) {
        expect(pool.leftColumnHeightProperty.value).toBe(1);
        pool.step(1 / 60, CONTEXT);
        expect(pool.isSettled()).toBe(false);
        expect(mass.velocityProperty.value).toBeLessThan(0);
      }
    });

    it("lines a block up with the shaft when it is let go slightly to one side", () => {
      const mass = release(0, 0.5, CONTEXT, CHAMBER_LEFT_OPENING_CENTER_X + 0.2);
      expect(mass.positionProperty.value.x).toBe(CHAMBER_LEFT_OPENING_CENTER_X);
      expect(pool.getStackedMasses()).toEqual([mass]);
    });

    it("stacks blocks on one another", () => {
      const first = release(0, 1);
      const second = release(1, 1);
      const third = release(2, 1);
      expect(pool.getStackedMasses()).toEqual([first, second, third]);
      expect(second.getBottomY()).toBeCloseTo(first.getTopY(), 9);
      expect(third.getBottomY()).toBeCloseTo(second.getTopY(), 9);
      expect(first.getBottomY()).toBeCloseTo(-0.75 - 1 / 1.2, 3);
    });

    it("drops the blocks above when the one under them is taken away", () => {
      const first = release(0, 1);
      const second = release(1, 1);
      first.isDraggingProperty.value = true;
      first.positionProperty.value = new Vector2(2, 2);
      for (let i = 0; i < 600; i++) {
        pool.step(1 / 60, CONTEXT);
      }
      expect(pool.getStackedMasses()).toEqual([second]);
      expect(second.getBottomY()).toBeCloseTo(-0.75 - 0.25 / 1.2, 3);
    });

    it("empties the narrow column at most, even with every weight on gasoline", () => {
      const gasoline = { ...CONTEXT, fluidDensity: GASOLINE_DENSITY };
      for (const index of [0, 1, 2]) {
        release(index, 1, gasoline);
        expect(pool.leftColumnHeightProperty.value).toBeGreaterThanOrEqual(0);
      }
      expect(pool.leftColumnHeightProperty.value).toBe(0);
      expect(pool.isSettled()).toBe(true);
    });
  });

  it("relaxes at the same pace whatever the frame rate", () => {
    const heights = [30, 60, 144].map((framesPerSecond) => {
      const press = new ChamberPoolModel();
      press.leftColumnHeightProperty.value = 0.5;
      for (let i = 0; i < framesPerSecond / 2; i++) {
        press.step(1 / framesPerSecond, CONTEXT);
      }
      return press.leftColumnHeightProperty.value;
    });
    expect(heights[1]).toBeCloseTo(heights[0] as number, 9);
    expect(heights[2]).toBeCloseTo(heights[0] as number, 9);
  });

  it("does not let a mass released underground away from the narrow opening load the press", () => {
    const mass = pool.masses[0];
    expect(mass).toBeDefined();
    if (!mass) {
      return;
    }
    mass.positionProperty.value = new Vector2(1, -1);
    pool.releaseMass(mass);

    expect(mass.getBottomY()).toBe(TOP_OF_GRASS);
    expect(pool.getStackedMasses()).toHaveLength(0);
  });

  it("resets both columns and every mass", () => {
    const mass = pool.masses[0];
    expect(mass).toBeDefined();
    if (!mass) {
      return;
    }
    const originalY = mass.getBottomY();
    mass.setBottomY(-1);
    pool.leftColumnHeightProperty.value = 0.4;

    pool.reset();

    expect(pool.leftColumnHeightProperty.value).toBe(1);
    expect(mass.getBottomY()).toBe(originalY);
  });
});
