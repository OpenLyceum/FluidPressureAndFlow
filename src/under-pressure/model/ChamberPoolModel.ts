/**
 * ChamberPoolModel.ts
 *
 * A hydraulic press. Two vertical openings of very different width — 0.5 m on
 * the left, 2.5 m on the right — drop into chambers joined by a passage along
 * the floor. Stack weights on the narrow column and the wide one rises.
 *
 * This is the one scene on the screen with real dynamics, and it is also the one
 * that departs furthest from textbook physics. Two departures, both inherited
 * from the PhET Java sim and both deliberate; see doc/model.md.
 *
 *  1. The columns are coupled by the ratio of their *widths*, not their areas.
 *     Pascal's principle says area, and area would be right — but the quadratic
 *     makes the wide column barely twitch, which hides the very effect the scene
 *     exists to show. Using the length ratio keeps the motion visible.
 *
 *  2. When the last weight is lifted off, the columns relax exponentially back to
 *     level rather than oscillating the way a real coupled fluid would. A
 *     physical relaxation would ring, and a ringing water column reads as a bug
 *     rather than as inertia.
 *
 * Geometry and both heuristics follow the Java source.
 */

import { DerivedProperty, NumberProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { Vector2 } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import { MAX_POOL_HEIGHT } from "../../FluidPressureAndFlowConstants.js";
import { MassModel } from "./MassModel.js";
import { Pool, type PressureContext } from "./Pool.js";

/** Height of the two chambers along the floor, metres. */
const CHAMBER_HEIGHT = 1.25;

/** Height and width of the passage joining the chambers, metres. */
const PASSAGE_SIZE = 0.5;

/** Width of the narrow (left) opening, metres. */
export const CHAMBER_LEFT_OPENING_WIDTH = 0.5;

/** Width of the wide (right) opening, metres. */
const RIGHT_OPENING_WIDTH = 2.5;

/**
 * How much further the narrow column moves than the wide one.
 *
 * The ratio of *widths*, not of areas — see the class comment and doc/model.md.
 */
const LENGTH_RATIO = RIGHT_OPENING_WIDTH / CHAMBER_LEFT_OPENING_WIDTH;

/** Left chamber footprint along the floor, metres. */
const LEFT_CHAMBER_MIN_X = -4.5;
const LEFT_CHAMBER_WIDTH = 3;
const LEFT_CHAMBER_CENTER_X = LEFT_CHAMBER_MIN_X + LEFT_CHAMBER_WIDTH / 2;

/** Right chamber footprint along the floor, metres. */
const RIGHT_CHAMBER_MIN_X = 0;
const RIGHT_CHAMBER_WIDTH = CHAMBER_HEIGHT;
const RIGHT_CHAMBER_CENTER_X = RIGHT_CHAMBER_MIN_X + RIGHT_CHAMBER_WIDTH / 2;

/** Altitude of the floor of both openings — the top of the chambers, metres. */
const CHAMBER_OPENING_FLOOR_Y = -MAX_POOL_HEIGHT + CHAMBER_HEIGHT;

/** Water standing in each opening when nothing is pressing on it, metres. */
const RESTING_COLUMN_HEIGHT = 1;

/**
 * Where a mass comes to rest on the ground, just above the grass line.
 * @internal Exported for unit tests; not part of the application API.
 */
export const TOP_OF_GRASS = 0.025;

/** Rate at which the remaining displacement decays once the weights are off, 1/s. */
const RELAXATION_RATE = 6.3;

/** Speed (m/s) below which a weight, or the water column, is considered settled. */
const SETTLED_SPEED = 0.005;

/** Overlap (metres) within which a block counts as touching the water or the block below. */
const CONTACT_TOLERANCE = 1e-9;

/**
 * Sub-steps per frame while integrating the masses. The stack is stiff — a block
 * resting on water is a near-rigid contact — so a single frame-sized step lets
 * blocks visibly sink into each other before the contact resolves.
 */
const MASS_SUB_STEPS = 10;

/** Rate at which the water damps the motion of the stack toward equilibrium, 1/s. */
const STACK_DAMPING_RATE = 12;

/** x-centre of the left opening — where masses are stacked. */
export const CHAMBER_LEFT_OPENING_CENTER_X = LEFT_CHAMBER_CENTER_X;

/** Height of the wide column when the narrow one stands at the given height, metres. */
function getRightColumnHeight(leftColumnHeight: number): number {
  return RESTING_COLUMN_HEIGHT + (RESTING_COLUMN_HEIGHT - leftColumnHeight) / LENGTH_RATIO;
}

export class ChamberPoolModel extends Pool {
  /**
   * Height of water in the narrow left column, measured up from the top of the
   * chambers. Falls below {@link RESTING_COLUMN_HEIGHT} as weight is added.
   */
  public readonly leftColumnHeightProperty = new NumberProperty(RESTING_COLUMN_HEIGHT, { units: "m" });

  /** Height of water in the wide right column. Rises as the left column falls. */
  public readonly rightColumnHeightProperty: TReadOnlyProperty<number>;

  public readonly waterShapeProperty: TReadOnlyProperty<Shape>;

  /** The three stackable weights: one heavy block and two half-height ones. */
  public readonly masses: MassModel[];

  /** Speed of the narrow column's surface over the previous step, m/s. */
  private surfaceSpeed = 0;

  public constructor() {
    super();

    this.rightColumnHeightProperty = new DerivedProperty([this.leftColumnHeightProperty], getRightColumnHeight);

    this.waterShapeProperty = new DerivedProperty(
      [this.leftColumnHeightProperty, this.rightColumnHeightProperty],
      (leftHeight, rightHeight) => ChamberPoolModel.createWaterShape(leftHeight, rightHeight),
    );

    // Laid out left to right on the grass beside the narrow opening, so all
    // three are reachable without overlapping the pool itself.
    const massY = TOP_OF_GRASS;
    const separation = 0.05;
    const firstX = -4.9 + PASSAGE_SIZE / 2;
    this.masses = [
      new MassModel(500, PASSAGE_SIZE, PASSAGE_SIZE, new Vector2(firstX, massY)),
      new MassModel(250, PASSAGE_SIZE, PASSAGE_SIZE / 2, new Vector2(firstX + PASSAGE_SIZE + separation, massY)),
      new MassModel(250, PASSAGE_SIZE, PASSAGE_SIZE / 2, new Vector2(firstX + 2 * (PASSAGE_SIZE + separation), massY)),
    ];
  }

  // ── Geometry ────────────────────────────────────────────────────────────────

  private static getLeftChamberShape(): Shape {
    return Shape.rect(LEFT_CHAMBER_MIN_X, -MAX_POOL_HEIGHT, LEFT_CHAMBER_WIDTH, CHAMBER_HEIGHT);
  }

  private static getRightChamberShape(): Shape {
    return Shape.rect(RIGHT_CHAMBER_MIN_X, -MAX_POOL_HEIGHT, RIGHT_CHAMBER_WIDTH, CHAMBER_HEIGHT);
  }

  private static getPassageShape(): Shape {
    const passageY = -MAX_POOL_HEIGHT + CHAMBER_HEIGHT / 2 - PASSAGE_SIZE / 2;
    const left = LEFT_CHAMBER_MIN_X + LEFT_CHAMBER_WIDTH;
    return Shape.rect(left, passageY, RIGHT_CHAMBER_MIN_X - left, PASSAGE_SIZE);
  }

  /** The narrow shaft rising from the left chamber to ground level. */
  private static getLeftOpeningShape(): Shape {
    return Shape.rect(
      LEFT_CHAMBER_CENTER_X - CHAMBER_LEFT_OPENING_WIDTH / 2,
      CHAMBER_OPENING_FLOOR_Y,
      CHAMBER_LEFT_OPENING_WIDTH,
      MAX_POOL_HEIGHT - CHAMBER_HEIGHT,
    );
  }

  /** The wide shaft rising from the right chamber to ground level. */
  private static getRightOpeningShape(): Shape {
    return Shape.rect(
      RIGHT_CHAMBER_CENTER_X - RIGHT_OPENING_WIDTH / 2,
      CHAMBER_OPENING_FLOOR_Y,
      RIGHT_OPENING_WIDTH,
      MAX_POOL_HEIGHT - CHAMBER_HEIGHT,
    );
  }

  protected override createContainerShape(): Shape {
    return ChamberPoolModel.getLeftOpeningShape()
      .shapeUnion(ChamberPoolModel.getLeftChamberShape())
      .shapeUnion(ChamberPoolModel.getPassageShape())
      .shapeUnion(ChamberPoolModel.getRightChamberShape())
      .shapeUnion(ChamberPoolModel.getRightOpeningShape());
  }

  /**
   * Water in the left column. Only as wide as the passage, not as the opening —
   * the extra width of the shaft is where the weights sit.
   */
  public static createLeftColumnWaterShape(leftColumnHeight: number): Shape {
    return Shape.rect(
      LEFT_CHAMBER_CENTER_X - PASSAGE_SIZE / 2,
      CHAMBER_OPENING_FLOOR_Y,
      PASSAGE_SIZE,
      leftColumnHeight,
    );
  }

  /** Water in the wide right column. */
  public static createRightColumnWaterShape(rightColumnHeight: number): Shape {
    return Shape.rect(
      RIGHT_CHAMBER_CENTER_X - RIGHT_OPENING_WIDTH / 2,
      CHAMBER_OPENING_FLOOR_Y,
      RIGHT_OPENING_WIDTH,
      rightColumnHeight,
    );
  }

  private static createWaterShape(leftColumnHeight: number, rightColumnHeight: number): Shape {
    return ChamberPoolModel.createLeftColumnWaterShape(leftColumnHeight)
      .shapeUnion(ChamberPoolModel.getLeftChamberShape())
      .shapeUnion(ChamberPoolModel.getPassageShape())
      .shapeUnion(ChamberPoolModel.getRightChamberShape())
      .shapeUnion(ChamberPoolModel.createRightColumnWaterShape(rightColumnHeight));
  }

  /** The narrow shaft and the wide one; solid ground between them. */
  public override getGroundOpenings(): ReadonlyArray<{ readonly minX: number; readonly maxX: number }> {
    return [
      {
        minX: LEFT_CHAMBER_CENTER_X - CHAMBER_LEFT_OPENING_WIDTH / 2,
        maxX: LEFT_CHAMBER_CENTER_X + CHAMBER_LEFT_OPENING_WIDTH / 2,
      },
      {
        minX: RIGHT_CHAMBER_CENTER_X - RIGHT_OPENING_WIDTH / 2,
        maxX: RIGHT_CHAMBER_CENTER_X + RIGHT_OPENING_WIDTH / 2,
      },
    ];
  }

  /** Altitude of the surface of the narrow left column, metres. */
  public getLeftSurfaceY(): number {
    return CHAMBER_OPENING_FLOOR_Y + this.leftColumnHeightProperty.value;
  }

  /** Altitude of the surface of the wide right column, metres. */
  public getRightSurfaceY(): number {
    return CHAMBER_OPENING_FLOOR_Y + this.rightColumnHeightProperty.value;
  }

  /**
   * The higher of the two free surfaces, which is the one that fixes the
   * pressure everywhere in the connected fluid.
   *
   * This is not a shortcut. The right column is open to the air with nothing
   * resting on it, so measuring down from it gives the true pressure at any
   * point below — including inside the left column, where the extra head is
   * exactly the contribution of the weights sitting on top.
   */
  public override getPressureSurfaceY(_x: number): number {
    return Math.max(this.getLeftSurfaceY(), this.getRightSurfaceY());
  }

  // ── Dynamics ────────────────────────────────────────────────────────────────

  /** Released masses over the narrow opening, lowest first, whether falling or resting. */
  private getMassesInShaft(): MassModel[] {
    return this.masses
      .filter((mass) => !mass.isDraggingProperty.value && this.isOverLeftOpening(mass))
      .sort((a, b) => a.getBottomY() - b.getBottomY());
  }

  /**
   * The masses pressing on the narrow column, lowest first: the one touching the
   * water, and every block resting on it. A block still falling is not included.
   *
   * @param surfaceY - altitude of the narrow column's surface, metres
   */
  public getStackedMasses(surfaceY = this.getLeftSurfaceY()): MassModel[] {
    const stacked: MassModel[] = [];
    let supportY = surfaceY;
    for (const mass of this.getMassesInShaft()) {
      if (mass.getBottomY() > supportY + CONTACT_TOLERANCE) {
        break;
      }
      stacked.push(mass);
      supportY = mass.getTopY();
    }
    return stacked;
  }

  /** True when no released weight, nor the water, is still moving. */
  public isSettled(): boolean {
    return (
      this.surfaceSpeed < SETTLED_SPEED &&
      this.masses.every((mass) => Math.abs(mass.velocityProperty.value) < SETTLED_SPEED)
    );
  }

  /** True if the block's footprint overlaps the narrow opening that accepts weights. */
  public isOverLeftOpening(mass: MassModel): boolean {
    const bounds = mass.getBounds();
    return (
      bounds.maxX > LEFT_CHAMBER_CENTER_X - CHAMBER_LEFT_OPENING_WIDTH / 2 &&
      bounds.minX < LEFT_CHAMBER_CENTER_X + CHAMBER_LEFT_OPENING_WIDTH / 2
    );
  }

  /**
   * Resolves a released mass.
   *
   * Only the narrow left shaft accepts a weight, and it is exactly as wide as
   * one, so a block let go over it is lined up with it. A block released
   * underground elsewhere is returned to the grass instead of becoming an
   * invisible load on the press.
   */
  public releaseMass(mass: MassModel): void {
    if (this.isOverLeftOpening(mass)) {
      mass.positionProperty.value = new Vector2(LEFT_CHAMBER_CENTER_X, mass.getBottomY());
    } else if (mass.getBottomY() < TOP_OF_GRASS) {
      mass.setBottomY(TOP_OF_GRASS);
      mass.velocityProperty.value = 0;
    }
  }

  public override step(dt: number, context: PressureContext): void {
    const previousHeight = this.leftColumnHeightProperty.value;

    // Carried through the sub-steps as a number and written back once: each write
    // to the Property rebuilds the water's outline with polygon unions.
    let height = previousHeight;
    for (let i = 0; i < MASS_SUB_STEPS; i++) {
      height = this.stepMasses(dt / MASS_SUB_STEPS, height, context);
    }

    if (this.getStackedMasses(CHAMBER_OPENING_FLOOR_Y + height).length === 0) {
      // Nothing pressing: ease back to level. See the class comment on why this
      // is a relaxation rather than an oscillation.
      height += (RESTING_COLUMN_HEIGHT - height) * (1 - Math.exp(-RELAXATION_RATE * dt));
    }

    this.leftColumnHeightProperty.value = height;
    this.surfaceSpeed = dt > 0 ? Math.abs(height - previousHeight) / dt : 0;
  }

  /**
   * Integrates the masses for one sub-step: free blocks fall under gravity, and
   * the stack resting on the water balances its weight against the head of the
   * wide column.
   *
   * @returns the narrow column's height afterwards, metres
   */
  private stepMasses(dt: number, columnHeight: number, context: PressureContext): number {
    const gravity = context.gravity;
    const stacked = this.getStackedMasses(CHAMBER_OPENING_FLOOR_Y + columnHeight);

    for (const mass of this.masses) {
      if (stacked.includes(mass) || mass.isDraggingProperty.value) {
        continue;
      }
      const isOverShaft = this.isOverLeftOpening(mass);
      if (isOverShaft || mass.getBottomY() > TOP_OF_GRASS) {
        const velocity = mass.velocityProperty.value - gravity * dt;
        const nextY = mass.getBottomY() + velocity * dt;
        // Over the open shaft there is no ground to land on; what stops the block
        // is the water, or another block, once it joins the stack.
        const hasLanded = !isOverShaft && nextY <= TOP_OF_GRASS;
        mass.velocityProperty.value = hasLanded ? 0 : velocity;
        mass.setBottomY(hasLanded ? TOP_OF_GRASS : nextY);
      } else {
        mass.velocityProperty.value = 0;
      }
    }

    return this.stepStack(stacked, dt, columnHeight, context);
  }

  /**
   * Moves the stack as one body, with the narrow column's surface held under it.
   *
   * @returns the narrow column's height afterwards, metres
   */
  private stepStack(stacked: readonly MassModel[], dt: number, columnHeight: number, context: PressureContext): number {
    const bottomMass = stacked[0];
    if (!bottomMass) {
      return columnHeight;
    }
    const gravity = context.gravity;
    const totalMass = stacked.reduce((sum, mass) => sum + mass.mass, 0);

    // A block that has just landed brings its momentum with it.
    const momentum = stacked.reduce((sum, mass) => sum + mass.mass * mass.velocityProperty.value, 0);

    // ρgh is a pressure, not a force — the contact area is missing. Upstream has
    // the same gap, and correcting it here would change the tuning of the whole
    // scene, so it is inherited and recorded in doc/model.md rather than fixed
    // in isolation.
    const head = CHAMBER_OPENING_FLOOR_Y + getRightColumnHeight(columnHeight) - bottomMass.getBottomY();
    const pressureForce = context.fluidDensity * gravity * head;
    const acceleration = (-totalMass * gravity + pressureForce) / totalMass;
    let velocity = (momentum / totalMass + acceleration * dt) * Math.exp(-STACK_DAMPING_RATE * dt);
    let bottomY = bottomMass.getBottomY() + velocity * dt;

    // The shaft ends where the chamber begins. Below that the block would have
    // nothing to push against, so the narrow column can empty but not go negative.
    if (bottomY <= CHAMBER_OPENING_FLOOR_Y) {
      bottomY = CHAMBER_OPENING_FLOOR_Y;
      velocity = 0;
    }

    // Everything above rides on the block below it.
    let supportY = bottomY;
    for (const mass of stacked) {
      mass.velocityProperty.value = velocity;
      mass.setBottomY(supportY);
      supportY = mass.getTopY();
    }

    return Math.min(RESTING_COLUMN_HEIGHT, bottomY - CHAMBER_OPENING_FLOOR_Y);
  }

  public override reset(): void {
    this.leftColumnHeightProperty.reset();
    for (const mass of this.masses) {
      mass.reset();
    }
    this.surfaceSpeed = 0;
  }
}
