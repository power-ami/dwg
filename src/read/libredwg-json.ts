/** The parts of LibreDWG's own JSON that reading uses. Field names are LibreDWG's. */

/** Numbers in a handle: code, size, value, and for most references the handle itself, which is always last. */
export type Handle = number[];
export type RawColor = number | { index?: number; rgb?: string; flag?: number };
export interface RawData { code?: number; value?: unknown; handle?: Handle }
export interface RawDash {
  length: number;
  shape_flag?: number;
  /** For text: where it starts in `strings_area`. */
  complex_shapecode?: number;
  text?: string;
  style?: Handle;
  scale?: number;
  rotation?: number;
  x_offset?: number;
  y_offset?: number;
}

/** One entity or table entry. LibreDWG leaves out what a drawing does not have, so nearly all is optional. */
export interface RawObject {
  entity?: string;
  object?: string;
  handle?: Handle;
  name?: string;
  eed?: RawData[];

  layer?: Handle;
  ltype?: Handle;
  ltype_flags?: number;
  ltype_scale?: number;
  linewt?: number;
  color?: RawColor;
  invisible?: number;
  entmode?: number;
  extrusion?: number[];
  thickness?: number;
  elevation?: number;
  flag?: number;
  flags?: number;

  start?: number[];
  end?: number[];
  center?: number[];
  radius?: number;
  start_angle?: number;
  end_angle?: number;
  x?: number;
  y?: number;
  z?: number;

  points?: number[][];
  bulges?: number[];
  widths?: number[][];
  const_width?: number;
  first_vertex?: Handle;
  last_vertex?: Handle;
  vertex?: Handle[];
  point?: number[];
  bulge?: number;
  start_width?: number;
  end_width?: number;

  ins_pt?: number[];
  /** The point that text is centered on or ends at. Left out when it is the same as `ins_pt`. */
  alignment_pt?: number[];
  horiz_alignment?: number;
  vert_alignment?: number;
  height?: number;
  rotation?: number;
  text_value?: string;
  style?: Handle;
  width_factor?: number;
  oblique_angle?: number;
  tag?: string;
  default_value?: string;
  text?: string;
  text_height?: number;
  rect_width?: number;
  extents_width?: number;
  attachment?: number;
  x_axis_dir?: number[];

  block_header?: Handle;
  scale?: number[];
  num_cols?: number;
  num_rows?: number;
  col_spacing?: number;
  row_spacing?: number;
  attribs?: Handle[];
  first_attrib?: Handle;
  last_attrib?: Handle;

  anonymous?: number;
  blkisxref?: number;
  base_pt?: number[];
  entities?: Handle[];
  first_entity?: Handle;
  last_entity?: Handle;

  width?: number;
  view_target?: number[];
  VIEWDIR?: number[];
  VIEWTWIST?: number;
  VIEWSIZE?: number;
  VIEWCTR?: number[];
  status_flag?: number;
  frozen_layers?: Handle[];

  layout_name?: string;
  tab_order?: number;
  LIMMIN?: number[];
  LIMMAX?: number[];

  frozen?: number;
  off?: number;
  flag0?: number;
  plotflag?: number;
  description?: string;
  dashes?: (RawDash | number)[];
  strings_area?: string;
  font_file?: string;
  is_shape?: number;

  [field: string]: unknown;
}

export interface RawDrawing {
  FILEHEADER: { version?: string };
  HEADER: { INSUNITS?: number; LTSCALE?: number };
  OBJECTS: RawObject[];
}
