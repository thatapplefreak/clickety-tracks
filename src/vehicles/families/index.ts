// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only

/**
 * Shape families: the shapes several catalog vehicles share, each drawn from shape
 * and paint parameters. A vehicle keeps its own colours and adds its own details on
 * top. Body geometry is built once per shape (see `sharedShape` in `../parts`), so
 * vehicles of one shape share it and differ only in paint.
 *
 * Like `../parts`, this draws nothing until the 3D view has loaded, and pulls no 3D
 * code into the page's first load: it imports only `../parts` and `../../paint`.
 */

export * from './gear';
export * from './painted';
export * from './moulded';
export * from './diesel';
export * from './lot';
export * from './vans';
export * from './wagons';
export * from './working';
export * from './road';

/**
 * Every shape family by the key its body is cached under, with the catalog vehicles
 * drawn from it. Vehicles not listed have a shape of their own, on shared gear.
 */
export const SHAPE_FAMILIES: Readonly<Record<string, readonly string[]>> = {
  'side-tank-engine': ['thomas', 'thomas_happy_birthday'],
  'saddle-tank-engine': ['percy', 'percy_snow'],
  'domed-tank-engine': ['stepney', 'oliver'],
  'lady-tank-engine': ['lady', 'lady_battery'],
  'narrow-gauge-tank-engine': ['fearless_freddie', 'peter_sam'],
  'classic-tender-engine': ['james_engine', 'edward_engine', 'henry_engine'],
  'long-boiler-engine': ['lime_green_steam', 'black_steam_engine'],
  'coal-tender': ['james_tender', 'edward_tender', 'henry_tender'],
  'diesel-shunter': ['splatter', 'dodge'],
  'box-cab-diesel': ['green_engine_21', 'blue_yellow_diesel_21'],
  coach: ['clarabel', 'henrietta'],
  'box-van': ['box_car', 'happy_birthday_box_car'],
  'sesame-van': ['sesame_pigeon_caboose', 'sesame_elmo_oscar_car'],
  'log-car': ['henrys_forest_log_car', 'sawmill_log_car'],
  'barrel-car': ['barrel_car_purple', 'barrel_car_blue', 'barrel_car_dairy'],
  tanker: ['tidmouth_milk_tanker', 'tar_tanker'],
  'crate-car': ['red_cargo_crate_car', 'yumsters_cargo_car'],
  'flat-wagon': ['ballast_loader_car', 'breakdown_flatbed_car', 'handcar'],
  'construction-flat': ['cement_mixer_car', 'dumper_car'],
  'cylinder-aquarium': ['aquarium_car_octopus', 'aquarium_car_shark'],
  crawler: ['terence', 'byron_bulldozer'],
};
