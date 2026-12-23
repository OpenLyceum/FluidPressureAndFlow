import { Shape } from "scenerystack/kite";
import { HOSE_NODE_SETTINGS } from "../../FluidPressureAndFlowConstants.js";
/**
 * HoseNode.ts
 *
 * The optional hose: a U-shaped green pipe from the tank's outlet to a nozzle
 * the student can raise, lower and aim. Geometry follows PhET's HTML5 port
 * (Kite arcs via createTopShape / createBottomShape); nozzle and spout-handle
 * imagery match the same port.
 */

import { DerivedProperty, Multilink, Property, type TReadOnlyProperty } from "scenerystack/axon";
import { Bounds2, Vector2, Vector2Property } from "scenerystack/dot";
import type { ModelViewTransform2 } from "scenerystack/phetcommon";
import { DragListener, Image, KeyboardDragListener, Node, Path } from "scenerystack/scenery";
import { AccessibleDraggableOptions } from "scenerystack/scenery-phet";
import { handleImage, nozzleImage, spoutHandleImage } from "../../common/view/images.js";
import FluidPressureAndFlowColors from "../../FluidPressureAndFlowColors.js";
import { SHIFT_KEY_SPEED_DIVISOR } from "../../FluidPressureAndFlowConstants.js";
import { HOSE_OUTLET_X, type Hose, MAX_HOSE_OUTLET_Y } from "../model/Hose.js";
import {
  computeHoseLayout,
  getHoseHeightHandlePoint,
  getHoseMouthPoint,
  getMinOutletY,
  HOSE_LAYOUT_WIDTH,
} from "../model/HoseGeometry.js";
import type { WaterTower } from "../model/WaterTower.js";

/** Scale for the height and spout drag handles. */
const HANDLE_SCALE: number = HOSE_NODE_SETTINGS.HANDLE_SCALE;

/** Scale for the nozzle bitmap. */
const NOZZLE_SCALE: number = HOSE_NODE_SETTINGS.NOZZLE_SCALE;

/** Scale for the spout rotation handle. */
const SPOUT_HANDLE_SCALE: number = HOSE_NODE_SETTINGS.SPOUT_HANDLE_SCALE;

/** Radius of grab padding around the spout handle, view pixels. */
const SPOUT_HANDLE_HIT_PADDING: number = HOSE_NODE_SETTINGS.SPOUT_HANDLE_HIT_PADDING;

/** Metres the nozzle moves per arrow-key press. */
const KEYBOARD_DRAG_SPEED: number = HOSE_NODE_SETTINGS.KEYBOARD_DRAG_SPEED;

/** Radians the nozzle swings per arrow-key press. */
const KEYBOARD_ANGLE_SPEED: number = HOSE_NODE_SETTINGS.KEYBOARD_ANGLE_SPEED;

export class HoseNode extends Node {
  private readonly disposeHoseNode: () => void;

  public constructor(
    hose: Hose,
    waterTower: WaterTower,
    modelViewTransform: ModelViewTransform2,
    heightAccessibleName: TReadOnlyProperty<string>,
    angleAccessibleName: TReadOnlyProperty<string>,
  ) {
    super();

    const hoseViewWidth = Math.abs(modelViewTransform.modelToViewDeltaY(HOSE_LAYOUT_WIDTH));

    const pipe = new Path(null, {
      fill: FluidPressureAndFlowColors.hoseFillColorProperty,
      stroke: FluidPressureAndFlowColors.hoseStrokeColorProperty,
      lineWidth: 1,
    });

    const heightHandle = new Image(handleImage, {
      rotation: Math.PI,
      scale: HANDLE_SCALE,
      cursor: "ns-resize",
      ...AccessibleDraggableOptions,
      accessibleName: heightAccessibleName,
    });
    heightHandle.focusHighlight = Shape.bounds(heightHandle.localBounds.dilated(5 / HANDLE_SCALE));
    heightHandle.touchArea = heightHandle.localBounds.dilatedXY(
      HOSE_NODE_SETTINGS.HEIGHT_HANDLE_X_DILATION,
      HOSE_NODE_SETTINGS.HEIGHT_HANDLE_Y_DILATION,
    );

    const nozzle = new Image(nozzleImage, { scale: NOZZLE_SCALE });
    // Bottom-centre of the bitmap is where the green hose meets the grey nozzle.
    nozzle.left = -nozzle.width / 2;
    nozzle.bottom = 0;

    const spoutHandle = new Node({
      children: [new Image(spoutHandleImage, { scale: SPOUT_HANDLE_SCALE })],
      cursor: "pointer",
      ...AccessibleDraggableOptions,
      accessibleName: angleAccessibleName,
    });
    spoutHandle.focusHighlight = Shape.bounds(spoutHandle.localBounds.dilated(5));
    spoutHandle.touchArea = spoutHandle.localBounds.dilated(SPOUT_HANDLE_HIT_PADDING);
    spoutHandle.bottom = nozzle.bottom;
    spoutHandle.left = nozzle.right - HOSE_NODE_SETTINGS.CONSTRUCTOR_LEFT_OFFSET;

    const spoutAndNozzle = new Node({ children: [nozzle, spoutHandle] });

    this.children = [pipe, heightHandle, spoutAndNozzle];

    const layout = () => {
      const base = waterTower.baseCenterProperty.value;
      const holeX = base.x + waterTower.getRadius();
      const outlet = hose.getOutletPosition();
      const angle = hose.angleProperty.value;
      const pivotX = outlet.x - holeX;
      const pivotY = outlet.y - base.y;
      const hoseLayout = computeHoseLayout(pivotX, pivotY, angle);

      pipe.shape = modelViewTransform.modelToViewShape(hose.getPipeShape(waterTower.getHolePosition()));

      const handlePoint = getHoseHeightHandlePoint(hoseLayout, holeX, base.y);
      const handleView = modelViewTransform.modelToViewPosition(handlePoint);
      heightHandle.centerX = handleView.x;
      heightHandle.bottom = handleView.y + hoseViewWidth / 2;

      const mouthPoint = getHoseMouthPoint(hoseLayout, holeX, base.y);
      const mouthView = modelViewTransform.modelToViewPosition(mouthPoint);
      spoutAndNozzle.rotation = hoseLayout.angleWithVertical;
      spoutAndNozzle.x = mouthView.x;
      spoutAndNozzle.y = mouthView.y;
    };

    const layoutMultilink = Multilink.multilinkAny(
      [hose.outletYProperty, hose.angleProperty, waterTower.baseCenterProperty, waterTower.capacityProperty],
      layout,
    );

    // ── Height handle: moves the nozzle up and down ───────────────────────────
    const heightPositionProperty = new Property(new Vector2(HOSE_OUTLET_X, hose.outletYProperty.value));
    const applyHeight = (position: Vector2) => {
      hose.outletYProperty.value = position.y;
    };
    heightPositionProperty.link(applyHeight);
    const syncHeight = (y: number) => {
      if (heightPositionProperty.value.y !== y) {
        heightPositionProperty.value = new Vector2(HOSE_OUTLET_X, y);
      }
    };
    hose.outletYProperty.link(syncHeight);

    const heightBoundsProperty = new DerivedProperty([hose.angleProperty], (angle) => {
      const minY = getMinOutletY(angle);
      return new Bounds2(HOSE_OUTLET_X, minY, HOSE_OUTLET_X, MAX_HOSE_OUTLET_Y);
    });
    // A change in aim can raise the minimum safe altitude even without a drag.
    const constrainHeight = (bounds: Bounds2) => {
      heightPositionProperty.value = bounds.closestPointTo(heightPositionProperty.value);
    };
    heightBoundsProperty.link(constrainHeight);

    const heightDragListener = new DragListener({
      positionProperty: heightPositionProperty,
      transform: modelViewTransform,
      useParentOffset: true,
      dragBoundsProperty: heightBoundsProperty,
    });
    heightHandle.addInputListener(heightDragListener);
    const heightKeyboardListener = new KeyboardDragListener({
      positionProperty: heightPositionProperty,
      transform: modelViewTransform,
      dragBoundsProperty: heightBoundsProperty,
      dragSpeed: modelViewTransform.modelToViewDeltaX(KEYBOARD_DRAG_SPEED),
      shiftDragSpeed: modelViewTransform.modelToViewDeltaX(KEYBOARD_DRAG_SPEED) / SHIFT_KEY_SPEED_DIVISOR,
    });
    heightHandle.addInputListener(heightKeyboardListener);

    // ── Angle handle: swings the nozzle between horizontal and vertical ───────
    const angleDragListener = new DragListener({
      drag: (event) => {
        const modelPoint = modelViewTransform.viewToModelPosition(this.globalToParentPoint(event.pointer.point));
        const outlet = hose.getOutletPosition();
        const direction = modelPoint.minus(outlet);
        hose.angleProperty.value = Math.max(0, Math.min(Math.PI / 2, Math.atan2(direction.y, direction.x)));
      },
    });
    spoutHandle.addInputListener(angleDragListener);

    // Drive angle through a Vector2Property so KeyboardDragListener never needs a
    // drag: callback (under fuzzBoard, stepTimer can fire after the pointer is
    // cleared and drag: would assert "pointer must be assigned").
    const anglePositionProperty = new Vector2Property(new Vector2(hose.angleProperty.value, 0));
    const angleDragBoundsProperty = new Property(new Bounds2(0, 0, Math.PI / 2, 0));
    const syncAngleFromPosition = (position: Vector2) => {
      hose.angleProperty.value = position.x;
    };
    const syncPositionFromAngle = (angle: number) => {
      if (anglePositionProperty.value.x !== angle) {
        anglePositionProperty.value = new Vector2(angle, 0);
      }
    };
    anglePositionProperty.lazyLink(syncAngleFromPosition);
    hose.angleProperty.lazyLink(syncPositionFromAngle);
    const angleKeyboardListener = new KeyboardDragListener({
      positionProperty: anglePositionProperty,
      dragBoundsProperty: angleDragBoundsProperty,
      keyboardDragDirection: "leftRight",
      dragSpeed: KEYBOARD_ANGLE_SPEED,
      shiftDragSpeed: KEYBOARD_ANGLE_SPEED / SHIFT_KEY_SPEED_DIVISOR,
    });
    spoutHandle.addInputListener(angleKeyboardListener);

    const updateVisibility = (isEnabled: boolean) => {
      this.visible = isEnabled;
      if (!isEnabled) {
        heightKeyboardListener.interrupt();
        angleKeyboardListener.interrupt();
      }
    };
    hose.isEnabledProperty.link(updateVisibility);

    this.disposeHoseNode = () => {
      layoutMultilink.dispose();
      heightPositionProperty.unlink(applyHeight);
      hose.outletYProperty.unlink(syncHeight);
      hose.isEnabledProperty.unlink(updateVisibility);
      heightBoundsProperty.unlink(constrainHeight);
      heightDragListener.dispose();
      heightKeyboardListener.dispose();
      heightBoundsProperty.dispose();
      heightPositionProperty.dispose();
      angleDragListener.dispose();
      anglePositionProperty.unlink(syncAngleFromPosition);
      hose.angleProperty.unlink(syncPositionFromAngle);
      angleKeyboardListener.dispose();
      anglePositionProperty.dispose();
      angleDragBoundsProperty.dispose();
      pipe.dispose();
      heightHandle.dispose();
      spoutAndNozzle.disposeSubtree();
    };
  }

  public override dispose(): void {
    this.disposeHoseNode();
    super.dispose();
  }
}
