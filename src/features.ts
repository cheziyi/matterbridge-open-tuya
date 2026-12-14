/**
 * @file src/features.ts
 * @description This file contains what a device of the open-tuya catalog can show in Matter: its outlets, its setting switches, its sensors, its meter and its battery.
 * @author Calvin Che
 * @created 2026-10-29
 * @version 1.0.0
 * @license Apache-2.0
 *
 * Copyright 2026 Calvin Che.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  CATALOG,
  type ControlValue,
  type ControlValues,
  createDeviceEntry,
  type Measure,
  type TuyaComponent,
  type TuyaControl,
  type TuyaDeviceEntry,
  type TuyaDeviceModel,
} from 'open-tuya';

import type { TemperatureSteps } from './mapping.js';

/** What applies to a control while another data point holds a value, such as the range of a set point in °F. */
type ControlCondition = NonNullable<TuyaControl['dependsOn']>['conditions'][number];

/**
 * The components a device in reach of this plugin is made of, besides its lights and its heating thermostat: the device
 * itself, and the lights of its buttons or its display. A fan, a thermostat that also cools, or any other component
 * makes a kind of device the plugin does not control yet.
 */
export const SUPPORTED_COMPONENTS = ['device', 'backlight', 'indicator', 'display', 'nightlight'] as const;

/** The component that is the thermostat of a device, in the catalog. */
export const THERMOSTAT_COMPONENT = 'climate';

/** The HVAC modes a heating thermostat takes: a thermostat with any other mode, such as `cool`, is not one the plugin controls yet. */
const heatingModes = new Set(['heat', 'off']);

/**
 * The widest range of set points a heating thermostat offers in Matter, in °C: the catalog gives the raw range of the
 * data point, such as 0.5 to 122 °C, which no room is heated to.
 */
export const thermostatSetpointLimits = { min: 5, max: 40 } as const;

/**
 * The highest set point, in °C, of a device that heats a room: one whose set point goes higher, such as an oven or a
 * smoker, is not one the plugin controls as a thermostat. A floor thermostat such as the Hysen HY08WE gives 0.5 to
 * 122 in the catalog, a range it takes in °C and in °F.
 */
const roomHeaterCeiling = 125;

/** The components that are a light of the device, each one light in Matter: `light`, and `light1`, `light2`... of a device with several. */
const lightComponentPattern = /^light\d*$/;

/** The readings that each get a sensor of their own in Matter. */
export const SENSOR_KINDS = ['temperature', 'humidity', 'illuminance', 'occupancy', 'contact', 'waterLeak'] as const;

/** A reading that gets a sensor of its own in Matter: one of `SENSOR_KINDS`. */
export type SensorKind = (typeof SENSOR_KINDS)[number];

/** Whether a catalog entry describes a device this plugin controls, or why not. */
export type EntrySupport = 'supported' | 'otherKind' | 'noControls';

/** Where a control is in the controls `readControls` gives: its component and its name. */
export interface ControlRef {
  component: string;
  control: string;
}

/** An on/off control of the device: an outlet, or a setting such as the light of its buttons. */
export interface SwitchFeature extends ControlRef {
  /** `<component>.<control>`, which tells the feature apart in the stored options. */
  id: string;
  /** What the switch is, such as `Outlet 2` or `Child Lock`. */
  label: string;
}

/** A reading that gets a sensor of its own. */
export interface SensorFeature extends ControlRef {
  id: string;
  kind: SensorKind;
  label: string;
  /** The unit the catalog gives the value in, such as `F` for a temperature. */
  unit?: string;
  /** The control of the same component whose value is the unit, on a device that switches its unit. */
  unitFrom?: string;
}

/** A number control, and the range its value runs over. */
export interface RangedControl {
  /** The name of the control, in the component of the feature it belongs to. */
  control: string;
  /** The lowest value of the control, as `readControls` gives it. */
  min: number;
  /** The highest value of the control. */
  max: number;
}

/** The colour of a light, which the device holds as one data point of a hue, a saturation and a brightness. */
export interface LightColor {
  /** The hue, in degrees from `min` to `max`. */
  hue: RangedControl;
  saturation: RangedControl;
  /** The brightness of the colour, which stands for the brightness of the light while it shows a colour. */
  brightness?: RangedControl;
}

/** The control that switches a light between its white and its colour, and the values of each. */
export interface LightModeControl {
  control: string;
  /** The value of the colour, such as `hs`. */
  color: string;
  /** The value of the white, such as `color_temp` or `white`, on a light that has one. */
  white?: string;
}

/** A light of the device: its switch, and the brightness, the colour temperature and the colour it takes. */
export interface LightFeature extends ControlRef {
  /** `<component>.on`, which tells the feature apart in the stored options. */
  id: string;
  /** What the light is, such as `Light` or `Light 2`. */
  label: string;
  /** The brightness of its white. */
  brightness?: RangedControl;
  /** The colour temperature of its white, in K. */
  colorTemperature?: RangedControl;
  color?: LightColor;
  mode?: LightModeControl;
}

/** A reading of the meter of a device, and the unit the catalog gives it in. */
export interface MeterReading extends ControlRef {
  unit: string;
}

/** The meter of a device that measures what flows through it. */
export interface MeterFeature {
  /** In `W` or `kW`. */
  power?: MeterReading;
  /** In `V` or `mV`. */
  voltage?: MeterReading;
  /** In `A` or `mA`. */
  current?: MeterReading;
  /** The energy used so far, in `kWh` or `Wh`. */
  energy?: MeterReading;
}

/**
 * The heating thermostat of a device: the set point it heats to, the temperature it reads, and the mode that turns
 * its heating on and off.
 */
export interface ThermostatFeature extends ControlRef {
  /** `<component>.<control>` of its set point, which tells the feature apart in the stored options. */
  id: string;
  label: string;
  /** The set point, and the range it offers in Matter: that of the catalog, within `thermostatSetpointLimits`. */
  setpoint: RangedControl;
  /** The temperature it reads, when it reads one. */
  current?: string;
  /** The control of the HVAC mode, which takes `heat` and `off`, when the device can be turned off. */
  mode?: string;
  /** The control that reads `heating` while the device heats, when it reports what it does. */
  action?: string;
  /** The unit the catalog gives its temperatures in, such as `C`. */
  unit?: string;
  /** The control whose value is the unit of its temperatures, on a device that switches its unit. */
  unitFrom?: string;
  /** The step its set point takes in each unit it can be in, in degrees of that unit. */
  steps: TemperatureSteps;
}

/** What a device can show in Matter, as its catalog entry describes it. */
export interface DeviceFeatures {
  /** The heating thermostat, on a device that is one: then it is the device itself in Matter. */
  thermostat?: ThermostatFeature;
  /** The lights, in the order of the catalog. */
  lights: LightFeature[];
  /** The controls of its main function that turn something on and off, in the order of the catalog. */
  outlets: SwitchFeature[];
  /** The on/off settings, such as a child lock or the light of its buttons: each offered as a switch, none shown unless chosen. */
  settingSwitches: SwitchFeature[];
  /** The readings that each get a sensor, one of each kind at most. */
  sensors: SensorFeature[];
  /** The meter, when the device measures the power, the voltage, the current or the energy that flows through it. */
  meter?: MeterFeature;
  /** The charge of its battery in percent, on a device that runs on one. */
  battery?: ControlRef;
}

/** The measures each sensor kind reads, a binary one detecting it and a numeric one in its unit. */
const sensorMeasures: Readonly<Record<SensorKind, { measures: readonly Measure[]; isBinary: boolean }>> = {
  temperature: { measures: ['temperature'], isBinary: false },
  humidity: { measures: ['humidity'], isBinary: false },
  illuminance: { measures: ['illuminance'], isBinary: false },
  occupancy: { measures: ['motion', 'occupancy', 'presence'], isBinary: true },
  contact: { measures: ['door', 'opening', 'window', 'garageDoor'], isBinary: true },
  waterLeak: { measures: ['moisture', 'water'], isBinary: true },
};

/** What each sensor kind is called, for the label of its endpoint. */
const sensorLabels: Readonly<Record<SensorKind, string>> = {
  temperature: 'Temperature',
  humidity: 'Humidity',
  illuminance: 'Light',
  occupancy: 'Motion',
  contact: 'Contact',
  waterLeak: 'Water Leak',
};

/** The units the meter takes each reading in: a reading in another unit is left out. */
const meterUnits: Readonly<Record<keyof MeterFeature, readonly string[]>> = {
  power: ['W', 'kW'],
  voltage: ['V', 'mV'],
  current: ['A', 'mA'],
  energy: ['kWh', 'Wh'],
};

/** What each component that is a light of the device is called, for the label of its switch. */
const componentLabels: Readonly<Record<string, string>> = {
  backlight: 'Backlight',
  indicator: 'Indicator',
  display: 'Display',
  nightlight: 'Night Light',
};

// The control of one phase of three, a calibration or a limit, which no Matter reading stands for.
const sideReadingPattern = /Phase[ABC]|Calibration|^maximum|^minimum|^last/;

// The controls named after the device's power alone, which need no label of their own.
const powerNames = new Set(['on', 'switch', 'power', 'mainSwitch', 'relay']);

/**
 * Turn the name of a control into the words of a label
 *
 * Edge cases:
 *  - a name that is the device's power, such as `on` or `switch` -> `Power`
 *  - a number at the end gets a space before it: `outlet2` -> `Outlet 2`
 *  - `usb` -> `USB`, and a `Switch` that follows it is dropped
 *
 * @param {string} name The name of the control, in camel case, such as `childLock`.
 * @returns {string} The label, such as `Child Lock`.
 */
export function labelControl(name: string): string {
  if (powerNames.has(name)) return 'Power';
  const words = name
    .replace(/^usbSwitch/, 'usb')
    .replaceAll(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replaceAll(/(\d+)/g, ' $1')
    .split(' ')
    .filter((word) => word !== '');
  return words.map((word) => (word.toLowerCase() === 'usb' ? 'USB' : word.charAt(0).toUpperCase() + word.slice(1))).join(' ');
}

/**
 * Tell whether a control reads true or false, as a detector does
 *
 * @param {TuyaDeviceEntry} entry The entry the control is in.
 * @param {TuyaControl} control The control.
 * @returns {boolean} True when its data point is a boolean, or the catalog turns its raw values into booleans.
 */
function isBinaryControl(entry: TuyaDeviceEntry, control: TuyaControl): boolean {
  if (control.unit !== undefined) return false;
  if ((control.type ?? entry.dataPoints[control.dataPoint]?.type) === 'boolean') return true;
  return control.values?.some((mapping) => typeof mapping.value === 'boolean') === true || typeof control.otherwise === 'boolean';
}

/**
 * List the sensor controls of a component, those of the device's main function first
 *
 * @param {Readonly<Record<string, TuyaControl>>} controls The controls of the component.
 * @returns {[string, TuyaControl][]} The name and the control of each sensor, in the order of the catalog within each group.
 */
function listSensors(controls: Readonly<Record<string, TuyaControl>>): [string, TuyaControl][] {
  const sensors = Object.entries(controls).filter(([name, control]) => control.kind === 'sensor' && !sideReadingPattern.test(name));
  return [...sensors.filter(([, control]) => control.category === undefined), ...sensors.filter(([, control]) => control.category !== undefined)];
}

/**
 * Tell whether a catalog entry describes a device this plugin controls
 *
 * Edge cases:
 *  - a component that is neither a light nor in `SUPPORTED_COMPONENTS`, such as a fan -> `otherKind`
 *  - no light, no outlet and no reading that gets a sensor -> `noControls`
 *
 * @param {TuyaDeviceEntry} entry The entry.
 * @returns {EntrySupport} `supported`, or why the plugin does not control the device.
 */
export function getEntrySupport(entry: TuyaDeviceEntry): EntrySupport {
  const isKnown = ([name, controls]: [string, TuyaComponent]): boolean =>
    lightComponentPattern.test(name) || (SUPPORTED_COMPONENTS as readonly string[]).includes(name) || (name === THERMOSTAT_COMPONENT && readThermostat(controls) !== undefined);
  if (!Object.entries(entry.components).every(isKnown)) return 'otherKind';
  const features = getDeviceFeatures(entry);
  return features.thermostat !== undefined || features.lights.length > 0 || features.outlets.length > 0 || features.sensors.length > 0 ? 'supported' : 'noControls';
}

/** The units of a temperature, by the first letter of their name in lower case. */
const unitLetters = { c: 'C', f: 'F' } as const;

/**
 * Read the unit a value of the unit control of a thermostat names
 *
 * @param {unknown} value The value, such as `C`, `F` or `c`.
 * @returns {'C' | 'F' | undefined} `C` or `F`, or undefined for a value that names neither.
 */
function toUnitLetter(value: unknown): 'C' | 'F' | undefined {
  return typeof value === 'string' ? (unitLetters as Record<string, 'C' | 'F' | undefined>)[value.charAt(0).toLowerCase()] : undefined;
}

/**
 * Find what applies to a control of a thermostat while the device is in a unit
 *
 * The catalog gives what changes with the unit, such as the range in °F, as conditions on the data point of the
 * control that holds the unit. A condition names raw values of that data point, which its constraint, or else the
 * unit control, maps to the unit; a raw value neither maps is the unit itself, as a text control holds it.
 *
 * @param {TuyaComponent} controls The controls of the component.
 * @param {TuyaControl} control The control.
 * @param {'C' | 'F'} unit The unit.
 * @returns {ControlCondition | undefined} The last condition that holds in the unit, as the catalog applies it, or undefined when none does.
 */
function findUnitCondition(controls: TuyaComponent, control: TuyaControl, unit: 'C' | 'F'): ControlCondition | undefined {
  const dependency = control.dependsOn;
  const unitControl = control.unitFrom === undefined ? undefined : controls[control.unitFrom];
  if (dependency === undefined || unitControl === undefined || dependency.dataPoint !== unitControl.dataPoint) return undefined;
  const mappings = dependency.constraint?.values ?? unitControl.values ?? [];
  const unitOf = (raw: unknown): 'C' | 'F' | undefined => {
    const mapping = mappings.find((candidate) => candidate.raw === raw);
    return toUnitLetter(mapping === undefined ? (dependency.constraint?.otherwise ?? raw) : mapping.value);
  };
  return dependency.conditions.findLast((condition) => condition.when.some((raw) => unitOf(raw) === unit));
}

/**
 * Read the set point of a thermostat: the range it takes in every unit its device can be in, in °C, and its step in each
 *
 * Edge cases:
 *  - a control in one unit, the one the catalog gives or else °C -> the range and the step of the control
 *  - a control that switches its unit -> the range and the step of each unit from the catalog's condition for it;
 *    without one, the unit of the control's own range, °C unless the catalog gives another, takes that range, and the
 *    other unit adds none
 *  - a range that is not one in some unit -> undefined
 *  - a raw step the catalog does not give is 1, as a Tuya number is a whole number
 *
 * @param {TuyaComponent} controls The controls of the component.
 * @param {TuyaControl} control The set point control.
 * @param {string} name Its name.
 * @returns {{ min: number; max: number; steps: TemperatureSteps } | undefined} The range every unit takes, in °C, and the step in each unit.
 */
function readSetpoint(controls: TuyaComponent, control: TuyaControl, name: string): { min: number; max: number; steps: TemperatureSteps } | undefined {
  const ownUnit = toUnitLetter(control.unit) ?? 'C';
  const units = control.unitFrom === undefined ? [ownUnit] : (['C', 'F'] as const);
  const setpoint = { min: Number.NEGATIVE_INFINITY, max: Number.POSITIVE_INFINITY, steps: {} as TemperatureSteps };
  for (const unit of units) {
    const condition = findUnitCondition(controls, control, unit);
    if (condition === undefined && unit !== ownUnit) continue;
    // A condition that sends the value to another data point takes that data point's range.
    const { min, max, scale, step, targetRange } = { ...control, ...condition, ...condition?.redirect };
    const range = readRange({ ...control, min, max, scale, targetRange }, name);
    if (range === undefined) return undefined;
    const toCelsius = (temperature: number): number => (unit === 'F' ? ((temperature - 32) * 5) / 9 : temperature);
    setpoint.min = Math.max(setpoint.min, toCelsius(range.min));
    setpoint.max = Math.min(setpoint.max, toCelsius(range.max));
    setpoint.steps[unit] = (step ?? 1) / (scale ?? 1);
  }
  return setpoint;
}

/**
 * Read the heating thermostat of a device from its `climate` component
 *
 * Edge cases:
 *  - no set point that can be written, or a set point that is not a temperature -> undefined
 *  - an HVAC mode with a value other than `heat` and `off`, such as `cool` or `auto` -> undefined: a thermostat that does more than heat is not one the plugin controls yet
 *  - an HVAC action of `cooling`, on a device with no HVAC mode -> undefined, for the same reason
 *  - a set point above `roomHeaterCeiling` in °C, such as that of an oven -> undefined: not a device that heats a room
 *  - a set point range wider than `thermostatSetpointLimits` is cut to it; one outside it -> undefined
 *  - a device that switches its unit offers the set points it takes in both units
 *  - the unit of its temperatures is that of its set point control: the one the catalog gives, or the control it names
 *
 * @param {TuyaComponent} controls The controls of the component.
 * @param {string} [component] The name of the component.
 * @returns {ThermostatFeature | undefined} The thermostat, or undefined when the component is not a heating thermostat.
 */
export function readThermostat(controls: TuyaComponent, component: string = THERMOSTAT_COMPONENT): ThermostatFeature | undefined {
  const found = ['targetTemperature', 'targetTemperatureInC'].flatMap((name) => {
    const control = controls[name];
    return control?.measures === 'temperature' ? [{ name, control }] : [];
  })[0];
  if (found === undefined) return undefined;
  const { name, control } = found;
  const read = readSetpoint(controls, control, name);
  if (read === undefined || read.max > roomHeaterCeiling) return undefined;
  // Matter holds a temperature in hundredths of a degree: the range is cut to the hundredths inside it.
  const setpoint = {
    control: name,
    min: Math.ceil(Math.max(read.min, thermostatSetpointLimits.min) * 100) / 100,
    max: Math.floor(Math.min(read.max, thermostatSetpointLimits.max) * 100) / 100,
  };
  if (setpoint.max <= setpoint.min) return undefined;
  const mode = controls.hvacMode;
  if (mode !== undefined && (mode.kind !== 'select' || mode.values?.some((mapping) => !heatingModes.has(String(mapping.value))) !== false)) return undefined;
  if (controls.hvacAction?.values?.some((mapping) => mapping.value === 'cooling') === true) return undefined;
  const thermostat: ThermostatFeature = { id: `${component}.${name}`, component, control: name, label: 'Thermostat', setpoint, steps: read.steps };
  const current = ['currentTemperature', 'currentTemperatureInC'].find((candidate) => controls[candidate]?.measures === 'temperature');
  if (current !== undefined) thermostat.current = current;
  if (mode !== undefined && mode.readOnly !== true) thermostat.mode = 'hvacMode';
  if (controls.hvacAction?.values?.some((mapping) => mapping.value === 'heating') === true) thermostat.action = 'hvacAction';
  if (control.unit !== undefined) thermostat.unit = control.unit;
  if (control.unitFrom !== undefined) thermostat.unitFrom = control.unitFrom;
  return thermostat;
}

/**
 * Pick the readings of the meter of a component
 *
 * @param {string} component The name of the component.
 * @param {[string, TuyaControl][]} sensors Its sensor controls, as `listSensors` gives them.
 * @returns {MeterFeature | undefined} The first reading of each measure in a unit the meter takes, or undefined when there is none.
 */
function pickMeter(component: string, sensors: [string, TuyaControl][]): MeterFeature | undefined {
  const meter: MeterFeature = {};
  for (const key of ['power', 'voltage', 'current', 'energy'] as const) {
    const found = sensors.find(([, control]) => control.measures === key && control.unit !== undefined && meterUnits[key].includes(control.unit));
    if (found?.[1].unit !== undefined) meter[key] = { component, control: found[0], unit: found[1].unit };
  }
  return Object.keys(meter).length > 0 ? meter : undefined;
}

/**
 * The coldest minimum a colour temperature range may start at, in K: a lower one, such as the raw 0 to 1000 of a
 * Tuya data point the catalog gives no target range for, would give a warmest colour temperature of over 1000
 * mireds, up to one that no attribute of Matter holds.
 */
const minColorTemperatureInK = 1000;

/**
 * Read the range of a number control a light is set by
 *
 * Edge cases:
 *  - a control that is read only, or not a number -> undefined: the light cannot be set by it
 *  - a target range runs either way: its lower end is the minimum
 *  - no range, or an empty one -> undefined
 *
 * @param {TuyaControl | undefined} control The control.
 * @param {string} name Its name.
 * @returns {RangedControl | undefined} The control and the range of its value: the target range the catalog gives, else its raw range, divided by its scale, as open-tuya reads it.
 */
function readRange(control: TuyaControl | undefined, name: string): RangedControl | undefined {
  if (control?.kind !== 'number' || control.readOnly === true) return undefined;
  const scale = control.scale ?? 1;
  const ends = (control.targetRange === undefined ? [control.min ?? Number.NaN, control.max ?? Number.NaN] : [control.targetRange.min, control.targetRange.max]).map(
    (end) => end / scale,
  );
  const min = Math.min(...ends);
  const max = Math.max(...ends);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return undefined;
  return { control: name, min, max };
}

/**
 * Read the control that switches a light between its white and its colour
 *
 * @param {TuyaControl | undefined} control The `colorMode` control.
 * @returns {LightModeControl | undefined} The values of its colour and its white, or undefined when it has no colour value, or is read only.
 */
function readLightMode(control: TuyaControl | undefined): LightModeControl | undefined {
  if (control?.kind !== 'select' || control.readOnly === true) return undefined;
  const values = control.values?.map((mapping) => mapping.value) ?? [];
  if (!values.includes('hs')) return undefined;
  const mode: LightModeControl = { control: 'colorMode', color: 'hs' };
  const white = values.find((value): value is string => value === 'color_temp' || value === 'white');
  if (white !== undefined) mode.white = white;
  return mode;
}

/**
 * Read a light of the device from its component
 *
 * Edge cases:
 *  - a component without a switch it can be turned on and off by -> undefined
 *  - a colour temperature that starts below `minColorTemperatureInK` is left out: the light is dimmable, or shows its colours
 *  - a colour needs both a hue and a saturation, and the mode control is kept only with a colour
 *
 * @param {string} component The name of the component, such as `light` or `light2`.
 * @param {TuyaComponent} controls Its controls.
 * @returns {LightFeature | undefined} The light, or undefined when it cannot be turned on and off.
 */
function readLight(component: string, controls: TuyaComponent): LightFeature | undefined {
  const on = controls.on;
  if (on?.kind !== 'switch' || on.readOnly === true) return undefined;
  const light: LightFeature = { id: `${component}.on`, component, control: 'on', label: labelControl(component) };
  const brightness = readRange(controls.brightness, 'brightness');
  if (brightness !== undefined) light.brightness = brightness;
  const colorTemperature = readRange(controls.colorTemperatureInK, 'colorTemperatureInK');
  if (colorTemperature !== undefined && colorTemperature.min >= minColorTemperatureInK) light.colorTemperature = colorTemperature;
  const hue = readRange(controls.hue, 'hue');
  const saturation = readRange(controls.saturation, 'saturation');
  if (hue === undefined || saturation === undefined) return light;
  light.color = { hue, saturation };
  const colorBrightness = readRange(controls.colorBrightness, 'colorBrightness');
  if (colorBrightness !== undefined) light.color.brightness = colorBrightness;
  const mode = readLightMode(controls.colorMode);
  if (mode !== undefined) light.mode = mode;
  return light;
}

/**
 * Work out what a device can show in Matter from its catalog entry
 *
 * The lights are its components named `light`, or `light1`, `light2`... on a device with several. The outlets are the switches of the device's main function, in its `device` component. The setting switches are its
 * other switches, those the catalog marks as changing how the device behaves, and the `on` switch of each component
 * that is a light of the device, such as its backlight. Each sensor kind takes the first reading of its measure, one
 * of the device's main function before a diagnostic one. A component outside `SUPPORTED_COMPONENTS` gives nothing.
 *
 * @param {TuyaDeviceEntry} entry The entry.
 * @returns {DeviceFeatures} The features, empty lists when there is none.
 */
export function getDeviceFeatures(entry: TuyaDeviceEntry): DeviceFeatures {
  const features: DeviceFeatures = { lights: [], outlets: [], settingSwitches: [], sensors: [] };
  for (const [component, controls] of Object.entries(entry.components).filter(([name]) => lightComponentPattern.test(name))) {
    const light = readLight(component, controls);
    if (light !== undefined) features.lights.push(light);
  }
  const device = entry.components.device ?? {};
  for (const [name, control] of Object.entries(device)) {
    if (control.kind !== 'switch' || control.readOnly === true) continue;
    const feature: SwitchFeature = { id: `device.${name}`, component: 'device', control: name, label: labelControl(name) };
    if (control.category === undefined) features.outlets.push(feature);
    else if (control.category === 'config') features.settingSwitches.push(feature);
  }
  for (const [component, label] of Object.entries(componentLabels)) {
    const control = entry.components[component]?.on;
    if (control?.kind === 'switch' && control.readOnly !== true) features.settingSwitches.push({ id: `${component}.on`, component, control: 'on', label });
  }
  const climate = entry.components[THERMOSTAT_COMPONENT];
  const thermostat = climate === undefined ? undefined : readThermostat(climate);
  if (climate !== undefined && thermostat !== undefined) {
    features.thermostat = thermostat;
    // The settings of the thermostat that turn on and off, such as its child lock, are offered as switches too.
    for (const [name, control] of Object.entries(climate)) {
      if (control.kind === 'switch' && control.readOnly !== true && control.category === 'config') {
        features.settingSwitches.push({ id: `${THERMOSTAT_COMPONENT}.${name}`, component: THERMOSTAT_COMPONENT, control: name, label: labelControl(name) });
      }
    }
  }
  const sensors = listSensors(device);
  for (const kind of SENSOR_KINDS) {
    const { measures, isBinary } = sensorMeasures[kind];
    const found = sensors.find(([, control]) => control.measures !== undefined && measures.includes(control.measures) && isBinaryControl(entry, control) === isBinary);
    if (found === undefined) continue;
    const [name, control] = found;
    const sensor: SensorFeature = { id: `device.${name}`, kind, label: sensorLabels[kind], component: 'device', control: name };
    if (control.unit !== undefined) sensor.unit = control.unit;
    if (control.unitFrom !== undefined) sensor.unitFrom = control.unitFrom;
    features.sensors.push(sensor);
  }
  const meter = pickMeter('device', sensors);
  if (meter !== undefined) features.meter = meter;
  const battery = sensors.find(([, control]) => control.measures === 'battery' && control.unit === '%');
  if (battery !== undefined) features.battery = { component: 'device', control: battery[0] };
  return features;
}

/**
 * Find a catalog entry by the tuya-local file it was converted from
 *
 * @param {string} file The `source.file` of the entry, such as `smartplugv1.yaml`.
 * @returns {TuyaDeviceEntry | undefined} The entry, or undefined when the catalog of this version has none from that file.
 */
export function findCatalogEntry(file: string): TuyaDeviceEntry | undefined {
  return CATALOG.find((entry) => entry.source?.file === file);
}

/**
 * The Tuya categories whose devices the plugin names by the cloud's model of the device, when the catalog does not
 * list their product, and the product name each is shown with: the sensors open-tuya's `MODEL_CATEGORIES` lists. The
 * model reads what a sensor is for, but not a plug's meter nor a heater's set point: a device of another category is
 * left to the catalog entry that names most of its data points.
 */
export const MODEL_CATEGORIES: Readonly<Record<string, string>> = {
  hps: 'Presence Sensor',
  mcs: 'Contact Sensor',
  pir: 'Motion Sensor',
  sj: 'Water Leak Sensor',
  wsdcg: 'Temperature and Humidity Sensor',
};

/**
 * Build the entry of a device from the cloud's model of it
 *
 * @param {TuyaDeviceModel} model The model.
 * @param {string | undefined} category The category the cloud lists the device in, such as `pir`.
 * @returns {TuyaDeviceEntry | undefined} The entry, or undefined for a category outside `MODEL_CATEGORIES`, or a model none of whose data points it knows.
 */
export function createModelEntry(model: TuyaDeviceModel, category: string | undefined): TuyaDeviceEntry | undefined {
  if (category === undefined || !Object.hasOwn(MODEL_CATEGORIES, category)) return undefined;
  return createDeviceEntry(model, { category, name: MODEL_CATEGORIES[category] });
}

/**
 * Find the entry the controls of a stored device are named by
 *
 * @param {{ catalogFile?: string; model?: TuyaDeviceModel; category?: string }} device The device.
 * @returns {TuyaDeviceEntry | undefined} The catalog entry from its file, or the entry built from its model, or undefined when this version has neither.
 */
export function findDeviceEntry(device: { catalogFile?: string; model?: TuyaDeviceModel; category?: string }): TuyaDeviceEntry | undefined {
  if (device.catalogFile !== undefined) return findCatalogEntry(device.catalogFile);
  return device.model === undefined ? undefined : createModelEntry(device.model, device.category);
}

/**
 * Pick the entry to name the controls of a device by, from the candidates the catalog gives
 *
 * @param {readonly TuyaDeviceEntry[]} entries The candidates, best first.
 * @returns {TuyaDeviceEntry | undefined} The best candidate the plugin controls, or undefined when it controls none.
 */
export function pickSupportedEntry(entries: readonly TuyaDeviceEntry[]): TuyaDeviceEntry | undefined {
  return entries.find((entry) => getEntrySupport(entry) === 'supported');
}

/**
 * Get the name a product is sold under, from the catalog entry of the device
 *
 * @param {TuyaDeviceEntry} entry The entry.
 * @param {string} productKey The product key of the device.
 * @returns {string} Such as `TopGreener TGWF115PRM`: the maker and the model of the product, or the name of the entry when the entry names neither.
 */
export function getProductName(entry: TuyaDeviceEntry, productKey: string): string {
  const product = entry.products.find((candidate) => candidate.productKey === productKey);
  const name = [product?.manufacturer, product?.model].filter((part) => part !== undefined).join(' ');
  return name === '' ? entry.name : name;
}

/**
 * Read the value of one control from the controls a device reports
 *
 * @param {ControlValues} values The controls, as `readControls` or `onControls` gives them.
 * @param {ControlRef} ref Where the control is.
 * @returns {ControlValue | undefined} Its value, or undefined when the controls do not carry it.
 */
export function readValue(values: ControlValues, ref: ControlRef): ControlValue | undefined {
  return values[ref.component]?.[ref.control];
}
