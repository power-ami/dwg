# JSON format, version 1.0

How to write a file that becomes a DWG, and how to read one that came from a DWG. Every PowerAMI app uses this
one format.

## Smallest valid file

A file needs four things: `format`, `version`, `units` and `entities`. This one draws a single line.

```json
{
  "format": "powerami-dwg",
  "version": "1.0",
  "units": "ft",
  "entities": [{ "type": "line", "layer": "C-FENC", "start": [0, 0, 0], "end": [100, 0, 0] }]
}
```

## Top-level fields

| Field | Needed | What it holds |
| --- | --- | --- |
| `format` | Yes | Always `"powerami-dwg"` |
| `version` | Yes | `"1.0"` |
| `units` | Yes | `in`, `ft`, `us-ft`, `mm`, `cm`, `m` or `unitless` |
| `entities` | Yes | The items in the drawing |
| `layers` | No | Name, color, line type, thickness, and whether each one is visible and prints |
| `lineTypes` | No | Dash patterns, with optional text in the gaps |
| `lineTypeScale` | No | One number that stretches every dash pattern. 1 when missing. Use 1 with sheets. Without sheets, use the scale of the drawing: in feet, the feet in one printed inch (100 for 1 in = 100 ft); in metres, the scale divided by 1000 (0.5 for 1:500) |
| `textStyles` | No | Font, width and slant |
| `blocks` | No | Block definitions |
| `layouts` | No | Sheets in paper space |

## Drawing items

Every item needs `type` and `layer`.

| Type | Needed | Optional |
| --- | --- | --- |
| `line` | `start`, `end` | |
| `polyline` | `points` | `closed`, `elevation`, `width` |
| `circle` | `center`, `radius` | |
| `arc` | `center`, `radius`, `startAngle`, `endAngle` | |
| `point` | `position` | |
| `text` | `position`, `height`, `text` | `rotation`, `style`, `widthFactor`, `oblique` |
| `mtext` | `position`, `height`, `width`, `text` | `rotation`, `style`, `attachment` |
| `insert` | `block`, `position` | `scale`, `rotation`, `attributes` |

- Any item can also have `color`, `lineType`, `lineWeight`, `lineTypeScale` and `visible`. Without them it
  follows its layer.
- Positions are `[x, y, z]`. A polyline's `points` are `[x, y]` or `[x, y, bulge]`, at least 2 of them. A
  bulge makes the next part an arc: it is the tangent of a quarter of the arc's angle, above 0 to the left.
- Arcs run counter-clockwise from `startAngle` to `endAngle`.
- The `position` of `text` is the left end of its baseline. `mtext` has an `attachment` that says which
  corner or edge its position refers to: `topLeft` (when missing), `topCenter`, `topRight`, `middleLeft`,
  `middleCenter`, `middleRight`, `bottomLeft`, `bottomCenter` or `bottomRight`. Its `width` is where lines
  wrap. A new line is `\n`. `text` and attribute values stay on one line.
- Text can hold AutoCAD's own codes, such as `%%d` or `\H1.5x;`. They are kept as they are.

## Blocks and attributes

A block is defined once in `blocks` and placed with `insert`. A block that is used but not defined is an
error.

```json
{
  "format": "powerami-dwg",
  "version": "1.0",
  "units": "ft",
  "layers": [{ "name": "S-PILE", "color": 161, "lineWeight": 0.25 }],
  "blocks": [
    {
      "name": "PILE-W6X9",
      "basePoint": [0, 0, 0],
      "attributes": [{ "tag": "ID", "position": [1, -1, 0], "height": 1 }],
      "entities": [{ "type": "circle", "layer": "0", "center": [0, 0, 0], "radius": 0.5 }]
    }
  ],
  "entities": [
    {
      "type": "insert",
      "layer": "S-PILE",
      "block": "PILE-W6X9",
      "position": [2345678.125, 6789012.875, 100],
      "attributes": [{ "tag": "ID", "value": "P-0001", "position": [2345679.125, 6789011.875, 100], "height": 1 }]
    }
  ]
}
```

- A block needs `name`, `basePoint` and `entities`. `attributes` lists the attributes it can have.
- `attributes` on an insert is a list, because a drawing may repeat a tag. Each one needs `tag`, `value`,
  `position` and `height`. Values are always text. Positions are in the drawing, not in the block.
- Attributes can also have `rotation`, `style`, `widthFactor`, `oblique` and `visible`. A tag has no spaces.
- `scale` is `[1, 1, 1]` and `rotation` is 0 when missing. A scale below 0 mirrors the block.
- A block may hold other blocks, but never itself.

## Layers, colors and lines

```json
{
  "format": "powerami-dwg",
  "version": "1.0",
  "units": "ft",
  "textStyles": [{ "name": "TXT-LTYPE", "font": "arial.ttf" }],
  "lineTypes": [
    { "name": "DASHED", "pattern": [0.25, -0.125] },
    {
      "name": "FENCE_X",
      "pattern": [0.5, -0.2],
      "texts": [{ "at": 1, "text": "X", "style": "TXT-LTYPE", "height": 0.08, "offset": [-0.13, -0.04] }]
    }
  ],
  "layers": [
    { "name": "C-FENC", "color": 52, "lineType": "FENCE_X", "lineWeight": 0.35 },
    { "name": "G-NPLT", "color": 253, "plot": false }
  ],
  "entities": [{ "type": "line", "layer": "C-FENC", "start": [0, 0, 0], "end": [100, 0, 0] }]
}
```

- A layer needs `name` and `color`. `lineType`, `lineWeight`, `visible` and `plot` are optional. A layer that is used
  but not listed is made with color 7. Names that
  differ only in capitals are the same name.
- **Color** is an AutoCAD color number from 1 to 255. An item's color can also be `"byLayer"` or `"byBlock"`.
- **Line type:** each needs `name` and `pattern`, and can have a `description`. A positive number in `pattern` is a
  dash, a negative number is a gap, and 0 is a dot, in
  drawing units. `Continuous` is always there and is not listed. An item can also use `"byBlock"`.
- **Text in a line type:** each entry of `texts` needs `at`, `text`, `style`, `height` and `offset`, and can
  have `rotation`. `at` says which entry of `pattern` is the gap that holds the text, counting from 0.
  A gap holds one text. `offset` is measured from the end of that gap.
- **Thickness** (`lineWeight`) is in millimetres on paper: 0, 0.05, 0.09, 0.13, 0.15, 0.18, 0.2, 0.25, 0.3,
  0.35, 0.4, 0.5, 0.53, 0.6, 0.7, 0.8, 0.9, 1, 1.06, 1.2, 1.4, 1.58, 2 or 2.11. It can also be `"default"`,
  `"byLayer"` or `"byBlock"`. A polyline's `width` is different: it is a real width in drawing units.
- **Hidden things** have `"visible": false`. **Layers that do not print** have `"plot": false`. They still
  show on screen.
- A text style needs `name` and `font`, a font file such as `arial.ttf` or `romans.shx`.
- A line type or text style that is used but not listed is an error.

## Sheets

```json
{
  "format": "powerami-dwg",
  "version": "1.0",
  "units": "ft",
  "entities": [{ "type": "circle", "layer": "S-PILE", "center": [100, 50, 0], "radius": 0.5 }],
  "layouts": [
    {
      "name": "S-101 Pile plan",
      "paper": { "size": [420, 297], "unit": "mm" },
      "entities": [
        {
          "type": "viewport",
          "layer": "G-NPLT",
          "center": [210, 170, 0],
          "width": 390,
          "height": 220,
          "viewCenter": [100, 50],
          "viewHeight": 180.4
        }
      ]
    }
  ]
}
```

- A sheet needs `name`, `paper` with `size` and `unit` (`mm` or `in`), and `entities`. `margins` are left,
  bottom, right and top, and 0 when missing. Tabs follow the order of the list. Two sheets cannot share a
  name, and none can be called Model.
- A sheet holds the same items as the drawing, plus `viewport`. Positions are in paper units from the
  lower left corner of the paper, not of the part inside the margins.
- A viewport is a window that shows part of the drawing. `center`, `width` and `height` place it on the
  sheet. `viewCenter` is the point in the drawing at its middle, and `viewHeight` is how much of the drawing
  it shows, so the two heights give the scale. `twist`, `hiddenLayers` (hidden in this window only) and
  `locked` are optional.

## Units and coordinates

- Coordinates are X, then Y, then Z, in the drawing's own units and position. Nothing is scaled, moved or
  rounded.
- US survey feet (`us-ft`) are labelled as feet in the DWG, because R2000 has no code for them. The numbers
  stay the same, so the program that receives the DWG must keep the label.
- Angles are in degrees, counter-clockwise from the X axis.

## What a file read from a DWG adds

These are ignored when writing.

| Field | What it holds |
| --- | --- |
| `id` | On each item: its handle in the DWG |
| `source` | `dwgVersion`, and `unitsFrom`: `"drawing"`, or `"user"` when they were chosen on the page |
| `skipped` | What was left out, by type: `type`, `count`, `reason` and the `positions` that are known |
| `warnings` | Notes about what was changed |

- A block has its own `skipped`, counted once however often the block is used.
- Mirrored items are changed to ordinary coordinates. Items on any other tilted plane are left out.
- A block array becomes one insert for each copy.
- A dynamic block keeps an unnamed copy in the DWG for each of its shapes. Each is given the name of the
  block it came from and a number, such as `PILE (variant 1)`. Other unnamed blocks become
  `Unnamed block (1)`, and so on.
- A true color becomes the nearest AutoCAD color number.

## What changes when writing

- Names cannot hold ``< > / \ " : ; ? * , = ` ``. Each of these becomes `-`. A `|`, which marks a name from an
  external reference, becomes `$0$`, as AutoCAD's own Bind command does. The page lists every changed name.
- A block's base point is written at height 0, and the block's contents are lowered to match. The block looks
  the same.
- The DWG is read back and compared with the file, to within 0.000001 drawing units. If anything differs, only
  the DXF is offered.

## What the format does not hold

Hatches, dimensions, leaders, tables, splines, ellipses, 3D solids, images and Civil 3D objects are listed
in `skipped`. External references are not followed. Plot styles, printer names and the coordinate system,
such as a state plane zone, are not kept.

## Limits and versions

- A file can have up to 60 MB and 200,000 items. Each attribute counts as an item. A block's contents count
  once.
- The page accepts any 1.x file and ignores fields it does not know. A change that breaks old files becomes
  version 2.0.
- Ask for a new field in this repo rather than adding your own, because unknown fields are lost.

## Using the format

- [powerami-dwg-1.0.schema.json](powerami-dwg-1.0.schema.json) describes the format as a JSON Schema, and
  [example-drainage-plan.json](example-drainage-plan.json) is a complete made-up example.
- PowerAMI apps name their layers by the [PowerAMI CAD standard](cad-standard.md). Any layer name is accepted.
- Any program may read or write this format. JSON files you make with the page are yours. The page's own code is
  under the GNU GPL, version 3.
