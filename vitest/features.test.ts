/**
 * @file vitest/features.test.ts
 * @description This file contains the tests for what a device of the catalog can show in Matter.
 * @author Calvin Che
 */

import { MODEL_CATEGORIES as modelCategories, type TuyaDeviceEntry } from 'open-tuya';

import {
  createModelEntry,
  findCatalogEntry,
  findDeviceEntry,
  getDeviceFeatures,
  getEntrySupport,
  getProductName,
  labelControl,
  MODEL_CATEGORIES,
  pickSupportedEntry,
  readThermostat,
  readValue,
} from '../src/features.js';
import {
  colorBulbFile,
  coolingThermostatFile,
  dualDimmerFile,
  entryOf,
  fanFile,
  leakFile,
  modelessCoolingThermostatFile,
  motionModel,
  multiSensorFile,
  pathLightsFile,
  plugFile,
  stripFile,
  thermostatFile,
  whiteBulbFile,
} from './fakeTuya.js';

describe('labelControl', () => {
  test('should name the power of a device Power', () => {
    for (const name of ['on', 'switch', 'power', 'mainSwitch', 'relay']) expect(labelControl(name)).toBe('Power');
  });

  test('should turn a camel case name with a number into words', () => {
    expect(labelControl('outlet2')).toBe('Outlet 2');
    expect(labelControl('switch12')).toBe('Switch 12');
    expect(labelControl('childLock')).toBe('Child Lock');
    expect(labelControl('cameraPrivacy')).toBe('Camera Privacy');
  });

  test('should spell USB in capitals and drop a Switch after it', () => {
    expect(labelControl('usb')).toBe('USB');
    expect(labelControl('usbSwitch')).toBe('USB');
    expect(labelControl('usb2')).toBe('USB 2');
  });
});

describe('getDeviceFeatures', () => {
  test('should give a plug one outlet and a meter in the units of the catalog', () => {
    const features = getDeviceFeatures(entryOf(plugFile));
    expect(features.outlets).toEqual([{ id: 'device.on', component: 'device', control: 'on', label: 'Power' }]);
    expect(features.sensors).toEqual([]);
    expect(features.meter).toEqual({
      power: { component: 'device', control: 'powerInW', unit: 'W' },
      voltage: { component: 'device', control: 'voltageInV', unit: 'V' },
      current: { component: 'device', control: 'currentInMilliamps', unit: 'mA' },
    });
    expect(features.battery).toBeUndefined();
  });

  test('should give a power strip an outlet for each socket and its child lock as a setting switch', () => {
    const features = getDeviceFeatures(entryOf(stripFile));
    expect(features.outlets.map((outlet) => outlet.label)).toEqual(['Outlet 1', 'Outlet 2', 'Outlet 3', 'Outlet 4', 'Outlet 5']);
    expect(features.settingSwitches).toEqual([{ id: 'device.childLock', component: 'device', control: 'childLock', label: 'Child Lock' }]);
    expect(features.meter).toBeUndefined();
  });

  test('should give a sensor each reading once, its battery and its indicator light', () => {
    const features = getDeviceFeatures(entryOf(multiSensorFile));
    expect(features.outlets).toEqual([]);
    expect(features.sensors.map((sensor) => [sensor.kind, sensor.control])).toEqual([
      ['temperature', 'temperature'],
      ['humidity', 'humidityInPercent'],
      ['illuminance', 'illuminanceInLux'],
      ['occupancy', 'occupancy'],
    ]);
    expect(features.sensors[0]).toMatchObject({ label: 'Temperature', unitFrom: 'temperatureUnit' });
    expect(features.sensors[1]).toMatchObject({ label: 'Humidity', unit: '%' });
    expect(features.battery).toEqual({ component: 'device', control: 'batteryInPercent' });
    expect(features.settingSwitches).toEqual([{ id: 'indicator.on', component: 'indicator', control: 'on', label: 'Indicator' }]);
  });

  test('should take a reading of moisture without a unit for a water leak', () => {
    const features = getDeviceFeatures(entryOf(leakFile));
    expect(features.sensors).toEqual([{ id: 'device.moisture', kind: 'waterLeak', label: 'Water Leak', component: 'device', control: 'moisture' }]);
  });

  test('should leave out a switch that is read-only, and give an entry without a device component nothing', () => {
    const entry: TuyaDeviceEntry = {
      name: 'Test',
      products: [],
      dataPoints: { '1': { type: 'boolean' }, '2': { type: 'boolean' } },
      components: {
        device: { on: { dataPoint: '1', kind: 'switch', readOnly: true }, keytone: { dataPoint: '2', kind: 'switch', category: 'diagnostic' } },
        backlight: { on: { dataPoint: '2', kind: 'switch', readOnly: true } },
      },
      source: { file: 'test.yaml', commit: '0' },
    };
    expect(getDeviceFeatures(entry)).toEqual({ lights: [], outlets: [], settingSwitches: [], sensors: [] });
    expect(getDeviceFeatures({ ...entry, components: {} })).toEqual({ lights: [], outlets: [], settingSwitches: [], sensors: [] });
  });

  test('should take the open door of a binary sensor as a contact, read from the catalog or from its type', () => {
    const entry: TuyaDeviceEntry = {
      name: 'Door',
      products: [],
      dataPoints: { '1': { type: 'boolean' }, '2': { type: 'string' } },
      components: {
        device: {
          door: { dataPoint: '1', kind: 'sensor', measures: 'door', readOnly: true },
          motion: { dataPoint: '2', kind: 'sensor', measures: 'motion', readOnly: true, otherwise: true },
          maximumTemperatureInC: { dataPoint: '1', kind: 'sensor', measures: 'temperature', unit: 'C' },
        },
      },
      source: { file: 'door.yaml', commit: '0' },
    };
    expect(getDeviceFeatures(entry).sensors.map((sensor) => sensor.kind)).toEqual(['occupancy', 'contact']);
  });
});

describe('lights', () => {
  test('should give a bulb of a colour and a white its brightness, its colour temperature, its colour and its mode', () => {
    expect(getDeviceFeatures(entryOf(colorBulbFile)).lights).toEqual([
      {
        id: 'light.on',
        component: 'light',
        control: 'on',
        label: 'Light',
        brightness: { control: 'brightness', min: 10, max: 1000 },
        colorTemperature: { control: 'colorTemperatureInK', min: 2700, max: 6500 },
        color: {
          hue: { control: 'hue', min: 0, max: 360 },
          saturation: { control: 'saturation', min: 0, max: 1000 },
          brightness: { control: 'colorBrightness', min: 0, max: 1000 },
        },
        mode: { control: 'colorMode', color: 'hs', white: 'color_temp' },
      },
    ]);
  });

  test('should give a white bulb no colour, and path lights a white with no colour temperature', () => {
    const [white] = getDeviceFeatures(entryOf(whiteBulbFile)).lights;
    expect(white?.colorTemperature).toEqual({ control: 'colorTemperatureInK', min: 2700, max: 6500 });
    expect(white?.color).toBeUndefined();
    expect(white?.mode).toBeUndefined();
    const [path] = getDeviceFeatures(entryOf(pathLightsFile)).lights;
    expect(path?.colorTemperature).toBeUndefined();
    expect(path?.mode).toEqual({ control: 'colorMode', color: 'hs', white: 'white' });
  });

  test('should give a dual dimmer a light for each channel', () => {
    expect(getDeviceFeatures(entryOf(dualDimmerFile)).lights.map((light) => [light.id, light.label, light.brightness?.max])).toEqual([
      ['light1.on', 'Light 1', 255],
      ['light2.on', 'Light 2', 255],
    ]);
  });

  test('should read the ranges of a light as the catalog gives them, and leave out what cannot be set', () => {
    const entry: TuyaDeviceEntry = {
      name: 'Test',
      products: [],
      dataPoints: { '1': { type: 'boolean' }, '2': { type: 'integer' }, '3': { type: 'integer' }, '4': { type: 'hex' }, '5': { type: 'string' } },
      components: {
        light: {
          on: { dataPoint: '1', kind: 'switch' },
          brightness: { dataPoint: '2', kind: 'number', min: 10, max: 1000, scale: 10 },
          colorTemperatureInK: { dataPoint: '3', kind: 'number', unit: 'K', min: 0, max: 255, targetRange: { min: 6000, max: 3000 } },
          hue: { dataPoint: '4', mask: 'FFFF0000', kind: 'number', min: 0, max: 360 },
          saturation: { dataPoint: '4', mask: '0000FFFF', kind: 'number', min: 0, max: 1000 },
          colorMode: { dataPoint: '5', kind: 'select', values: [{ raw: 'colour', value: 'hs' }] },
        },
        light2: {
          on: { dataPoint: '1', kind: 'switch' },
          brightness: { dataPoint: '2', kind: 'number', values: [{ raw: 1, value: 'low' }] },
          colorTemperatureInK: { dataPoint: '3', kind: 'number', min: 0, max: 0 },
          hue: { dataPoint: '4', kind: 'number', min: 0, max: 360 },
          saturation: { dataPoint: '4', kind: 'number', min: 0, max: 1000, readOnly: true },
        },
        light3: {
          on: { dataPoint: '1', kind: 'switch' },
          brightness: { dataPoint: '2', kind: 'number', min: 0, max: 1000, targetRange: { min: 0, max: 10_000 }, scale: 100 },
          colorTemperatureInK: { dataPoint: '3', kind: 'number', min: 0, max: 1000 },
          hue: { dataPoint: '4', kind: 'number', min: 0, max: 360 },
          saturation: { dataPoint: '4', kind: 'number', min: 0, max: 1000 },
          colorMode: { dataPoint: '5', kind: 'select', readOnly: true, values: [{ raw: 'colour', value: 'hs' }] },
        },
        light4: { on: { dataPoint: '1', kind: 'switch', readOnly: true } },
        light5: { colorMode: { dataPoint: '5', kind: 'select', values: [{ raw: 'scene', value: 'Scene' }] } },
        light6: {
          on: { dataPoint: '1', kind: 'switch' },
          hue: { dataPoint: '4', kind: 'number', min: 0, max: 360 },
          saturation: { dataPoint: '4', kind: 'number', min: 0, max: 1000 },
          colorMode: { dataPoint: '5', kind: 'select', values: [{ raw: 'scene', value: 'Scene' }] },
        },
        light7: {
          on: { dataPoint: '1', kind: 'switch' },
          hue: { dataPoint: '4', kind: 'number', min: 0, max: 360 },
          saturation: { dataPoint: '4', kind: 'number', min: 0, max: 1000 },
          colorMode: { dataPoint: '5', kind: 'select' },
        },
      },
      source: { file: 'test.yaml', commit: '0' },
    };
    const [first, second, third, ...others] = getDeviceFeatures(entry).lights;
    expect(first).toMatchObject({ brightness: { min: 1, max: 100 }, colorTemperature: { min: 3000, max: 6000 }, mode: { control: 'colorMode', color: 'hs' } });
    expect(first?.mode?.white).toBeUndefined();
    expect(first?.color?.brightness).toBeUndefined();
    expect(second).toEqual({ id: 'light2.on', component: 'light2', control: 'on', label: 'Light 2' });
    // A target range is divided by the scale, as open-tuya reads it, and a colour temperature of a raw range is no colour temperature.
    expect(third?.brightness).toEqual({ control: 'brightness', min: 0, max: 100 });
    expect(third?.colorTemperature).toBeUndefined();
    expect(third?.color).toBeDefined();
    expect(third?.mode).toBeUndefined();
    // A mode with no colour value is no mode.
    expect(others.map((light) => [light.id, light.mode])).toEqual([
      ['light6.on', undefined],
      ['light7.on', undefined],
    ]);
    const lightless = { ...entry, components: { light: entry.components.light4 ?? {} } };
    expect(getEntrySupport(lightless)).toBe('noControls');
  });
});

describe('thermostats', () => {
  test('should give a heating thermostat its set point within the limits, its temperature, its mode and its child lock', () => {
    const features = getDeviceFeatures(entryOf(thermostatFile));
    expect(features.thermostat).toEqual({
      id: 'climate.targetTemperature',
      component: 'climate',
      control: 'targetTemperature',
      label: 'Thermostat',
      setpoint: { control: 'targetTemperature', min: 5, max: 40 },
      current: 'currentTemperature',
      mode: 'hvacMode',
      action: 'hvacAction',
      unitFrom: 'temperatureUnit',
      steps: { C: 0.5, F: 1 },
    });
    expect(features.settingSwitches).toEqual([{ id: 'climate.childLock', component: 'climate', control: 'childLock', label: 'Child Lock' }]);
    expect(features.lights).toEqual([]);
    expect(features.outlets).toEqual([]);
  });

  test('should support a heating thermostat, and not one that also cools', () => {
    expect(getEntrySupport(entryOf(thermostatFile))).toBe('supported');
    expect(getEntrySupport(entryOf(coolingThermostatFile))).toBe('otherKind');
    expect(getDeviceFeatures(entryOf(coolingThermostatFile)).thermostat).toBeUndefined();
  });

  test('should read no thermostat without a set point to write, or with a range outside the limits', () => {
    expect(readThermostat({ currentTemperature: { dataPoint: '3', kind: 'sensor', measures: 'temperature', readOnly: true } })).toBeUndefined();
    expect(readThermostat({ targetTemperature: { dataPoint: '2', kind: 'number', measures: 'temperature', min: 50, max: 90 } })).toBeUndefined();
    expect(readThermostat({ targetTemperature: { dataPoint: '2', kind: 'number', measures: 'temperature', min: 10, max: 30 } })).toEqual({
      id: 'climate.targetTemperature',
      component: 'climate',
      control: 'targetTemperature',
      label: 'Thermostat',
      setpoint: { control: 'targetTemperature', min: 10, max: 30 },
      steps: { C: 1 },
    });
  });

  test('should not read a thermostat that reports it cools, nor one whose set point is far above a room', () => {
    // The Inkbird ITC-308 has no HVAC mode, and runs a fridge as well as a heater.
    expect(getEntrySupport(entryOf(modelessCoolingThermostatFile))).toBe('otherKind');
    // An oven goes up to 500 °C, a smoker to 590.
    expect(getEntrySupport(entryOf('casdon_td_pro_2.yaml'))).toBe('otherKind');
    expect(getEntrySupport(entryOf('inkbird_isc007bw_smokercontrol.yaml'))).toBe('otherKind');
  });

  test('should take the range of each unit from the conditions of the catalog, and the step of each', () => {
    // 16 to 30 in °C, 41 to 104 in °F (5 to 40 °C): the set points it takes in both.
    expect(getDeviceFeatures(entryOf('herschel_t_mt_thermostat.yaml')).thermostat).toMatchObject({
      setpoint: { min: 16, max: 30 },
      steps: { C: 0.5, F: 1 },
      unitFrom: 'temperatureUnit',
    });
    // 44 to 99 °F, written to another data point.
    expect(getDeviceFeatures(entryOf('devola_patio_heater.yaml')).thermostat).toMatchObject({ setpoint: { min: 6.67, max: 37.22 }, steps: { C: 1, F: 1 } });
  });

  test('should read the unit from a text control, and a unit the catalog gives', () => {
    // Its unit is a text control, which reads `C` or `F`.
    expect(getDeviceFeatures(entryOf('electric_panel_heater.yaml')).thermostat).toMatchObject({ setpoint: { min: 5, max: 40 }, unitFrom: 'temperatureUnit' });
    // In °C, whatever its unit control: no range in °F.
    expect(getDeviceFeatures(entryOf('hombli_thermostatic_radiator_valve.yaml')).thermostat).toMatchObject({
      setpoint: { min: 5, max: 30 },
      steps: { C: 0.5 },
      unit: 'C',
      unitFrom: 'temperatureUnit',
    });
    expect(readThermostat({ targetTemperature: { dataPoint: '2', kind: 'number', measures: 'temperature', unit: 'F', min: 41, max: 86, step: 2 } })).toMatchObject({
      setpoint: { min: 5, max: 30 },
      steps: { F: 2 },
      unit: 'F',
    });
  });

  test('should read no thermostat whose set points no single range takes in both units', () => {
    const unit = {
      dataPoint: '9',
      kind: 'select',
      values: [
        { raw: 'c', value: 'C' },
        { raw: 'f', value: 'F' },
      ],
    } as const;
    const setpoint = { dataPoint: '2', kind: 'number', measures: 'temperature', unitFrom: 'temperatureUnit', min: 5, max: 30 } as const;
    // 5 to 30 °F is below 0 °C.
    expect(readThermostat({ temperatureUnit: unit, targetTemperature: { ...setpoint, dependsOn: { dataPoint: '9', conditions: [{ when: ['f'], step: 1 }] } } })).toBeUndefined();
    // A range of one value in °F.
    expect(
      readThermostat({ temperatureUnit: unit, targetTemperature: { ...setpoint, dependsOn: { dataPoint: '9', conditions: [{ when: ['f'], min: 50, max: 50 }] } } }),
    ).toBeUndefined();
    // Conditions on another data point say nothing of the unit: 5 to 30 in °C only.
    expect(
      readThermostat({ temperatureUnit: unit, targetTemperature: { ...setpoint, dependsOn: { dataPoint: '8', conditions: [{ when: [true], min: 50, max: 50 }] } } }),
    ).toMatchObject({ setpoint: { min: 5, max: 30 }, steps: { C: 1 } });
  });

  test('should read no thermostat whose mode takes no values', () => {
    expect(
      readThermostat({
        targetTemperature: { dataPoint: '2', kind: 'number', measures: 'temperature', min: 10, max: 30 },
        hvacMode: { dataPoint: '1', kind: 'select' },
      }),
    ).toBeUndefined();
  });
});

describe('getEntrySupport', () => {
  test('should support a light, a plug, a strip and a sensor', () => {
    for (const file of [colorBulbFile, dualDimmerFile, plugFile, stripFile, multiSensorFile, leakFile]) expect(getEntrySupport(entryOf(file))).toBe('supported');
  });

  test('should not support a fan, nor a device with nothing to show', () => {
    expect(getEntrySupport(entryOf(fanFile))).toBe('otherKind');
    expect(getEntrySupport(entryOf('advwin_6l_petfeeder.yaml'))).toBe('noControls');
  });

  test('should pick the first entry the plugin supports', () => {
    expect(pickSupportedEntry([entryOf(fanFile), entryOf(plugFile)])?.source?.file).toBe(plugFile);
    expect(pickSupportedEntry([entryOf(fanFile)])).toBeUndefined();
  });
});

describe('catalog helpers', () => {
  test('should find an entry by its file, and nothing for a file it does not have', () => {
    expect(findCatalogEntry(plugFile)?.name).toBe('Energy monitoring smartplug');
    expect(findCatalogEntry('nothing.yaml')).toBeUndefined();
  });

  test('should name a product by its maker and its model, or by the entry', () => {
    const entry = entryOf(plugFile);
    expect(getProductName(entry, 'bWBb4e6BTZGie0Lv')).toBe('TopGreener TGWF115PRM');
    expect(getProductName(entry, '37mnhia3pojleqfh')).toBe('SP111-A');
    expect(getProductName(entry, 'other')).toBe('Energy monitoring smartplug');
  });

  test('should read the value of one control, and nothing for a control that is not reported', () => {
    const values = { device: { on: true } };
    expect(readValue(values, { component: 'device', control: 'on' })).toBe(true);
    expect(readValue(values, { component: 'device', control: 'off' })).toBeUndefined();
    expect(readValue(values, { component: 'light', control: 'on' })).toBeUndefined();
  });
});

describe('device models', () => {
  test('should build a motion sensor from its model, with its temperature and its battery', () => {
    const entry = createModelEntry(motionModel, 'pir');
    expect(entry?.name).toBe('Motion Sensor');
    expect(entry === undefined ? undefined : getEntrySupport(entry)).toBe('supported');
    const features = entry === undefined ? undefined : getDeviceFeatures(entry);
    expect(features?.sensors.map((sensor) => [sensor.kind, sensor.control, sensor.unit])).toEqual([
      ['temperature', 'temperatureInC', 'C'],
      ['occupancy', 'motion', undefined],
    ]);
    expect(features?.battery).toEqual({ component: 'device', control: 'batteryInPercent' });
  });

  test('should build nothing for a category the plugin does not name by a model, or a model it knows nothing of', () => {
    expect(createModelEntry(motionModel, 'dj')).toBeUndefined();
    // A plug's model knows its switches but not its meter: the catalog names it.
    expect(createModelEntry({ '1': { code: 'switch_1', type: 'boolean' } }, 'cz')).toBeUndefined();
    expect(createModelEntry(motionModel, 'toString')).toBeUndefined();
    expect(createModelEntry({ '1': { code: 'work_mode', type: 'enum' } }, 'pir')).toBeUndefined();
  });

  test('should name a product for each category open-tuya names by a model, and no other', () => {
    expect(Object.keys(MODEL_CATEGORIES).toSorted()).toEqual([...modelCategories].toSorted());
  });

  test('should find the entry of a stored device from its catalog file or from its model', () => {
    expect(findDeviceEntry({ catalogFile: plugFile })?.name).toBe('Energy monitoring smartplug');
    expect(findDeviceEntry({ model: motionModel, category: 'pir' })?.name).toBe('Motion Sensor');
    expect(findDeviceEntry({ model: motionModel })).toBeUndefined();
    expect(findDeviceEntry({})).toBeUndefined();
  });
});
