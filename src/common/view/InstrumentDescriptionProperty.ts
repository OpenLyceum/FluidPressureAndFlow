import {
  DerivedProperty,
  DynamicProperty,
  type EnumerationProperty,
  PatternStringProperty,
  type TReadOnlyProperty,
} from "scenerystack/axon";
import type { Vector2 } from "scenerystack/dot";
import { type Node, PEER_DESCRIPTION_SIBLING, PEER_PRIMARY_SIBLING } from "scenerystack/scenery";
import { StringManager } from "../../i18n/StringManager.js";
import { formatValue, type UnitSystem } from "../model/units.js";

/**
 * Gives a Node a description that may change while the Node is being moved, and
 * has screen readers read it when the Node takes focus.
 *
 * `accessibleHelpText` must not be used for this: every change to it rebuilds the
 * Node's DOM element, and the blur that follows cancels a KeyboardDragListener
 * after its first step. `descriptionContent` updates the text in place.
 */
export function addLiveDescription(node: Node, descriptionProperty: TReadOnlyProperty<string>): void {
  node.mutate({
    descriptionTagName: "p",
    descriptionContent: descriptionProperty,
    appendDescription: true,
  });
  node.addAriaDescribedbyAssociation({
    otherNode: node,
    thisElementName: PEER_PRIMARY_SIBLING,
    otherElementName: PEER_DESCRIPTION_SIBLING,
  });
}

/** Live measurements and SI probe coordinates, converted to the selected display units. */
export class InstrumentDescriptionProperty extends PatternStringProperty<
  Record<"reading" | "x" | "y" | "units", TReadOnlyProperty<string>>
> {
  private readonly disposeDescription: () => void;

  public constructor(
    readingProperty: TReadOnlyProperty<string>,
    positionProperty: TReadOnlyProperty<Vector2>,
    unitSystemProperty: EnumerationProperty<UnitSystem>,
    isMeter = false,
  ) {
    const strings = StringManager.getInstance();
    const a11y = strings.getCommonA11yStrings();
    const unitLabels = strings.getUnitLabelStrings();
    const common = strings.getCommonStrings();
    const formattedReadingProperty = new DerivedProperty(
      [readingProperty, common.unknownValueStringProperty, a11y.noReadingStringProperty],
      (value, unknown, noReading) => (value === unknown ? noReading : value),
    );
    const xProperty = new DerivedProperty([positionProperty, unitSystemProperty], (position, system) =>
      formatValue(system.distance, position.x),
    );
    const yProperty = new DerivedProperty([positionProperty, unitSystemProperty], (position, system) =>
      formatValue(system.distance, position.y),
    );
    const unitsSourceProperty = new DerivedProperty(
      [unitSystemProperty],
      (system) => system.labels(unitLabels).distanceStringProperty,
    );
    const unitsProperty = new DynamicProperty<string, string, TReadOnlyProperty<string>>(unitsSourceProperty);
    super(isMeter ? a11y.meterDescriptionPatternStringProperty : a11y.instrumentDescriptionPatternStringProperty, {
      reading: formattedReadingProperty,
      x: xProperty,
      y: yProperty,
      units: unitsProperty,
    });
    this.disposeDescription = () => {
      formattedReadingProperty.dispose();
      xProperty.dispose();
      yProperty.dispose();
      unitsProperty.dispose();
      unitsSourceProperty.dispose();
    };
  }

  public override dispose(): void {
    super.dispose();
    this.disposeDescription();
  }
}
