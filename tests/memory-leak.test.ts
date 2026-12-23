/**
 * Fleet-standard memory-leak regression suite (SceneryStackTemplate / QubitSketch pattern).
 *
 * Creates a disposable model object inside a function boundary, disposes it, forces
 * garbage collection via global.gc (--expose-gc in vitest.config.ts), then asserts via
 * WeakRef that the object was collected. V8 requires a function boundary (not merely
 * a block scope) so local strong references die when the helper returns.
 */

import { BooleanProperty, EnumerationProperty, NumberProperty, Property, StringProperty } from "scenerystack/axon";
import { Bounds2, Vector2 } from "scenerystack/dot";
import { ModelViewTransform2 } from "scenerystack/phetcommon";
import { Node } from "scenerystack/scenery";
import { describe, expect, it } from "vitest";
import { UnitSystem } from "../src/common/model/units.js";
import { BarometerNode } from "../src/common/view/BarometerNode.js";
import { FPAFRulerNode } from "../src/common/view/FPAFRulerNode.js";
import { InstrumentDescriptionProperty } from "../src/common/view/InstrumentDescriptionProperty.js";
import { SensorToolboxNode } from "../src/common/view/SensorToolboxNode.js";
import { SkyGroundNode } from "../src/common/view/SkyGroundNode.js";
import { UnitSlider } from "../src/common/view/UnitSlider.js";
import { VelocitySensorNode } from "../src/common/view/VelocitySensorNode.js";
import { DENSITY_RANGE, WATER_DENSITY } from "../src/FluidPressureAndFlowConstants.js";
import { FlowModel } from "../src/flow/model/FlowModel.js";
import { FluxMeterNode } from "../src/flow/view/FluxMeterNode.js";
import { GridInjectorNode } from "../src/flow/view/GridInjectorNode.js";
import { PipeHandlesNode } from "../src/flow/view/PipeHandlesNode.js";
import { PipeNode } from "../src/flow/view/PipeNode.js";
import { StringManager } from "../src/i18n/StringManager.js";
import { UnderPressureModel } from "../src/under-pressure/model/UnderPressureModel.js";
import { ChamberMassDropZoneNode } from "../src/under-pressure/view/ChamberMassDropZoneNode.js";
import { MassNode } from "../src/under-pressure/view/MassNode.js";
import { MysteryPoolControlsNode } from "../src/under-pressure/view/MysteryPoolControlsNode.js";
import { PoolFaucetsNode } from "../src/under-pressure/view/PoolFaucetsNode.js";
import { PoolGridNode } from "../src/under-pressure/view/PoolGridNode.js";
import { PoolNode } from "../src/under-pressure/view/PoolNode.js";
import { WaterTowerModel } from "../src/water-tower/model/WaterTowerModel.js";
import { HoseNode } from "../src/water-tower/view/HoseNode.js";
import { WaterTowerNode } from "../src/water-tower/view/WaterTowerNode.js";
import { describeDisposalLeaks, forceGC } from "./helpers/memoryLeak.js";

/**
 * Runs a screen model through a stretch of simulated time, then disposes it.
 *
 * The dynamic screens create and destroy objects continuously — tracers in the
 * pipe, drops leaving the tank — so a leak here would not be a single retained
 * model but a slow accumulation over a session. Stepping before disposing is what
 * makes that visible: an empty model has nothing to leak.
 */
function createStepAndDispose(create: () => { step(dt: number): void; dispose(): void }): WeakRef<object> {
  const model = create();
  for (let i = 0; i < 120; i++) {
    model.step(1 / 60);
  }
  const ref = new WeakRef<object>(model);
  model.dispose();
  return ref;
}

describe("Memory leak regression", () => {
  it("UnderPressureModel is collected after dispose", async () => {
    const ref = createStepAndDispose(() => new UnderPressureModel());
    await forceGC(ref);
    expect(ref.deref()).toBeUndefined();
  });

  it("FlowModel is collected after dispose, tracers and all", async () => {
    const ref = createStepAndDispose(() => {
      const model = new FlowModel();
      model.injectGrid();
      return model;
    });
    await forceGC(ref);
    expect(ref.deref()).toBeUndefined();
  });

  it("WaterTowerModel is collected after dispose, drops and all", async () => {
    const ref = createStepAndDispose(() => {
      const model = new WaterTowerModel();
      model.waterTower.isHoleOpenProperty.value = true;
      return model;
    });
    await forceGC(ref);
    expect(ref.deref()).toBeUndefined();
  });

  it("clears every tracer and drop on reset, so a session does not accumulate", () => {
    const flow = new FlowModel();
    flow.injectGrid();
    for (let i = 0; i < 60; i++) {
      flow.step(1 / 60);
    }
    expect(flow.particles.length).toBeGreaterThan(0);
    flow.reset();
    expect(flow.particles.length).toBe(0);
    flow.dispose();

    const waterTower = new WaterTowerModel();
    waterTower.waterTower.isHoleOpenProperty.value = true;
    for (let i = 0; i < 60; i++) {
      waterTower.step(1 / 60);
    }
    expect(waterTower.effluxDrops.length).toBeGreaterThan(0);
    waterTower.reset();
    expect(waterTower.effluxDrops.length).toBe(0);
    expect(waterTower.faucetDrops.length).toBe(0);
    waterTower.dispose();
  });

  it("retires tracers rather than letting them pile up off the end of the pipe", () => {
    const flow = new FlowModel();
    for (let i = 0; i < 600; i++) {
      flow.step(1 / 60);
    }
    const afterTenSeconds = flow.particles.length;
    for (let i = 0; i < 1800; i++) {
      flow.step(1 / 60);
    }
    // The drip rate and the transit time are both constant, so the population
    // settles rather than growing without bound.
    expect(flow.particles.length).toBeLessThan(afterTenSeconds * 2);
    flow.dispose();
  });
});

const unitSystemProperty = new EnumerationProperty(UnitSystem.METRIC);
const readingProperty = new StringProperty("101.3");
const positionProperty = new Property(new Vector2(0, 0));
const densityProperty = new NumberProperty(WATER_DENSITY, { range: DENSITY_RANGE });
const atmosphereProperty = new BooleanProperty(true);
const colorOverrideProperty = new Property<string | null>(null);
const stringManager = StringManager.getInstance();
const commonStrings = stringManager.getCommonStrings();
const unitLabels = stringManager.getUnitLabelStrings();
const underPressureStrings = stringManager.getUnderPressureStrings();
const underPressureA11y = stringManager.getUnderPressureA11yStrings();
const flowStrings = stringManager.getFlowStrings();
const flowA11y = stringManager.getFlowA11yStrings();
const waterTowerA11y = stringManager.getWaterTowerA11yStrings();
const densityAccessibleName = new StringProperty("Fluid density");

const mvt = ModelViewTransform2.createSinglePointScaleInvertedYMapping(new Vector2(0, 0), new Vector2(400, 300), 40);
const layoutBounds = new Bounds2(0, 0, 1024, 618);
const dragBounds = new Bounds2(-10, -5, 10, 10);
const toolboxBounds = () => new Bounds2(0, 0, 100, 100);

const underPressureModel = new UnderPressureModel();
const flowModel = new FlowModel();
const waterTowerModel = new WaterTowerModel();
const sharedPipeNode = new PipeNode(flowModel, flowModel.pipe, flowModel.fluidDensityProperty, mvt);
const listParent = new Node();
const firstBarometer = underPressureModel.barometers[0]!;
const firstVelocitySensor = flowModel.velocitySensors[0]!;
const firstMass = underPressureModel.chamberPool.masses[0]!;
const noop = () => undefined;

describeDisposalLeaks([
  { name: "UnderPressureModel", create: () => new UnderPressureModel() },
  { name: "FlowModel", create: () => new FlowModel() },
  { name: "WaterTowerModel", create: () => new WaterTowerModel() },
  {
    name: "InstrumentDescriptionProperty",
    create: () => new InstrumentDescriptionProperty(readingProperty, positionProperty, unitSystemProperty),
    keepAlive: () => [readingProperty, positionProperty, unitSystemProperty],
  },
  {
    name: "SkyGroundNode",
    create: () => new SkyGroundNode(0, 800, 0, 600, 400, { isAtmosphereProperty: atmosphereProperty }),
    keepAlive: () => [atmosphereProperty],
  },
  {
    name: "UnitSlider",
    create: () =>
      new UnitSlider(densityProperty, DENSITY_RANGE, unitSystemProperty, {
        conversionFor: (system) => system.density,
        unitsLabelFor: (system) => system.labels(unitLabels).densityStringProperty,
        majorTicks: [],
        accessibleName: densityAccessibleName,
      }),
    keepAlive: () => [densityProperty, unitSystemProperty, unitLabels, densityAccessibleName],
  },
  {
    name: "BarometerNode",
    create: () =>
      new BarometerNode(firstBarometer, mvt, readingProperty, commonStrings.pressureStringProperty, {
        homePosition: new Vector2(0, 0),
        toolboxBounds,
        dragBounds,
        accessibleName: underPressureA11y.controls.barometerStringProperty,
        unitSystemProperty,
      }),
    keepAlive: () => [underPressureModel, readingProperty, unitSystemProperty, mvt],
  },
  {
    name: "VelocitySensorNode",
    create: () =>
      new VelocitySensorNode(firstVelocitySensor, mvt, readingProperty, commonStrings.speedStringProperty, {
        homePosition: new Vector2(0, 0),
        toolboxBounds,
        dragBounds,
        accessibleName: flowA11y.controls.speedometerStringProperty,
        unitSystemProperty,
      }),
    keepAlive: () => [flowModel, readingProperty, unitSystemProperty, mvt],
  },
  {
    name: "FPAFRulerNode",
    create: () =>
      new FPAFRulerNode(
        positionProperty,
        5,
        unitSystemProperty,
        unitLabels,
        mvt,
        dragBounds,
        underPressureA11y.controls.rulerStringProperty,
        { onClose: noop },
      ),
    keepAlive: () => [positionProperty, unitSystemProperty, unitLabels, mvt],
  },
  {
    name: "SensorToolboxNode",
    create: () =>
      new SensorToolboxNode([
        {
          sensors: underPressureModel.barometers,
          icon: new Node(),
          accessibleName: underPressureA11y.controls.barometerStringProperty,
          onGrab: noop,
          keyboardGrabPosition: new Vector2(0, 0),
        },
      ]),
    keepAlive: () => [underPressureModel],
  },
  {
    name: "PoolNode",
    create: () =>
      new PoolNode(
        underPressureModel.squarePool.getContainerShape(),
        underPressureModel.squarePool.waterShapeProperty,
        underPressureModel.fluidDensityProperty,
        colorOverrideProperty,
        mvt,
      ),
    keepAlive: () => [underPressureModel, colorOverrideProperty, mvt],
  },
  {
    name: "PoolGridNode",
    create: () =>
      new PoolGridNode(
        underPressureModel.squarePool.getContainerShape().getBounds(),
        underPressureModel.unitSystemProperty,
        unitLabels,
        mvt,
      ),
    keepAlive: () => [underPressureModel, unitLabels, mvt],
  },
  {
    name: "PoolFaucetsNode",
    create: () =>
      new PoolFaucetsNode(
        underPressureModel.squarePool,
        underPressureModel.fluidDensityProperty,
        colorOverrideProperty,
        mvt,
        {
          inputFaucetX: underPressureModel.squarePool.getInputFaucetX(),
          drainFaucetX: underPressureModel.squarePool.getDrainFaucetX(),
          inputAccessibleName: underPressureA11y.controls.inputFaucetStringProperty,
          drainAccessibleName: underPressureA11y.controls.drainFaucetStringProperty,
        },
      ),
    keepAlive: () => [underPressureModel, mvt],
  },
  {
    name: "ChamberMassDropZoneNode",
    create: () => new ChamberMassDropZoneNode(underPressureModel.chamberPool, mvt),
    keepAlive: () => [underPressureModel, mvt],
  },
  {
    name: "MassNode",
    create: () =>
      new MassNode(
        firstMass,
        mvt,
        underPressureStrings.massLabelPatternStringProperty,
        underPressureA11y.controls.massPatternStringProperty,
        underPressureA11y.controls.massHelpTextStringProperty,
        dragBounds,
        noop,
      ),
    keepAlive: () => [underPressureModel, mvt],
  },
  {
    name: "MysteryPoolControlsNode",
    create: () =>
      new MysteryPoolControlsNode(
        underPressureModel.mysteryPool,
        underPressureModel.sceneProperty,
        listParent,
        underPressureStrings,
        underPressureA11y.controls,
        180,
      ),
    keepAlive: () => [underPressureModel, listParent],
  },
  {
    name: "PipeNode",
    create: () => new PipeNode(flowModel, flowModel.pipe, flowModel.fluidDensityProperty, mvt),
    keepAlive: () => [flowModel, mvt],
  },
  {
    name: "PipeHandlesNode",
    create: () =>
      new PipeHandlesNode(flowModel.pipe, sharedPipeNode, mvt, flowA11y.controls, {
        layoutBounds,
        unitSystemProperty: flowModel.unitSystemProperty,
        unitLabelGroups: unitLabels,
      }),
    keepAlive: () => [flowModel, sharedPipeNode, mvt],
  },
  {
    name: "FluxMeterNode",
    create: () =>
      new FluxMeterNode(
        flowModel.fluxMeter,
        flowModel.pipe,
        mvt,
        flowModel.unitSystemProperty,
        unitLabels,
        flowStrings,
        flowA11y.controls.fluxMeterStringProperty,
      ),
    keepAlive: () => [flowModel, unitLabels, mvt],
  },
  {
    name: "GridInjectorNode",
    create: () =>
      new GridInjectorNode(
        flowModel.gridInjectorCooldownProperty,
        noop,
        flowModel.pipe,
        mvt,
        flowA11y.controls.gridInjectorStringProperty,
      ),
    keepAlive: () => [flowModel, mvt],
  },
  {
    name: "WaterTowerNode",
    create: () =>
      new WaterTowerNode(
        waterTowerModel.waterTower,
        waterTowerModel.fluidDensityProperty,
        mvt,
        waterTowerA11y.controls.tankHandleStringProperty,
        waterTowerA11y.controls.sluiceControlStringProperty,
      ),
    keepAlive: () => [waterTowerModel, mvt],
  },
  {
    name: "HoseNode",
    create: () =>
      new HoseNode(
        waterTowerModel.hose,
        waterTowerModel.waterTower,
        mvt,
        waterTowerA11y.controls.hoseHeightHandleStringProperty,
        waterTowerA11y.controls.hoseAngleHandleStringProperty,
      ),
    keepAlive: () => [waterTowerModel, mvt],
  },
]);
