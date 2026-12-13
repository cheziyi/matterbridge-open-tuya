/**
 * @file vitest/accessory/thermostat.test.ts
 * @description This file contains the tests for the heating thermostat of a Tuya device and its Matter endpoint.
 * @author Valentin Krastev
 */

/**
 * WARNING!!!
 * The tests in this unit are supposed to run sequentially because they depend on the Matter state.
 */

import type { MatterbridgeEndpoint } from 'matterbridge';
import { thermostat } from 'matterbridge';
import type { ActionContext } from 'matterbridge/matter';
import { Thermostat } from 'matterbridge/matter/clusters';
import { log, setupTest } from 'matterbridge/test-utils/vitest';
import { addDevice, aggregator, createServerNode, createTestEnvironment, startServerNode, stopServerNode } from 'matterbridge/test-utils/vitest/matter';
import { TuyaError, type TuyaDeviceEntry } from 'open-tuya';

import { type DeviceConnection, TuyaAccessory } from '../../src/accessory/tuyaAccessory.js';
import { getDeviceFeatures } from '../../src/features.js';
import { connectionOf, createDeviceConfig, createFakeClient, entryOf, type FakeClient, modelessThermostatEntry, thermostatFile, unmeasuredHeaterFile } from '../fakeTuya.js';

const online = { fabric: 1 } as unknown as ActionContext;
const vendorId = 0xfff1;

/**
 * Write an attribute the way a controller does: the value lands, then the change is announced with a fabric
 *
 * @param {MatterbridgeEndpoint} endpoint The endpoint.
 * @param {string} attribute The attribute of the thermostat cluster.
 * @param {number} value The value.
 * @returns {Promise<void>} Resolves when the change is announced.
 */
async function writeAsController(endpoint: MatterbridgeEndpoint, attribute: string, value: number): Promise<void> {
  const previous: unknown = endpoint.getAttribute('Thermostat', attribute);
  await endpoint.setAttribute('Thermostat', attribute, value as never);
  const events = endpoint.eventsOf('thermostat') as Record<string, { emit: (...parameters: unknown[]) => void } | undefined>;
  events[`${attribute}$Changed`]?.emit(value, previous, online);
}

/**
 * Build a thermostat and add its endpoints to the test aggregator
 *
 * @param {string} file The tuya-local file of its catalog entry.
 * @param {FakeClient} client The client of the device.
 * @param {string} deviceId The device ID.
 * @param {TuyaDeviceEntry} [entry] Its catalog entry, when it is not the one of the file.
 * @returns {Promise<TuyaAccessory>} The started accessory.
 */
async function startThermostat(file: string, client: FakeClient, deviceId: string, entry: TuyaDeviceEntry = entryOf(file)): Promise<TuyaAccessory> {
  const accessory = new TuyaAccessory({
    config: createDeviceConfig(file, { deviceId, name: 'Floor' }),
    entry,
    features: getDeviceFeatures(entry),
    productName: 'Thermostat',
    createConnection: (): DeviceConnection => connectionOf(client),
    log,
    vendorId,
  });
  for (const endpoint of accessory.endpoints) expect(await addDevice(aggregator, endpoint)).toBe(true);
  expect(await accessory.start()).toBe(true);
  return accessory;
}

await setupTest('Thermostat', false);

describe('thermostats', () => {
  beforeAll(async () => {
    await createTestEnvironment();
    await createServerNode(6305);
    await startServerNode();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await stopServerNode();
    vi.restoreAllMocks();
  });

  describe('a floor heating thermostat', () => {
    let client: FakeClient;
    let accessory: TuyaAccessory;

    test('should be a heating thermostat that shows what the device reports', async () => {
      client = createFakeClient({ climate: { hvacMode: 'heat', targetTemperature: 24, currentTemperature: 23.5, temperatureUnit: 'C', childLock: true } });
      accessory = await startThermostat(thermostatFile, client, 'bf0000000000000021aa');
      const { endpoint } = accessory;
      expect(endpoint.deviceTypes.has(thermostat.code)).toBe(true);
      expect(endpoint.getAttribute(Thermostat, 'controlSequenceOfOperation')).toBe(Thermostat.ControlSequenceOfOperation.HeatingOnly);
      expect(endpoint.getAttribute(Thermostat, 'systemMode')).toBe(Thermostat.SystemMode.Heat);
      expect(endpoint.getAttribute(Thermostat, 'localTemperature')).toBe(2350);
      expect(endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(2400);
      expect(endpoint.getAttribute(Thermostat, 'minHeatSetpointLimit')).toBe(500);
      expect(endpoint.getAttribute(Thermostat, 'maxHeatSetpointLimit')).toBe(4000);
    });

    test('should show the mode off and the temperature the device pushes', async () => {
      client.push({ climate: { hvacMode: 'off', currentTemperature: 18 } });
      await accessory.readDataPoints();
      expect(accessory.endpoint.getAttribute(Thermostat, 'systemMode')).toBe(Thermostat.SystemMode.Off);
      expect(accessory.endpoint.getAttribute(Thermostat, 'localTemperature')).toBe(1800);
    });

    test('should show a set point outside the range at the nearest end of it', async () => {
      client.push({ climate: { targetTemperature: 60 } });
      await accessory.readDataPoints();
      expect(accessory.endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(4000);
      client.push({ climate: { targetTemperature: 24 } });
      await accessory.readDataPoints();
    });

    test('should show heating while the device reports it heats', async () => {
      client.push({ climate: { hvacAction: 'heating' } });
      await accessory.readDataPoints();
      expect(accessory.endpoint.getAttribute(Thermostat, 'thermostatRunningState')).toMatchObject({ heat: true });
      client.push({ climate: { hvacAction: 'idle' } });
      await accessory.readDataPoints();
      expect(accessory.endpoint.getAttribute(Thermostat, 'thermostatRunningState')).toMatchObject({ heat: false });
    });

    test('should write the set point a controller sets, in °C', async () => {
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2150);
      await vi.waitFor(() => expect(client.writeControls).toHaveBeenCalledWith({ climate: { targetTemperature: 21.5 } }));
      await vi.waitFor(() => expect(log.info).toHaveBeenCalledWith('"Floor" set thermostat targetTemperature 21.5'));
      expect(client.readControls).not.toHaveBeenCalled();
    });

    test('should write the set point to the step the device takes, and show what it holds', async () => {
      // The device takes half degrees in °C.
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2137);
      await vi.waitFor(() => expect(client.writeControls).toHaveBeenCalledWith({ climate: { targetTemperature: 21.5 } }));
      await vi.waitFor(() => expect(accessory.endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(2150));
    });

    test('should write the set point in °F to a device that reports °F, in whole degrees', async () => {
      client.push({ climate: { temperatureUnit: 'F' } });
      await accessory.readDataPoints();
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2000);
      await vi.waitFor(() => expect(client.writeControls).toHaveBeenCalledWith({ climate: { targetTemperature: 68 } }));
      // 21.5 °C is 70.7 °F, which the device stores as 71 °F: Matter shows the 21.67 °C it holds.
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2150);
      await vi.waitFor(() => expect(client.writeControls).toHaveBeenCalledWith({ climate: { targetTemperature: 71 } }));
      await vi.waitFor(() => expect(accessory.endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(2167));
      client.push({ climate: { temperatureUnit: 'C', targetTemperature: 20 } });
      await accessory.readDataPoints();
      expect(accessory.endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(2000);
    });

    test('should turn the heating on and off as a controller sets the mode', async () => {
      await writeAsController(accessory.endpoint, 'systemMode', Thermostat.SystemMode.Heat);
      await vi.waitFor(() => expect(client.writeControls).toHaveBeenCalledWith({ climate: { hvacMode: 'heat' } }));
      await writeAsController(accessory.endpoint, 'systemMode', Thermostat.SystemMode.Off);
      await vi.waitFor(() => expect(client.writeControls).toHaveBeenCalledWith({ climate: { hvacMode: 'off' } }));
    });

    test('should show the mode the device holds when it does not take the write', async () => {
      client.writeControls.mockRejectedValueOnce(new TuyaError('CONNECTION_FAILED', 'The device does not answer'));
      client.values = { climate: { hvacMode: 'off', targetTemperature: 20, currentTemperature: 18, temperatureUnit: 'C' } };
      await writeAsController(accessory.endpoint, 'systemMode', Thermostat.SystemMode.Heat);
      await vi.waitFor(() => expect(log.error).toHaveBeenCalledWith('"Floor" did not take thermostat hvacMode heat: The device does not answer'));
      await accessory.readDataPoints();
      expect(accessory.endpoint.getAttribute(Thermostat, 'systemMode')).toBe(Thermostat.SystemMode.Off);
    });

    test('should show the set point the device last reported when it neither takes a write nor answers the read after it', async () => {
      client.writeControls.mockRejectedValueOnce(new TuyaError('REQUEST_TIMED_OUT', 'no answer'));
      client.readControls.mockRejectedValueOnce(new TuyaError('REQUEST_TIMED_OUT', 'no answer'));
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2600);
      await vi.waitFor(() => expect(log.error).toHaveBeenCalledWith('"Floor" did not take thermostat targetTemperature 26: no answer'));
      await vi.waitFor(() => expect(accessory.endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(2000));
    });

    test('should keep what it shows when the device pushes a change to another component', async () => {
      client.push({ device: { other: 1 } });
      await accessory.readDataPoints();
      expect(accessory.endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(2000);
      expect(accessory.endpoint.getAttribute(Thermostat, 'systemMode')).toBe(Thermostat.SystemMode.Off);
      expect(client.writeControls).not.toHaveBeenCalled();
    });

    test('should keep the set point a controller asked for when the device pushes only the temperature of the room', async () => {
      // A write still on its way to the device: Matter shows the set point asked for, the device still holds 20.
      await accessory.endpoint.setAttribute('Thermostat', 'occupiedHeatingSetpoint', 2550 as never);
      client.push({ climate: { currentTemperature: 19 } });
      await accessory.readDataPoints();
      expect(accessory.endpoint.getAttribute(Thermostat, 'localTemperature')).toBe(1900);
      expect(accessory.endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(2550);
      expect(accessory.endpoint.getAttribute(Thermostat, 'systemMode')).toBe(Thermostat.SystemMode.Off);
    });

    test('should not write what it shows of the device itself', async () => {
      client.push({ climate: { targetTemperature: 22 } });
      await accessory.readDataPoints();
      expect(client.writeControls).not.toHaveBeenCalled();
      await accessory.dispose();
    });

    test('should write nothing a controller sets once disposed', async () => {
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2300);
      await writeAsController(accessory.endpoint, 'systemMode', Thermostat.SystemMode.Off);
      expect(log.info).not.toHaveBeenCalledWith(expect.stringMatching(/^"Floor" received thermostat/));
      expect(client.writeControls).not.toHaveBeenCalled();
    });
  });

  describe('a thermostat that reports only its mode', () => {
    test('should show the mode, no temperature of the room, and the set point the endpoint starts with', async () => {
      const client = createFakeClient({ climate: { hvacMode: 'off' } });
      const accessory = await startThermostat(thermostatFile, client, 'bf0000000000000023aa');
      expect(accessory.endpoint.getAttribute(Thermostat, 'systemMode')).toBe(Thermostat.SystemMode.Off);
      // The set point starts in the middle of its range.
      expect(accessory.endpoint.getAttribute(Thermostat, 'localTemperature')).toBeNull();
      expect(accessory.endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(2300);
      await accessory.dispose();
    });
  });

  describe('a radiator that reads no temperature of the room', () => {
    test('should show no temperature of the room, and the set point it reports', async () => {
      const client = createFakeClient({ climate: { hvacMode: 'heat', targetTemperatureInC: 21 } });
      const accessory = await startThermostat(unmeasuredHeaterFile, client, 'bf0000000000000025aa');
      expect(accessory.endpoint.getAttribute(Thermostat, 'localTemperature')).toBeNull();
      expect(accessory.endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(2100);
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2250);
      await vi.waitFor(() => expect(client.writeControls).toHaveBeenCalledWith({ climate: { targetTemperatureInC: 23 } }));
      await accessory.dispose();
    });
  });

  describe('a thermostat that has not answered yet', () => {
    /**
     * Build a thermostat whose first read gets no answer
     *
     * @param {FakeClient} client The client of the device, whose read rejects once already.
     * @param {string} deviceId The device ID.
     * @param {string} [file] The tuya-local file of its catalog entry.
     * @returns {Promise<TuyaAccessory>} The accessory, started without an answer.
     */
    async function startSilent(client: FakeClient, deviceId: string, file: string = thermostatFile): Promise<TuyaAccessory> {
      const accessory = new TuyaAccessory({
        config: createDeviceConfig(file, { deviceId, name: 'Silent' }),
        entry: entryOf(file),
        features: getDeviceFeatures(entryOf(file)),
        productName: 'Thermostat',
        createConnection: (): DeviceConnection => connectionOf(client),
        log,
        vendorId,
      });
      for (const endpoint of accessory.endpoints) expect(await addDevice(aggregator, endpoint)).toBe(true);
      expect(await accessory.start()).toBe(false);
      return accessory;
    }

    test('should read the unit of the device before it writes a set point', async () => {
      const client = createFakeClient({ climate: { hvacMode: 'heat', targetTemperature: 68, currentTemperature: 66, temperatureUnit: 'F' } });
      client.readControls.mockRejectedValueOnce(new TuyaError('REQUEST_TIMED_OUT', 'no answer'));
      const accessory = await startSilent(client, 'bf0000000000000024aa');
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2150);
      await vi.waitFor(() => expect(client.writeControls).toHaveBeenCalledWith({ climate: { targetTemperature: 71 } }));
      expect(client.readControls).toHaveBeenCalledTimes(2);
      await accessory.dispose();
    });

    test('should write in °C to a device that answers without its unit', async () => {
      const client = createFakeClient({ climate: { hvacMode: 'heat', targetTemperature: 20, currentTemperature: 19 } });
      client.readControls.mockRejectedValueOnce(new TuyaError('REQUEST_TIMED_OUT', 'no answer'));
      const accessory = await startSilent(client, 'bf0000000000000026aa');
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2150);
      await vi.waitFor(() => expect(client.writeControls).toHaveBeenCalledWith({ climate: { targetTemperature: 21.5 } }));
      await accessory.dispose();
    });

    test('should write a set point at once to a device whose unit the catalog gives', async () => {
      const client = createFakeClient({ climate: { hvacMode: 'heat', targetTemperatureInC: 21 } });
      client.readControls.mockRejectedValueOnce(new TuyaError('REQUEST_TIMED_OUT', 'no answer'));
      const accessory = await startSilent(client, 'bf0000000000000028aa', unmeasuredHeaterFile);
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2250);
      await vi.waitFor(() => expect(client.writeControls).toHaveBeenCalledWith({ climate: { targetTemperatureInC: 23 } }));
      expect(client.readControls).toHaveBeenCalledTimes(1);
      await accessory.dispose();
    });

    test('should not write a set point while the device does not answer, and show the one before', async () => {
      const client = createFakeClient({ climate: { hvacMode: 'heat', targetTemperature: 68, currentTemperature: 66, temperatureUnit: 'F' } });
      client.readControls.mockRejectedValue(new TuyaError('REQUEST_TIMED_OUT', 'no answer'));
      const accessory = await startSilent(client, 'bf0000000000000027aa');
      await writeAsController(accessory.endpoint, 'occupiedHeatingSetpoint', 2150);
      await vi.waitFor(() => expect(log.error).toHaveBeenCalledWith('"Silent" did not take thermostat set point 21.5 °C: its unit is not known until it answers'));
      await vi.waitFor(() => expect(accessory.endpoint.getAttribute(Thermostat, 'occupiedHeatingSetpoint')).toBe(2300));
      expect(client.writeControls).not.toHaveBeenCalled();
      await accessory.dispose();
    });
  });

  describe('a thermostat with no HVAC mode', () => {
    test('should heat whatever mode a controller sets, and show the heat mode again', async () => {
      const client = createFakeClient({ climate: { targetTemperature: 21, currentTemperature: 20, temperatureUnit: 'C' } });
      const accessory = await startThermostat(thermostatFile, client, 'bf0000000000000022aa', modelessThermostatEntry());
      expect(getDeviceFeatures(modelessThermostatEntry()).thermostat?.mode).toBeUndefined();
      await writeAsController(accessory.endpoint, 'systemMode', Thermostat.SystemMode.Off);
      await vi.waitFor(() => expect(accessory.endpoint.getAttribute(Thermostat, 'systemMode')).toBe(Thermostat.SystemMode.Heat));
      expect(log.info).toHaveBeenCalledWith('"Floor" has no mode to set: it heats whatever mode is asked for');
      expect(client.writeControls).not.toHaveBeenCalled();
      await accessory.dispose();
    });
  });
});
