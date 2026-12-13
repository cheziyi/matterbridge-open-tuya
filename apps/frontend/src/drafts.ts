/**
 * @file apps/frontend/src/drafts.ts
 * @description The drafts the Connect and Options steps work on, and the choices of how a device appears in Matter.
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

import type { DeviceFeatures, Exposure, ListedDevice, StoredDevice } from './api.js';
import { type Draft, view } from './state.js';

/** The longest name Matter takes. */
const maxNameLength = 32;

/**
 * Tell whether two models of a device say the same
 *
 * The stored model and the one the cloud gives hold the same fields in another order, which says nothing.
 *
 * @param {unknown} left One model, or undefined for a device without one.
 * @param {unknown} right The other model, or undefined for a device without one.
 * @returns {boolean} True when both hold the same data points, whatever the order of their fields.
 */
export function hasSameModel(left: unknown, right: unknown): boolean {
  if (!isFields(left) || !isFields(right)) return JSON.stringify(left) === JSON.stringify(right);
  const names = Object.keys(left);
  return names.length === Object.keys(right).length && names.every((name) => hasSameModel(left[name], right[name]));
}

/**
 * Tell whether a value of a model is an object of named fields, whose order says nothing
 *
 * @param {unknown} value The value.
 * @returns {boolean} False for an array, whose order says something, and for any other value.
 */
function isFields(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Copy the choices of how a device appears in Matter, and nothing else
 *
 * @param {Exposure} source What to copy them from.
 * @returns {Exposure} The choices.
 */
export function pickExposure(source: Exposure): Exposure {
  return { hiddenFeatures: [...source.hiddenFeatures], addedFeatures: [...source.addedFeatures], isComposed: source.isComposed };
}

/**
 * Get the feature that is the device itself, and always shown: its thermostat, else its first light, else its first outlet, else its first sensor
 *
 * @param {DeviceFeatures} features What the device can show.
 * @returns {string | undefined} The id of the feature, or undefined for a device with none.
 */
export function mainFeatureId(features: DeviceFeatures): string | undefined {
  return (features.thermostat ?? features.lights[0] ?? features.outlets[0] ?? features.sensors[0])?.id;
}

/**
 * Tell whether a device shows its meter: the plugin gives the meter to the main unit when it is an outlet
 *
 * @param {DeviceFeatures} features What the device can show.
 * @returns {boolean} True when the device has a meter and its main unit is an outlet.
 */
export function hasMeter(features: DeviceFeatures): boolean {
  const [outlet] = features.outlets;
  return features.meter !== undefined && outlet !== undefined && mainFeatureId(features) === outlet.id;
}

/**
 * Drop the choices a device has no use for
 *
 * A feature the device does not have is neither left out nor added, so that the options stored are those of what it
 * can do.
 *
 * @param {Exposure} exposure The choices.
 * @param {DeviceFeatures} features What the device can show.
 * @returns {Exposure} The choices that apply to it.
 */
export function fitExposure(exposure: Exposure, features: DeviceFeatures): Exposure {
  const main = mainFeatureId(features);
  const shown = new Set([...features.lights, ...features.outlets, ...features.sensors].map((feature) => feature.id).filter((id) => id !== main));
  if (hasMeter(features)) shown.add('meter');
  const added = new Set(features.settingSwitches.map((feature) => feature.id));
  return {
    hiddenFeatures: exposure.hiddenFeatures.filter((id) => shown.has(id)),
    addedFeatures: exposure.addedFeatures.filter((id) => added.has(id)),
    isComposed: exposure.isComposed,
  };
}

/**
 * Find a name no device has yet: the name in the Smart Life app, or that name with a number after it, such as "Desk Lamp 2"
 *
 * @param {string} base The name in the Smart Life app.
 * @param {ReadonlySet<string>} taken The names in use.
 * @returns {string} The name, of at most 32 characters.
 */
function uniqueName(base: string, taken: ReadonlySet<string>): string {
  const trimmed = base.trim().slice(0, maxNameLength).trimEnd();
  if (trimmed === '' || !taken.has(trimmed)) return trimmed;
  for (let count = 2; ; count++) {
    const suffix = ` ${count}`;
    const name = `${trimmed.slice(0, maxNameLength - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(name)) return name;
  }
}

/**
 * Draft the devices picked in the Find step, each named after its name in the Smart Life app
 *
 * Two devices can share a name there, so each draft gets one no stored device and no draft before it has.
 *
 * @param {readonly ListedDevice[]} devices The devices picked.
 * @returns {Draft[]} The drafts, new and with nothing left out or added yet.
 */
export function draftsFromDevices(devices: readonly ListedDevice[]): Draft[] {
  const taken = new Set((view.setup?.devices ?? []).map((device) => device.name));
  return devices.map((listed) => {
    const name = uniqueName(listed.name, taken);
    taken.add(name);
    return {
      device: { deviceId: listed.deviceId, cloudName: listed.name, productKey: listed.productKey, category: listed.category },
      name,
      host: '',
      version: '',
      isCloudOnly: false,
      isNew: true,
      hiddenFeatures: [],
      addedFeatures: [],
      isComposed: false,
    };
  });
}

/**
 * Draft a stored device, to check it again and change its options
 *
 * @param {StoredDevice} device The device as the plugin stores it.
 * @returns {Draft} The draft, with its options as stored.
 */
export function draftFromStored(device: StoredDevice): Draft {
  return {
    device: { deviceId: device.deviceId, cloudName: device.cloudName, productKey: device.productKey, category: device.category },
    name: device.name,
    host: device.host ?? '',
    version: device.version ?? '',
    isCloudOnly: device.isCloudOnly ?? false,
    isNew: false,
    catalogFile: device.catalogFile,
    model: device.model,
    productName: device.productName,
    features: device.features,
    values: device.values,
    ...pickExposure(device),
  };
}
