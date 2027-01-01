/** The JSON format, version 1.0. docs/format.md describes it for people. */

export type Units = 'in' | 'ft' | 'us-ft' | 'mm' | 'cm' | 'm' | 'unitless';
export type Point3 = [x: number, y: number, z: number];
export type Point2 = [x: number, y: number];
export type Color = number | 'byLayer' | 'byBlock';
export type LineWeight = number | 'default' | 'byLayer' | 'byBlock';

export const ATTACHMENTS = [
  'topLeft', 'topCenter', 'topRight',
  'middleLeft', 'middleCenter', 'middleRight',
  'bottomLeft', 'bottomCenter', 'bottomRight',
] as const;
export type Attachment = (typeof ATTACHMENTS)[number];

/** AutoCAD's 24 line thicknesses, in millimetres, in the order DWG numbers them. */
export const LINE_WEIGHTS = [
  0, 0.05, 0.09, 0.13, 0.15, 0.18, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5,
  0.53, 0.6, 0.7, 0.8, 0.9, 1, 1.06, 1.2, 1.4, 1.58, 2, 2.11,
] as const;

interface Base {
  layer: string;
  color?: Color;
  lineType?: string;
  lineWeight?: LineWeight;
  lineTypeScale?: number;
  visible?: boolean;
  /** The DWG handle. Added when reading, ignored when writing. */
  id?: string;
}

export interface TextLook {
  style?: string;
  widthFactor?: number;
  oblique?: number;
}

export interface Line extends Base { type: 'line'; start: Point3; end: Point3 }
export interface Polyline extends Base {
  type: 'polyline';
  points: [x: number, y: number, bulge?: number][];
  closed?: boolean;
  elevation?: number;
  width?: number;
}
export interface Circle extends Base { type: 'circle'; center: Point3; radius: number }
export interface Arc extends Base { type: 'arc'; center: Point3; radius: number; startAngle: number; endAngle: number }
export interface PointItem extends Base { type: 'point'; position: Point3 }
export interface Text extends Base, TextLook { type: 'text'; position: Point3; height: number; rotation?: number; text: string }
export interface MText extends Base {
  type: 'mtext';
  position: Point3;
  attachment?: Attachment;
  height: number;
  width: number;
  rotation?: number;
  text: string;
  style?: string;
}
export interface AttributeDefinition extends TextLook {
  tag: string;
  position: Point3;
  height: number;
  rotation?: number;
  visible?: boolean;
}
export interface Attribute extends AttributeDefinition { value: string }
export interface Insert extends Base {
  type: 'insert';
  block: string;
  position: Point3;
  scale?: Point3;
  rotation?: number;
  attributes?: Attribute[];
}
export type Entity = Line | Polyline | Circle | Arc | PointItem | Text | MText | Insert;

export interface Viewport extends Base {
  type: 'viewport';
  center: Point3;
  width: number;
  height: number;
  viewCenter: Point2;
  viewHeight: number;
  twist?: number;
  hiddenLayers?: string[];
  locked?: boolean;
}

export interface Skipped {
  type: string;
  count: number;
  reason: string;
  /** Where they are. Items with no usable position are only counted. */
  positions: Point2[];
}

export interface LineTypeText { at: number; text: string; style: string; height: number; offset: Point2; rotation?: number }
export interface LineType { name: string; description?: string; pattern: number[]; texts?: LineTypeText[] }
export interface TextStyle { name: string; font: string; widthFactor?: number; oblique?: number }
export interface Layer {
  name: string;
  color: number;
  lineType?: string;
  lineWeight?: LineWeight;
  visible?: boolean;
  plot?: boolean;
}
export interface Block {
  name: string;
  basePoint: Point3;
  attributes?: AttributeDefinition[];
  entities: Entity[];
  skipped?: Skipped[];
}
export interface Layout {
  name: string;
  paper: { size: Point2; unit: 'mm' | 'in'; margins?: [left: number, bottom: number, right: number, top: number] };
  entities: (Entity | Viewport)[];
  skipped?: Skipped[];
}

export interface Drawing {
  format: 'powerami-dwg';
  version: string;
  units: Units;
  lineTypeScale?: number;
  lineTypes?: LineType[];
  textStyles?: TextStyle[];
  layers?: Layer[];
  blocks?: Block[];
  entities: Entity[];
  layouts?: Layout[];
  source?: { dwgVersion: string; unitsFrom: 'drawing' | 'user' };
  skipped?: Skipped[];
  warnings?: string[];
}
