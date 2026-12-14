# Matterbridge Open Tuya changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.1] - 2026-12-14

### Fixed

- [devices]: Cut the product name and the names of the devices, and of their outlets, switches and sensors, to the 32 bytes Matter allows, not to 32 characters. A name with accents, characters of other scripts or a `™` could take more than 32 bytes, and the device was then left out of Matter.

## [0.3.0] - 2026-12-14

### Added

- [devices]: Control a thermostat that heats, such as a floor heating thermostat, as a Matter thermostat: its set point, the temperature it reads, its mode, heat or off, and whether it is heating. Its on/off settings, such as its child lock, can be added as switches. A thermostat that also cools, or one whose set point goes far above a room, such as an oven, is not controlled yet. A device that switches between °C and °F offers the set points it takes in both.

### Changed

- [devices]: Recognize more devices with the device catalog of @open-tuya/devices 0.3.5, such as the Acmelec AET7D and RTITEK T2G thermostats, and take its updated entries for devices already listed, such as the Avatto WT20R thermostats.

## [0.2.1] - 2026-11-26

### Fixed

- [devices]: Set the colour of a light reached through the Smart Life cloud, with open-tuya 0.3.2: the plugin read no colour from such a light, and each colour a Matter app set failed with an error in the log. A light reached on your network was not affected.

## [0.2.0] - 2026-11-26

### Added

- [devices]: Control Tuya lights and dimmers from Matter: each light of a catalog entry, and each channel of a dimmer, is an On/Off, Dimmable, Color Temperature or Extended Color Light, with its brightness, the colour temperature of its white, and its colour as a hue and a saturation or as x and y. A light that shows only colours takes a colour temperature as the colour nearest to it, and a light with a white of no colour temperature turns to its white.

## [0.1.0] - 2026-11-01

### Added

- [devices]: Control Tuya switches, plugs, power strips and sensors from Matter, built on open-tuya 0.3.1 and its device catalog: each outlet, the power and the energy of a device that measures them, the temperature, humidity, light, motion, contact and water leak sensors, the battery, and optional switches for settings such as the child lock and the light of the buttons.
- [devices]: Reach each device on the LAN first, found by the discovery or at a host given, and through the Tuya cloud otherwise, and the devices behind a gateway through the gateway.
- [setup]: Sign in by scanning a QR code with the Smart Life app, or with a cloud project of the Tuya developer platform.
- [setup]: Add the guided setup page: find the devices of the account, check each one, and choose its name and how it appears in Matter.
- [setup]: Name the controls of a sensor whose product the catalog does not list by the Tuya cloud's model of the device, before matching the catalog by its data points alone, which took a motion sensor for a water leak sensor.
