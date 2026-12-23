/**
 * PressAnnouncer.ts
 *
 * Tells a screen reader what letting go of a weight did to the hydraulic press.
 *
 * The outcome is not known at the moment of release: the weight still has to fall
 * and the two columns have to come to rest. So this waits for the press to stay
 * settled, then reports both water levels once.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import type { Node } from "scenerystack/scenery";
import { formatValue, type UnitLabelGroups } from "../../common/model/units.js";
import { PRESS_ANNOUNCER_SETTINGS } from "../../FluidPressureAndFlowConstants.js";
import type { MassModel } from "../model/MassModel.js";
import type { UnderPressureModel } from "../model/UnderPressureModel.js";

type PressAnnouncerStrings = {
  readonly massSettledPatternStringProperty: TReadOnlyProperty<string>;
  readonly massOnGroundPatternStringProperty: TReadOnlyProperty<string>;
};

export class PressAnnouncer {
  private readonly model: UnderPressureModel;
  private readonly strings: PressAnnouncerStrings;
  private readonly unitLabelGroups: UnitLabelGroups;

  /** The weight last let go of, until its outcome has been announced. */
  private pending: { readonly mass: MassModel; readonly node: Node } | null = null;

  /** How long the press has been at rest since then, seconds. */
  private settledTime = 0;

  public constructor(model: UnderPressureModel, strings: PressAnnouncerStrings, unitLabelGroups: UnitLabelGroups) {
    this.model = model;
    this.strings = strings;
    this.unitLabelGroups = unitLabelGroups;
  }

  /** Call when a weight is let go. `node` is the one that will speak. */
  public massReleased(mass: MassModel, node: Node): void {
    this.pending = { mass, node };
    this.settledTime = 0;
  }

  public step(dt: number): void {
    if (!this.pending) {
      return;
    }
    const pool = this.model.chamberPool;
    const { mass, node } = this.pending;
    if (mass.isDraggingProperty.value || !pool.isSettled()) {
      this.settledTime = 0;
      return;
    }
    this.settledTime += dt;
    if (this.settledTime < PRESS_ANNOUNCER_SETTINGS.SETTLED_DURATION) {
      return;
    }
    this.pending = null;

    const pattern = pool.getStackedMasses().includes(mass)
      ? this.strings.massSettledPatternStringProperty
      : this.strings.massOnGroundPatternStringProperty;
    const system = this.model.unitSystemProperty.value;
    // Hundredths, because a light weight moves the wide column by less than a tenth.
    const distance = { factor: system.distance.factor, decimalPlaces: 2 };
    node.addAccessibleContextResponse(
      StringUtils.fillIn(pattern.value, {
        narrow: formatValue(distance, pool.getLeftSurfaceY()),
        wide: formatValue(distance, pool.getRightSurfaceY()),
        units: system.labels(this.unitLabelGroups).distanceStringProperty.value,
      }),
    );
  }

  public reset(): void {
    this.pending = null;
    this.settledTime = 0;
  }
}
