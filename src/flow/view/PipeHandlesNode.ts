import { Shape } from "scenerystack/kite";
import { PIPE_HANDLES_NODE_SETTINGS } from "../../FluidPressureAndFlowConstants.js";
/**
 * PipeHandlesNode.ts
 *
 * Grab handles on the pipe wall: bitmap handles on the spline middle, and
 * larger handles at the screen edges that drag the whole end cross-section up
 * and down — matching the PhET HTML5 interaction and artwork.
 */

import {
  DerivedProperty,
  type EnumerationProperty,
  Multilink,
  PatternStringProperty,
  Property,
  type TReadOnlyProperty,
} from "scenerystack/axon";
import { Bounds2, Vector2 } from "scenerystack/dot";
import type { ModelViewTransform2 } from "scenerystack/phetcommon";
import { DragListener, Image, KeyboardDragListener, Node } from "scenerystack/scenery";
import { AccessibleDraggableOptions } from "scenerystack/scenery-phet";
import { formatValue, type UnitLabelGroups, type UnitSystem } from "../../common/model/units.js";
import { addLiveDescription } from "../../common/view/InstrumentDescriptionProperty.js";
import { handleWithBarImage } from "../../common/view/images.js";
import { SHIFT_KEY_SPEED_DIVISOR } from "../../FluidPressureAndFlowConstants.js";
import { MAX_PIPE_Y, MIN_PIPE_HEIGHT, MIN_PIPE_Y, type Pipe } from "../model/Pipe.js";
import type { PipeCrossSection } from "../model/PipeCrossSection.js";
import type { PipeNode } from "./PipeNode.js";
import { PIPE_HEAD_X_SCALE } from "./pipeEndLayout.js";

/** Scale applied to every handle bitmap, tracking the pipe artwork it sits on. */
const HANDLE_IMAGE_SCALE: number = PIPE_HANDLES_NODE_SETTINGS.HANDLE_IMAGE_SCALE;

/** Horizontal inset of the left main drag handle from the layout edge. */
const LEFT_MAIN_HANDLE_INSET: number = PIPE_HANDLES_NODE_SETTINGS.LEFT_MAIN_HANDLE_INSET;

/** Horizontal inset of the right main drag handle from the layout edge. */
const RIGHT_MAIN_HANDLE_INSET: number = PIPE_HANDLES_NODE_SETTINGS.RIGHT_MAIN_HANDLE_INSET;

/** Extra touch width on each side of a main handle. */
const MAIN_HANDLE_TOUCH_X_EXPAND: number = PIPE_HANDLES_NODE_SETTINGS.MAIN_HANDLE_TOUCH_X_EXPAND;

/** Extra touch height below a main handle. */
const MAIN_HANDLE_TOUCH_Y_EXPAND: number = PIPE_HANDLES_NODE_SETTINGS.MAIN_HANDLE_TOUCH_Y_EXPAND;

/** Extra touch width on each side of a middle or rim handle. */
const VERTICAL_HANDLE_TOUCH_X_EXPAND: number = PIPE_HANDLES_NODE_SETTINGS.VERTICAL_HANDLE_TOUCH_X_EXPAND;

/** Extra touch height below a top vertical handle, which has no room to grow upward. */
const TOP_HANDLE_TOUCH_BOTTOM_EXPAND: number = PIPE_HANDLES_NODE_SETTINGS.TOP_HANDLE_TOUCH_BOTTOM_EXPAND;

/** Extra touch height above a bottom vertical handle. */
const BOTTOM_HANDLE_TOUCH_TOP_EXPAND: number = PIPE_HANDLES_NODE_SETTINGS.BOTTOM_HANDLE_TOUCH_TOP_EXPAND;

/** Extra touch height below a bottom vertical handle. */
const BOTTOM_HANDLE_TOUCH_BOTTOM_EXPAND: number = PIPE_HANDLES_NODE_SETTINGS.BOTTOM_HANDLE_TOUCH_BOTTOM_EXPAND;

/** Extra touch height below the main handle's image, beyond MAIN_HANDLE_TOUCH_Y_EXPAND. */
const MAIN_HANDLE_TOUCH_TOP_INSET: number = PIPE_HANDLES_NODE_SETTINGS.MAIN_HANDLE_TOUCH_TOP_INSET;

/** View-pixel gap between a pipe-head rim and its rim handle. */
const RIM_HANDLE_OFFSET: number = PIPE_HANDLES_NODE_SETTINGS.RIM_HANDLE_OFFSET;

/** Distance from a pipe-head image's mouth edge to its brown rim centre, bitmap pixels. */
const RIM_HANDLE_X_INSET: number = PIPE_HANDLES_NODE_SETTINGS.RIM_HANDLE_X_INSET;

/** Metres the handle moves per arrow-key press. */
const KEYBOARD_DRAG_SPEED: number = PIPE_HANDLES_NODE_SETTINGS.KEYBOARD_DRAG_SPEED;

export type PipeHandlesNodeOptions = {
  readonly layoutBounds: Bounds2;
  readonly unitSystemProperty: EnumerationProperty<UnitSystem>;
  readonly unitLabelGroups: UnitLabelGroups;
};

/** Patterns that name and describe a handle; see the `a11y.flow.controls` string group. */
export type PipeHandleStrings = {
  readonly pipeHandleTopPatternStringProperty: TReadOnlyProperty<string>;
  readonly pipeHandleBottomPatternStringProperty: TReadOnlyProperty<string>;
  readonly pipeHandleDescriptionPatternStringProperty: TReadOnlyProperty<string>;
};

/** What a screen reader is told about one handle. */
type HandleAccessibility = {
  readonly nameProperty: TReadOnlyProperty<string>;
  readonly descriptionProperty: TReadOnlyProperty<string>;
};

export class PipeHandlesNode extends Node {
  private readonly disposePipeHandlesNode: () => void;

  public constructor(
    pipe: Pipe,
    pipeNode: PipeNode,
    modelViewTransform: ModelViewTransform2,
    strings: PipeHandleStrings,
    options: PipeHandlesNodeOptions,
  ) {
    super();

    const disposers: Array<() => void> = [];
    const leftSection = pipe.crossSections[0] as PipeCrossSection;
    const rightSection = pipe.crossSections[pipe.crossSections.length - 1] as PipeCrossSection;
    const lastIndex = pipe.crossSections.length - 1;

    const leftMainHandle = createMainHandleImage();
    leftMainHandle.x = options.layoutBounds.minX - LEFT_MAIN_HANDLE_INSET;
    this.addChild(leftMainHandle);
    createMainDragListener(leftMainHandle, leftSection, pipeNode.leftPipeFront, modelViewTransform, disposers);

    const rightMainHandle = createMainHandleImage();
    rightMainHandle.x = options.layoutBounds.maxX - RIGHT_MAIN_HANDLE_INSET;
    this.addChild(rightMainHandle);
    createMainDragListener(rightMainHandle, rightSection, pipeNode.rightPipe, modelViewTransform, disposers);

    for (let index = 0; index < pipe.crossSections.length; index++) {
      const section = pipe.crossSections[index] as PipeCrossSection;
      const pipeHead = index === 0 ? pipeNode.leftPipeFront : index === lastIndex ? pipeNode.rightPipe : null;

      for (const isTop of [true, false]) {
        const accessibility = createHandleAccessibility(
          section,
          isTop,
          { index: index + 1, total: pipe.crossSections.length },
          strings,
          options,
          disposers,
        );
        const config = {
          isTop: isTop,
          moved: isTop ? section.topYProperty : section.bottomYProperty,
          limit: isTop ? section.bottomYProperty : section.topYProperty,
        };
        this.addChild(
          pipeHead
            ? createRimHandle(
                section,
                pipeHead,
                modelViewTransform,
                accessibility,
                disposers,
                pipe.shapeVersionProperty,
                config,
              )
            : createMiddleHandle(section, modelViewTransform, accessibility, disposers, config),
        );
      }
    }

    const syncMainHandleY = () => {
      leftMainHandle.top = pipeNode.leftPipeFront.centerY;
      rightMainHandle.top = pipeNode.rightPipe.centerY;
    };
    const mainHandleMultilink = Multilink.multilinkAny([pipe.shapeVersionProperty], syncMainHandleY);
    syncMainHandleY();

    this.disposePipeHandlesNode = () => {
      const ownedChildren = [...this.children];
      mainHandleMultilink.dispose();
      for (const dispose of disposers) {
        dispose();
      }
      for (const child of ownedChildren) {
        child.disposeSubtree();
      }
    };
  }

  public override dispose(): void {
    this.disposePipeHandlesNode();
    super.dispose();
  }
}

function createMainHandleImage(): Image {
  const handle = new Image(handleWithBarImage, {
    cursor: "pointer",
    scale: HANDLE_IMAGE_SCALE,
  });
  const bounds = handle.localBounds;
  handle.touchArea = new Bounds2(
    bounds.minX - MAIN_HANDLE_TOUCH_X_EXPAND,
    bounds.minY + MAIN_HANDLE_TOUCH_TOP_INSET,
    bounds.maxX + MAIN_HANDLE_TOUCH_X_EXPAND,
    bounds.maxY + MAIN_HANDLE_TOUCH_Y_EXPAND,
  );
  return handle;
}

/** Touch area for a vertical (middle or rim) handle, wider than the bitmap and biased toward its free side. */
function createVerticalHandleTouchArea(image: Image, isTop: boolean): Bounds2 {
  return isTop
    ? new Bounds2(
        image.localBounds.minX - VERTICAL_HANDLE_TOUCH_X_EXPAND,
        image.localBounds.minY,
        image.localBounds.maxX + VERTICAL_HANDLE_TOUCH_X_EXPAND,
        image.localBounds.maxY + TOP_HANDLE_TOUCH_BOTTOM_EXPAND,
      )
    : new Bounds2(
        image.localBounds.minX - VERTICAL_HANDLE_TOUCH_X_EXPAND,
        image.localBounds.minY + BOTTOM_HANDLE_TOUCH_TOP_EXPAND,
        image.localBounds.maxX + VERTICAL_HANDLE_TOUCH_X_EXPAND,
        image.localBounds.maxY + BOTTOM_HANDLE_TOUCH_BOTTOM_EXPAND,
      );
}

/**
 * The main handle moves a whole end cross-section without changing its height, so
 * the drag is expressed as the cross-section's centre in model coordinates and the
 * two walls are carried along at their existing separation.
 */
function createMainDragListener(
  handle: Image,
  section: PipeCrossSection,
  pipeHeadNode: Node,
  modelViewTransform: ModelViewTransform2,
  disposers: Array<() => void>,
): void {
  const centerY = () => (section.topYProperty.value + section.bottomYProperty.value) / 2;
  const halfHeight = () => (section.topYProperty.value - section.bottomYProperty.value) / 2;

  // The centre is clamped rather than each wall, so a section driven into the top or
  // bottom of the pipe's range stops there instead of being squashed against it.
  const constrain = (point: Vector2): Vector2 => {
    const half = halfHeight();
    return new Vector2(section.x, Math.max(MIN_PIPE_Y + half, Math.min(MAX_PIPE_Y - half, point.y)));
  };

  const dragPositionProperty = new Property(new Vector2(section.x, centerY()));
  let isSyncing = false;

  const syncToModel = (point: Vector2) => {
    if (isSyncing) {
      return;
    }
    isSyncing = true;
    const half = halfHeight();
    // Written in the direction of travel, so the half-updated state in between never
    // has the walls closer together than the middle handles will allow.
    if (point.y > centerY()) {
      section.topYProperty.value = point.y + half;
      section.bottomYProperty.value = point.y - half;
    } else {
      section.bottomYProperty.value = point.y - half;
      section.topYProperty.value = point.y + half;
    }
    handle.top = pipeHeadNode.centerY;
    isSyncing = false;
  };
  dragPositionProperty.link(syncToModel);

  // The section also moves when its own rim handles are dragged, and the drag offset
  // is measured from this property, so it has to follow those too.
  const syncFromModel = () => {
    if (isSyncing) {
      return;
    }
    isSyncing = true;
    dragPositionProperty.value = new Vector2(section.x, centerY());
    isSyncing = false;
  };
  const sectionMultilink = Multilink.multilinkAny([section.topYProperty, section.bottomYProperty], syncFromModel);

  const dragListener = new DragListener({
    positionProperty: dragPositionProperty,
    transform: modelViewTransform,
    useParentOffset: true,
    mapPosition: constrain,
  });
  handle.addInputListener(dragListener);

  disposers.push(() => {
    sectionMultilink.dispose();
    dragPositionProperty.unlink(syncToModel);
    dragListener.dispose();
    dragPositionProperty.dispose();
  });
}

/** Names one handle by its place on the pipe, and describes where it has put the wall. */
function createHandleAccessibility(
  section: PipeCrossSection,
  isTop: boolean,
  place: { readonly index: number; readonly total: number },
  strings: PipeHandleStrings,
  options: PipeHandlesNodeOptions,
  disposers: Array<() => void>,
): HandleAccessibility {
  const { unitSystemProperty, unitLabelGroups } = options;
  const nameProperty = new PatternStringProperty(
    isTop ? strings.pipeHandleTopPatternStringProperty : strings.pipeHandleBottomPatternStringProperty,
    { index: place.index, total: place.total },
  );
  const wallYProperty = new DerivedProperty(
    [isTop ? section.topYProperty : section.bottomYProperty, unitSystemProperty],
    (y, system) => formatValue(system.distance, y),
  );
  const heightProperty = new DerivedProperty(
    [section.topYProperty, section.bottomYProperty, unitSystemProperty],
    (topY, bottomY, system) => formatValue(system.distance, topY - bottomY),
  );
  const unitsProperty = new DerivedProperty(
    [
      unitSystemProperty,
      unitLabelGroups.metric.distanceStringProperty,
      unitLabelGroups.atmospheres.distanceStringProperty,
      unitLabelGroups.english.distanceStringProperty,
    ],
    (system) => system.labels(unitLabelGroups).distanceStringProperty.value,
  );
  const descriptionProperty = new PatternStringProperty(strings.pipeHandleDescriptionPatternStringProperty, {
    y: wallYProperty,
    height: heightProperty,
    units: unitsProperty,
  });
  disposers.push(() => {
    descriptionProperty.dispose();
    unitsProperty.dispose();
    heightProperty.dispose();
    wallYProperty.dispose();
    nameProperty.dispose();
  });
  return { nameProperty, descriptionProperty };
}

function createHandleImage(isTop: boolean): Image {
  return new Image(handleWithBarImage, {
    cursor: "ns-resize",
    scale: HANDLE_IMAGE_SCALE,
    rotation: isTop ? Math.PI : 0,
  });
}

function createMiddleHandle(
  section: PipeCrossSection,
  modelViewTransform: ModelViewTransform2,
  accessibility: HandleAccessibility,
  disposers: Array<() => void>,
  config: {
    readonly isTop: boolean;
    readonly moved: PipeCrossSection["topYProperty"];
    readonly limit: PipeCrossSection["topYProperty"];
  },
): Node {
  const image = createHandleImage(config.isTop);
  image.touchArea = createVerticalHandleTouchArea(image, config.isTop);

  const wrapper = new Node({
    children: [image],
    ...AccessibleDraggableOptions,
    focusHighlight: Shape.bounds(image.bounds.dilated(5)),
    accessibleName: accessibility.nameProperty,
  });

  addLiveDescription(wrapper, accessibility.descriptionProperty);
  attachVerticalDrag(wrapper, section, modelViewTransform, accessibility.descriptionProperty, config, disposers);

  const syncFromModel = (y: number) => {
    wrapper.centerX = modelViewTransform.modelToViewX(section.x);
    // The free end of the bar attaches to the wall; the grip stays outside the fluid.
    const wallY = modelViewTransform.modelToViewY(y);
    if (config.isTop) {
      wrapper.bottom = wallY;
    } else {
      wrapper.top = wallY;
    }
  };
  config.moved.link(syncFromModel);
  disposers.push(() => config.moved.unlink(syncFromModel));

  return wrapper;
}

function createRimHandle(
  section: PipeCrossSection,
  pipeHead: Node,
  modelViewTransform: ModelViewTransform2,
  accessibility: HandleAccessibility,
  disposers: Array<() => void>,
  shapeVersionProperty: Pipe["shapeVersionProperty"],
  config: {
    readonly isTop: boolean;
    readonly moved: PipeCrossSection["topYProperty"];
    readonly limit: PipeCrossSection["topYProperty"];
  },
): Node {
  const image = createHandleImage(config.isTop);
  image.touchArea = createVerticalHandleTouchArea(image, config.isTop);

  const wrapper = new Node({
    children: [image],
    ...AccessibleDraggableOptions,
    focusHighlight: Shape.bounds(image.bounds.dilated(5)),
    accessibleName: accessibility.nameProperty,
  });

  addLiveDescription(wrapper, accessibility.descriptionProperty);
  attachVerticalDrag(wrapper, section, modelViewTransform, accessibility.descriptionProperty, config, disposers);

  const syncRimPosition = () => {
    const rimOffset = RIM_HANDLE_X_INSET * PIPE_HEAD_X_SCALE;
    wrapper.centerX = modelViewTransform.modelToViewX(section.x) + (section.x < 0 ? -rimOffset : rimOffset);
    if (config.isTop) {
      wrapper.bottom = pipeHead.top + RIM_HANDLE_OFFSET;
    } else {
      wrapper.top = pipeHead.bottom - RIM_HANDLE_OFFSET;
    }
  };

  const rimMultilink = Multilink.multilinkAny(
    [shapeVersionProperty, section.topYProperty, section.bottomYProperty],
    syncRimPosition,
  );
  syncRimPosition();
  disposers.push(() => rimMultilink.dispose());

  return wrapper;
}

function attachVerticalDrag(
  wrapper: Node,
  section: PipeCrossSection,
  modelViewTransform: ModelViewTransform2,
  descriptionProperty: TReadOnlyProperty<string>,
  config: {
    readonly isTop: boolean;
    readonly moved: PipeCrossSection["topYProperty"];
    readonly limit: PipeCrossSection["topYProperty"];
  },
  disposers: Array<() => void>,
): void {
  const constrain = (point: Vector2): Vector2 => {
    const y = config.isTop
      ? Math.max(config.limit.value + MIN_PIPE_HEIGHT, Math.min(MAX_PIPE_Y, point.y))
      : Math.max(MIN_PIPE_Y, Math.min(config.limit.value - MIN_PIPE_HEIGHT, point.y));
    return new Vector2(section.x, y);
  };

  const dragPositionProperty = new Property(new Vector2(section.x, config.moved.value));
  let isSyncing = false;

  const syncToModel = (point: Vector2) => {
    if (isSyncing) {
      return;
    }
    isSyncing = true;
    config.moved.value = point.y;
    isSyncing = false;
  };
  dragPositionProperty.link(syncToModel);

  // The wall this handle owns also moves when the main handle slides the whole
  // cross-section, and the drag offset is measured from this property, so it has to
  // follow the model as well as drive it.
  const syncFromModel = (y: number) => {
    if (isSyncing) {
      return;
    }
    isSyncing = true;
    dragPositionProperty.value = new Vector2(section.x, y);
    isSyncing = false;
  };
  config.moved.link(syncFromModel);

  const limitListener = () => {
    const constrained = constrain(new Vector2(section.x, config.moved.value));
    if (constrained.y !== config.moved.value) {
      config.moved.value = constrained.y;
    }
  };
  config.limit.link(limitListener);

  const dragBoundsProperty = new Property(new Bounds2(section.x, MIN_PIPE_Y, section.x, MAX_PIPE_Y));

  const announceResult = () => wrapper.addAccessibleContextResponse(descriptionProperty.value);

  // `useParentOffset` measures the grab offset against dragPositionProperty through
  // the transform. The wrapper is placed by its bar tip or against a pipe rim, so its
  // origin is not the point being dragged.
  const dragListener = new DragListener({
    positionProperty: dragPositionProperty,
    transform: modelViewTransform,
    useParentOffset: true,
    dragBoundsProperty: dragBoundsProperty,
    mapPosition: constrain,
    end: announceResult,
  });
  wrapper.addInputListener(dragListener);

  const keyboardDragListener = new KeyboardDragListener({
    positionProperty: dragPositionProperty,
    transform: modelViewTransform,
    dragBoundsProperty: dragBoundsProperty,
    mapPosition: constrain,
    dragSpeed: modelViewTransform.modelToViewDeltaX(KEYBOARD_DRAG_SPEED),
    shiftDragSpeed: modelViewTransform.modelToViewDeltaX(KEYBOARD_DRAG_SPEED) / SHIFT_KEY_SPEED_DIVISOR,
    end: announceResult,
  });
  wrapper.addInputListener(keyboardDragListener);

  disposers.push(() => {
    dragPositionProperty.unlink(syncToModel);
    config.moved.unlink(syncFromModel);
    config.limit.unlink(limitListener);
    dragListener.dispose();
    keyboardDragListener.dispose();
    dragPositionProperty.dispose();
    dragBoundsProperty.dispose();
  });
}
