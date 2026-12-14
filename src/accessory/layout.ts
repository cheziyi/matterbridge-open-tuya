/**
 * @file src/accessory/layout.ts
 * @description This file contains how the features of a device are laid out on its Matter endpoints.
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

import { meterFeatureId, type TuyaDeviceExposure } from '../config.js';
import type { ControlRef, DeviceFeatures, LightFeature, MeterFeature, SensorFeature, SwitchFeature, ThermostatFeature } from '../features.js';

/** One endpoint of a device: a thermostat, a light, an outlet, a sensor, or a setting switch. */
export type LayoutUnit =
  | { type: 'thermostat'; feature: ThermostatFeature }
  | { type: 'light'; feature: LightFeature }
  | { type: 'outlet'; feature: SwitchFeature }
  | { type: 'setting'; feature: SwitchFeature }
  | { type: 'sensor'; feature: SensorFeature };

/** How the features of a device are laid out on its Matter endpoints. */
export interface AccessoryLayout {
  /** The device itself: its thermostat, else its first light, else its first outlet, else its first sensor. */
  main: LayoutUnit;
  /** The other lights, the other outlets, the other sensors and the setting switches shown, in that order. */
  sides: LayoutUnit[];
  /** The meter of the main outlet, when it is shown. */
  meter?: MeterFeature;
  /** The charge of the battery of the device, on each endpoint that is a device in Matter. */
  battery?: ControlRef;
  /** Whether the sides are parts of the main endpoint, instead of devices of their own. */
  isComposed: boolean;
}

/**
 * Lay out the features of a device on its Matter endpoints
 *
 * Edge cases:
 *  - a device with no thermostat, no light, no outlet and no sensor -> undefined: it has nothing to show
 *  - the main unit is shown whatever `hiddenFeatures` says
 *  - an id in `hiddenFeatures` or `addedFeatures` the features do not have is ignored
 *  - the meter needs an outlet to measure: a device without one shows none
 *
 * @param {TuyaDeviceExposure} exposure How the device is exposed.
 * @param {DeviceFeatures} features What it can show.
 * @returns {AccessoryLayout | undefined} The layout, or undefined when the device has nothing to show.
 */
export function getAccessoryLayout(exposure: TuyaDeviceExposure, features: DeviceFeatures): AccessoryLayout | undefined {
  const units: LayoutUnit[] = [
    ...(features.thermostat === undefined ? [] : [{ type: 'thermostat', feature: features.thermostat } satisfies LayoutUnit]),
    ...features.lights.map((feature): LayoutUnit => ({ type: 'light', feature })),
    ...features.outlets.map((feature): LayoutUnit => ({ type: 'outlet', feature })),
    ...features.sensors.map((feature): LayoutUnit => ({ type: 'sensor', feature })),
    ...features.settingSwitches.map((feature): LayoutUnit => ({ type: 'setting', feature })),
  ];
  const [main, ...rest] = units;
  if (main === undefined || main.type === 'setting') return undefined;
  const isShown = (unit: LayoutUnit): boolean => (unit.type === 'setting' ? exposure.addedFeatures.includes(unit.feature.id) : !exposure.hiddenFeatures.includes(unit.feature.id));
  const layout: AccessoryLayout = { main, sides: rest.filter(isShown), isComposed: exposure.isComposed };
  if (main.type === 'outlet' && features.meter !== undefined && !exposure.hiddenFeatures.includes(meterFeatureId)) layout.meter = features.meter;
  if (features.battery !== undefined) layout.battery = features.battery;
  return layout;
}
