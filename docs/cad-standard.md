# PowerAMI CAD standard, version 1.2

Approved January 1, 2027. Replaces version 1.1.

This is PowerAMI's own standard for how drawings are drawn, named and plotted, so that any engineer can open one, read it and merge it into their own set without rework. Layer names borrow the shape of the US National CAD Standard (NCS), but this is not an NCS-compliant standard: it uses A for array and adds its own groups for solar.

## Scope and principles

- **Covers:** drawings made by PowerAMI apps, and full drawing sets made by hand in AutoCAD or Civil 3D, for US and international projects. Apps follow the shorter list in the next section. Everything else is for full sets.
- **Does not cover:** which sheets a package contains or what each must show. That belongs in a separate deliverables specification, which can change by project and client while this standard stays fixed.
- **Plots the same two ways.** Every layer carries a lineweight that matches its colour, so a drawing plots identically with object lineweights or with our colour plot table (CTB).
- **Native objects only.** Linetypes, text styles, hatches and blocks are real AutoCAD definitions, never imitated with separate dashes, exploded text or loose geometry. What an app cannot draw natively yet, it leaves out.
- **Product-neutral.** No layer, style, block or file name carries a product name. The only branded content is the generator slot in the title block, which each application fills at export (section on sheets and title block).
- **Built to be checked.** Rules are written so that software can test them.

## What a drawing made by an app must follow

An app writes one JSON file, and the DWG page turns it into one R2000 DWG. That file type and the page's first version cannot hold everything in this standard. This table says what an app does in the meantime.

| Subject | Full drawing set | Drawing made by an app |
| --- | --- | --- |
| Files | Base files and sheet files linked by external references | One file with the model and, if wanted, its sheets |
| Layers, colours, weights, block names, units | As in this standard | The same, with no exceptions |
| Coordinate system | Stored in the drawing, and printed on each sheet | A text note in the drawing with the system's name, EPSG code, units and foot definition. R2000 cannot store it |
| Text | Annotative | Fixed height: the printed height times the scale of the main sheet |
| Small equipment symbols | Annotative, so they print at one size | Sized for the main sheet's scale |
| Linetypes with text | FENCE\_X and the UTIL set | The plain stand-ins DASHDOT and DOT, until the DWG page can write text in a line |
| Linetype scale (LTSCALE) | 1 | 1 with sheets. Without sheets, the drawing's scale, so dashes show in the model view (section on linetypes) |
| Hatches | As in this standard | Left out. The outline and a label carry the meaning |
| Dimensions | As in this standard | Left out, never drawn as loose lines |
| Non-plot layers | Set not to plot | The same, once the JSON format has a setting for it. Until then, leave G-NPLT off |
| Images and logos | Allowed | Left out. Title block logos may be drawn as lines |
| Block attributes | The full list | ID and the type or model. Add others only if the file stays under the DWG page's item limit, because every attribute counts as an item |
| File name and plot date | Live fields | Plain text |

- **A project with no known location** may use local coordinates, with the note "Local coordinates, not georeferenced". The same goes for a detail or typical elevation with no place on the ground.
- **An app converts to the project's units before it exports.** A US project leaves the app in feet even if the app works in metres.
- **An app's own screen may look different.** This standard covers the exported drawing, not the on-screen view.
- **Calculated lines say so.** A flow path or flood outline that comes from a calculation, not a survey, is named as calculated in its label or the legend.

## Units and coordinates

Drawing units always match the project’s coordinate system: US feet on State Plane in the United States, metres on UTM elsewhere. Model space is in true grid coordinates wherever the project has a known location.

| Item | United States | Elsewhere |
| --- | --- | --- |
| Coordinate system | State Plane, the zone the project uses | UTM, the zone the project uses |
| Drawing and insert units | Feet | Metres |
| Foot definition | As the coordinate system defines it: US survey foot or international foot | Not applicable |
| Sheet size | Arch D, 36 × 24 in; the 4-pack is 11 × 17 in | A1, 841 × 594 mm; the 4-pack is A3, 420 × 297 mm |
| Paper space units | Inches | Millimetres |

- **True grid coordinates.** No shifted or scaled models, and no inches in model space. Local coordinates are allowed only as described for app drawings above.
- **Georeference set.** Every base file in a full set carries its coordinate system in the drawing’s geographic data.
- **North up.** Model space is never rotated. A sheet view may be rotated with a twisted viewport, and its north arrow follows the view.
- **Stated on every sheet.** The title block prints the coordinate system name, its EPSG code, the units and the foot definition.
- **The foot matters.** The US survey foot was retired at the end of 2022, but much existing State Plane data still uses it. The two differ by about 2 ppm, which reaches roughly 2 ft at State Plane distances of a million feet.

## Layer names

A layer name is a discipline, a major group and up to two minor groups, separated by hyphens. Major and minor groups are four characters, as in `C-PROP-SITE` or `C-ROAD-CNTR`.

| Field | Length | Required | Example |
| --- | --- | --- | --- |
| Discipline | 1 letter | Yes | C |
| Major group | 4 characters | Yes | ROAD |
| Minor group, up to two | 4 characters each | No | CNTR |

**Disciplines used**

| Letter | Discipline | Covers |
| --- | --- | --- |
| G | General | Annotation, title block, viewports, images, external references, details and diagrams |
| V | Survey and mapping | Existing conditions, survey control, existing topography, drainage, flooding and utilities |
| C | Civil | Property and site boundaries, roads, grading, drainage, fence, laydown, environmental areas |
| A | Array | Trackers and fixed-tilt racks. A is also the sheet section for the master plan and the solar sheets |
| S | Structural | Piles |
| E | Electrical | Modules, array blocks, DC cable, trenches, combiners, power conversion stations, string inverters, AC combiners, battery storage, grounding, low-voltage AC cable, MV collection, communications, the project substation, HV equipment, gen-tie line and interconnection |

The array splits three ways. Trackers and racks sit under A, for array: A is architectural in the NCS, but solar sets rarely need architectural layers. Piles sit under S, where a structural engineer expects them, and the electrical work, from modules and array blocks to the substation, under E. Sheets use a slightly different set of letters (section on sheet numbers). Solar subjects the NCS does not list get their own major groups, such as TRKR for trackers, PILE for piles, DCEQ for combiners and PCSE for power conversion stations. The core layer list gives the full set.

**No status field.** Existing features go on the survey (V) layers, which plot grey, so proposed layers have no separate existing versions. Demolition and future work is shown by a note or label, not a layer, and temporary areas go on `C-LIMT`.

**Rules**

- Capital letters, digits and hyphens only. No spaces, and no product, app, client or project names in a layer name.
- Objects take their colour, linetype and lineweight from their layer (ByLayer). There are two exceptions, both for linetype only: lines on the cable, pipe, utility and existing site layers (section on linetypes), and linework inside a block on a patterned layer, which may be CONTINUOUS (section on blocks). Block contents sit on layer 0 so they take the layer they are inserted on.
- **Drainage and flooding.** What is there today goes on `V-STRM` and `V-FLHA`, and what the project builds or causes goes on `C-STRM` and `C-FLHA`. Flood layers end in the storm, as three digits and Y: `V-FLHA-100Y` is the 100-year flood today, and `C-FLHA-100Y` the same flood after building.
- Layer 0 holds nothing but block contents. DEFPOINTS holds nothing a person draws.
- A file carries only the layers it uses. Empty layers are purged at export.
- **PowerAMI apps write only layers from the core list.** An app that needs something new asks for it to be added here. Engineering teams that take the drawings on may add layers of their own, and the DWG page keeps any layer name it is given.

## Colours and lineweights

A colour number tells you both what an object is and how heavy it plots. The last digit sets the lineweight, and the tens digit sets the hue, which stands for a family of elements. Colour 155 is a tracker (the 150s are trackers) at 0.25 mm (a last digit of 5).

**Last digit sets the lineweight**

Four ISO pen weights are used, each one clearly heavier than the last.

| Last digit | Lineweight (mm) | How it shows on screen | Typical use |
| --- | --- | --- | --- |
| 3 | 0.18 | Pale tint | Minor linework: text, dimensions, hatches, minor contours, road centrelines, modules |
| 5 | 0.25 | Soft tint | Standard linework: trackers, road edges, major contours, drainage, DC cable, light detail lines |
| 2 | 0.35 | Strong colour | Major linework: equipment, array block boundaries, fence, exclusion areas, pile type symbols, title block |
| 0 | 0.50 | Full-strength colour | Heavy lines: project boundary, property lines, MV cable, gen-tie, matchlines, heavy detail lines |

Digits 4, 6, 7, 8 and 9 are not used, because they are too dark to see on a dark background. Digit 0 is not used in the yellow and green hues, where it is too bright on white.

**Six bright colours have a fixed weight of their own.** In some reds, blues and purples, the 5 and 2 shades are also too dark for a dark background. Those layers take the pale shade ending in 1 instead. A last digit of 1 has no weight by itself, and only these six are used, 11 by two layers:

| Colour | Lineweight (mm) | Layer |
| --- | --- | --- |
| 161 | 0.25 | S-PILE |
| 181 | 0.25 | E-COMM |
| 201 | 0.25 | C-SETB |
| 11 | 0.35 | E-PCSE and E-LVCB |
| 231 | 0.35 | S-PILE-TY06 |
| 241 | 0.35 | E-SUBS |

The project boundary, property lines and matchlines print at the same weight. Their colours and linetypes tell them apart.

**Tens digit sets the family**

| Colours | Hue | Family |
| --- | --- | --- |
| 10–19 | Red | AC collection: MV cable, low-voltage AC cable, power conversion stations, string inverters, AC combiners, auxiliary power, equipment pad fill |
| 240–249 | Red-rose | HV: substation, gen-tie, interconnection |
| 20–29 | Red-orange | DC equipment: combiners, recombiners, DC disconnects and battery storage |
| 30–39 | Orange | DC cable: harnesses, home runs, feeders, and cable trenches |
| 50–59 | Yellow | Fence, gates and security devices |
| 70–79 | Yellow-green | Laydown, temporary areas and grading limits |
| 80–89 | Green | Roads, centrelines and surfacing |
| 90–99 | Green | Grading and proposed topography |
| 100–109 | Sea green | Drainage: areas, basins, swales and structures |
| 110–119 | Green-cyan | Grounding, and pile type 4 |
| 130–139 | Cyan | Annotation and title block |
| 140–149 | Sky blue | Details and single-line diagrams, array block boundaries, and pile type 1 |
| 150–159 | Azure | Trackers and fixed-tilt racks, and heavy lines in details |
| 160–169 | Blue | Piles |
| 170–179 | Blue-violet | Modules |
| 180–189 | Indigo | Communications, SCADA and monitoring |
| 190–199 | Violet | Property lines and buildable area |
| 200–209 | Purple | Project boundary, and setbacks, buffers, easements, corridors and clearances |
| 210–219 | Magenta | Exclusion areas: wetlands, flood zones, steep slopes. Calculated flood outlines, and matchlines |
| 250–254 | Grey | Existing features, survey, reference and non-plot layers |

The warm hues go to the electrical work people check most, and the calmer hues to civil and reference, so those sit in the background. The 40s, 60s, 120s, 220s and 230s are used only for pile type symbols, one hue per type. Pile type 1 shares the 140s, and pile type 4 shares the 110s with grounding.

**Greys have their own weights.** Colours 250 to 254 have no tens digit to spare, so they keep the last-digit rule only where it fits: 253 is 0.18 mm, 251 is 0.25 mm, 252 is 0.35 mm and 254 is 0.50 mm. Existing work rarely needs more. Colour 250 is not used.

**Not used at all:** colours 0 to 9 (ByBlock and the nine standard colours), 255, and true colour or colour books. Every layer’s lineweight is set to the weight its colour gives, never Default.

## Plotting

A drawing plots with the same line weights whichever way it is plotted, because the layer lineweights and the plot tables give each colour the same pen.

| Plot method | Weights come from | Colour on paper |
| --- | --- | --- |
| Monochrome CTB (the default for issued sets) | The CTB, by colour | Black, with greys printed as grey |
| Colour CTB | The CTB, by colour | As on screen |
| No CTB, plot object lineweights | The layer lineweights | As on screen |

- **Two CTB files ship with the standard**, a monochrome one and a colour one. Both map every pen the same way: last digit 3, 5, 2 and 0 to 0.18, 0.25, 0.35 and 0.50 mm, and the greys and the six bright colours as listed in the colour section.
- **Unused colours plot at 0.25 mm** in both CTB files, and the export check flags them, so a stray colour never plots invisibly thin or heavy.
- **Plot scale 1:1 from paper space.** Sheets are plotted from layouts at full size, Arch D, A1, 11 × 17 or A3, and PDFs are the issued format.
- **PDFs embed fonts**, so a PDF always shows the standard font even where the reader does not have it installed.

## Linetypes

Most objects are continuous. Dashed patterns mark what is not physical, lies underground, or is existing ground, and a short set of complex linetypes with text in the line marks fences and utilities. Linetypes are set by layer, with one exception: on the cable, pipe and utility layers and the existing site layer (`V-STRM`, `V-SITE`, `V-UTIL`, `C-STRM-STRC`, `E-DCCB`, `E-GRND`, `E-LVCB`, `E-MVCB`, `E-COMM` and `E-GENT`) each line takes the linetype of what it is, such as HIDDEN for a buried feeder, FENCE\_X for an existing fence or UTIL\_GAS for a gas line. Colour and lineweight still come from the layer, so the plotted weights do not change.

| Linetype | Pattern, imperial (in) | Pattern, metric (mm) | Text in the line | Used for |
| --- | --- | --- | --- | --- |
| CONTINUOUS | Solid | Solid | None | Most objects |
| DASHED | 0.25 dash, 0.125 gap | 6 dash, 3 gap | None | Setbacks, buffers, easements, corridors, clearances, temporary areas, grading limits, and existing contours |
| HIDDEN | 0.125 dash, 0.0625 gap | 3 dash, 1.5 gap | None | Anything buried: DC feeders, MV cable, gen-tie, ground conductors, culverts and drain pipes |
| CENTER | 1.25, 0.25, 0.25, 0.25 | 32, 6, 6, 6 | None | Road centrelines, matchlines |
| PHANTOM | 1.25, 0.25, 0.25, 0.25, 0.25, 0.25 | 32, 6, 6, 6, 6, 6 | None | Property and lot lines, and drainage area outlines |
| BORDER | 0.50, 0.125, 0.50, 0.125, dot, 0.125 | 12, 3, 12, 3, dot, 3 | None | Array block boundaries, and today’s flood outlines |
| DIVIDE | 0.50, 0.125, dot, 0.125, dot, 0.125 | 12, 3, dot, 3, dot, 3 | None | Buildable area, and streams and flow paths that are not surveyed |
| DASHDOT | 0.50, 0.125, dot, 0.125 | 12, 3, dot, 3 | None | App drawings only: stand-in for FENCE\_X, and for the underground UTIL types, each labelled with what it is |
| DOT | Dot, 0.0625 gap | Dot, 1.5 gap | None | App drawings only: stand-in for UTIL\_OHE |
| FENCE\_X | 0.50 dash, 0.20 gap | 12 dash, 5 gap | X in each gap | Fence, proposed or existing |
| UTIL\_OHE | 0.50 dash, 0.30 gap | 12 dash, 8 gap | OHE | Overhead electric, proposed or existing |
| UTIL\_UGE | 0.50 dash, 0.30 gap | 12 dash, 8 gap | UGE | Existing underground electric |
| UTIL\_GAS | 0.50 dash, 0.20 gap | 12 dash, 5 gap | G | Gas |
| UTIL\_WTR | 0.50 dash, 0.20 gap | 12 dash, 5 gap | W | Water |
| UTIL\_FO | 0.50 dash, 0.30 gap | 12 dash, 8 gap | FO | Fibre and communications |

Patterns list dash, gap, dash, gap in turn. Text in a line is 0.08 in or 2 mm high, upright, in the line text style.

**Rules**

- **Our own linetype files.** The standard ships one imperial and one metric file with the same names, and every drawing carries the definitions it uses. Nothing depends on a linetype someone else has loaded.
- **Patterns are in paper units**, inches or millimetres, so dashes print the same size at every scale. Set LTSCALE 1, PSLTSCALE 1, MSLTSCALE 1 and CELTSCALE 1, and leave every object’s linetype scale at 1. App drawings without sheets differ in LTSCALE only, as the next rule says.
- **App drawings without sheets set LTSCALE to the drawing's scale.** In feet, that is the feet in one printed inch: 100 for 1 in = 100 ft. In metres, it is the scale divided by 1000: 0.5 for 1:500. AutoCAD turns MSLTSCALE off when it opens a file as old as R2000, so with LTSCALE 1 the dashes would be too short to see and lines would look solid. If sheets are added later, set LTSCALE back to 1.
- **Property lines** use PHANTOM, the surveyor’s long dash and two short dashes, at 0.50 mm in violet. Setbacks use DASHED so they never read as a boundary. Drainage areas also use PHANTOM, at 0.18 mm in green, so weight and colour keep them apart from property lines.
- **Contours:** existing contours are DASHED and proposed contours are CONTINUOUS, so they can be told apart in a black and white print.
- **Complex linetypes are native**, with their text inside the definition. Never imitate one with separate dashes or text objects, and never give a plain pattern the name of a complex one: two drawings that use one name for two patterns clash when they are merged.

## Text

Text uses Inter in PDFs and full drawing sets, where the font travels with the drawing, and Arial in DWG files made by an app. Heights are set by printed size. In a full set every style is annotative, so text prints the same size in any viewport.

| Style | Weight | Printed height, imperial | Printed height, metric | Used for |
| --- | --- | --- | --- | --- |
| TXT-NOTE | Regular | 3/32 in | 2.5 mm | Notes, dimensions, table text |
| TXT-LABEL | Regular | 1/8 in | 3.5 mm | Labels and equipment identifiers |
| TXT-TITLE | Bold | 3/16 in | 5 mm | View titles, and the sheet title on 11 × 17 and A3 sheets |
| TXT-SHEET | Bold | 1/4 in | 7 mm | Sheet number on every sheet, and the sheet title on Arch D and A1 |
| TXT-LTYPE | Regular | Set by the linetype | Set by the linetype | Text inside complex linetypes |

- **Width factor 1, no oblique angle**, and no other fonts, including SHX fonts.
- **Only Regular and Bold.** AutoCAD handles those two reliably for a TrueType family.
- **Text weight comes from the font, not the lineweight.** TrueType text ignores lineweight, so a text layer’s colour sets only its hue. Notes and general labels go on `G-ANNO`, and equipment identifiers on `G-ANNO-IDEN`, so thousands of IDs can be turned off without losing the notes.

**Getting the font to everyone**

A DWG cannot carry a font inside it, so the standard handles it four ways:

1. **PDF.** Issued sheets are PDFs, which embed the font, so every reader sees Inter.
2. **Bundle it with DWGs.** Inter is free under the SIL Open Font License, so its font files go out with every DWG package, for example through eTransmit.
3. **Use Arial in app files.** An app hands over a single DWG with no fonts beside it, and we cannot change settings on the computer that opens it. Arial comes with Windows and macOS.
4. **Fall back to Arial.** Our own workstations set FONTALT to Arial and map Inter to Arial in the font map, so a missing font swaps to a close match instead of a stick font. Inter’s metrics differ slightly from Arial’s, so long text may run a little shorter or longer.

## Dimensions

One annotative dimension style, DIM-STD, covers every sheet.

| Setting | Value |
| --- | --- |
| Text style | TXT-NOTE (3/32 in or 2.5 mm printed) |
| Terminators | Architectural ticks on plans; closed filled arrows on details only |
| Precision | 0.00 in feet; 0.000 in metres |
| Angles | Decimal degrees to 0.0°; bearings as N 00°00'00" E where survey data is shown |
| Layer | G-ANNO, colour 133 (0.18 mm) |
| Annotative | Yes, so dimensions scale with the viewport like text |

Dimensions stay associative to the geometry they measure. A dimension’s text is never typed over with a different value.

## Hatches

A small set of hatches, each with one meaning, all plotted at the finest weight (a last digit of 3, 0.18 mm) so they never overpower the linework.

| Meaning | Pattern | Colour |
| --- | --- | --- |
| Gravel roads and surfacing | Light dot pattern (AutoCAD AR-SAND) | 83 |
| Exclusion zones | Diagonal lines at 45° (ANSI31) | 213 |
| Wetlands and protected areas | Cross-hatch (ANSI37) | 213 |
| Equipment pads | Solid fill | 13, one colour for every pad |
| Details: concrete, earth and soil layers | The usual material pattern, named in the legend | 143 |

- Hatches go on one of four fill layers, `C-ROAD-PATT`, `C-ENVR-PATT`, `E-PATT` and, in details, `G-DETL-PATT`, so they can be turned off without losing the outline.
- Hatches are associative to a closed boundary on the outline layer.
- Pattern scales are set so the pattern prints the same at every scale: hatches are annotative.

## Blocks and attributes

Equipment is drawn as named blocks carrying attributes, so a drawing can be counted and scheduled straight from its blocks. A block name says what the object is and its key variant, such as `TRK-2P-60` for a two-in-portrait tracker with 60 modules.

| Object | Name pattern | Example | Attributes |
| --- | --- | --- | --- |
| Tracker | TRK-*configuration*-*modules* | TRK-1P-90 | ID, MODEL, CONFIG, MODULES, STRINGS, MODULE\_MODEL, BLOCK, INVERTER, COMBINER |
| Fixed-tilt rack | RACK-*configuration*-*modules* | RACK-2P-26 | ID, CONFIG, MODULES, STRINGS, MODULE\_MODEL, TILT, BLOCK, INVERTER, COMBINER |
| Pile | PILE-*type* | PILE-W6X9 | ID, TYPE, TOP\_EL, REVEAL, EMBED, TRACKER |
| Combiner | CMB-*inputs* | CMB-24 | ID, MODEL, INPUTS, BLOCK, INVERTER |
| AC combiner | CMB-AC-*inputs* | CMB-AC-12 | ID, MODEL, INPUTS, BLOCK |
| Power conversion station | INV-PCS-*kVA* | INV-PCS-4600 | ID, MODEL, KVA, BLOCK, MV\_CIRCUIT |
| String inverter | INV-STR-*kVA* | INV-STR-350 | ID, MODEL, KVA, BLOCK, MV\_CIRCUIT |
| Battery unit | BESS-*kWh* | BESS-5000 | ID, MODEL, KWH, BLOCK |
| Culvert | CULV-*type* | CULV-RCP-24 | ID, TYPE, SIZE |
| Pole | POLE-*type* | POLE-WOOD-45 | ID, TYPE, HEIGHT |
| Gate | GATE-*width* | GATE-24 | ID, WIDTH |
| Weather station | MET-*type* | MET-STD | ID, MODEL |
| Annotation | ANNO-*name* | ANNO-NORTH | As the symbol needs |

**Rules**

- **Names** use capitals, digits and hyphens, and never a product, client or project name.
- **One named block per variant.** No dynamic blocks in issued drawings: a stretched dynamic block becomes an anonymous block that cannot be counted by name.
- **Contents on layer 0, ByLayer**, inserted on the family’s layer, such as `E-DCEQ` for combiners.
- **Tracker and rack blocks are one exception.** Inside the block, the frame is drawn on `A-TRKR` and the modules on `E-MODL`, so the modules can be turned off on their own. The block is inserted on `A-TRKR`, so freezing that layer hides every tracker at once.
- **Piles are blocks of their own**, inserted on `S-PILE`, because each pile carries its own elevations and reveal. They are the other exception. Inside the block, the outline and a small dot are on layer 0, and the type symbol is drawn around the dot on that type’s layer, S-PILE-TY01 onward, which sets its colour. With the type layers frozen, as on the 30% typical block sheets, only the dots show. Each project assigns its pile types to the layers in the order of the pile schedule, and a legend on the sheet gives each symbol’s type. An eighth type takes S-PILE-TY08, and the colours and symbols repeat in the same order with the symbols filled. Past 14 types they repeat again, and the type designation beside each pile tells them apart.
- **Blocks carry the detail.** IDs, types and ratings are attributes, so none of them needs a layer of its own, except pile types, whose symbols are coloured by layer.
- **True size in drawing units**, inserted at scale 1, with insert units matching the drawing. The insertion point is the object’s centre; for a tracker, the centre of its row.
- **Small equipment also gets a fixed-size symbol.** At plan scales a true-size pile prints about 0.1 mm wide and a combiner under 1 mm, so the block keeps its true-size outline and adds a small symbol sized to read at the sheet’s scale.
- **ID is always the first attribute, and it is hidden.** Text inside a true-size block grows and shrinks with the view, so the sheet labels each ID with separate text in TXT-LABEL on `G-ANNO-IDEN`, which prints at a fixed height. Other attributes are hidden too unless a sheet needs them shown. Lengths and elevations are in drawing units.
- **Linework inside a block on a patterned layer may be CONTINUOUS.** A gate on `C-FENC` would otherwise draw with the fence’s X marks, and a pole on `E-GENT` with the gen-tie’s text. Colour and lineweight stay ByLayer, so the block still turns off with its layer and plots at its weight.
- **Nesting stops at two levels**, and blocks never contain external references.

## Core layer list

These 58 layers cover a utility-scale PV project from survey to interconnection, with its details and single-line diagrams. Three rules keep the list short:

- **A file carries only the layers it uses.** Empty layers are purged at export, so a typical base file shows 10 to 15 layers. `nnnY` stands for a storm, and counts as one layer here.
- **Blocks carry the detail.** Modules sit inside the tracker or rack block, and IDs and types are attributes. Only pile type symbols have layers of their own.
- **Existing features go on the survey (V) layers** and plot grey, so proposed layers have no separate existing versions.

Each layer’s lineweight is the weight its colour gives, so the weight column follows from the colour. On the cable, pipe, utility and existing site layers, the linetype column gives the layer’s own linetype and then the linetypes single lines take.

| Layer | Contents | Colour | Weight (mm) | Linetype |
| --- | --- | --- | --- | --- |
| G-ANNO | Notes, labels, dimensions, symbols, tables and legends, except identifiers | 133 | 0.18 | CONTINUOUS |
| G-ANNO-IDEN | Equipment and pile identifiers | 133 | 0.18 | CONTINUOUS |
| G-ANNO-MATC | Matchlines | 210 | 0.50 | CENTER |
| G-TTLB | Title block, sheet border and generator slot | 132 | 0.35 | CONTINUOUS |
| G-NPLT | Viewports and working notes, non-plot | 253 | 0.18 | CONTINUOUS |
| G-IMAG | Aerial and vicinity images | 253 | 0.18 | CONTINUOUS |
| G-XREF | External reference inserts | 253 | 0.18 | CONTINUOUS |
| G-DETL-HEVY | Details and diagrams, heavy lines: cut outlines, buses | 150 | 0.50 | CONTINUOUS |
| G-DETL-MEDM | Details and diagrams, main objects and equipment | 142 | 0.35 | CONTINUOUS |
| G-DETL-LITE | Details and diagrams, light lines: secondary objects, wiring, ground lines | 145 | 0.25 | CONTINUOUS |
| G-DETL-HIDN | Details and diagrams, hidden lines | 145 | 0.25 | HIDDEN |
| G-DETL-PATT | Details and diagrams, hatches such as concrete and earth | 143 | 0.18 | CONTINUOUS |
| V-TOPO-MAJR | Existing major contours | 251 | 0.25 | DASHED |
| V-TOPO-MINR | Existing minor contours | 253 | 0.18 | DASHED |
| V-STRM | Existing drainage: streams, ponds, culverts, and flow paths worked out from the ground | 253 | 0.18 | CONTINUOUS; streams and flow paths that are not surveyed take DIVIDE, buried pipes HIDDEN |
| V-FLHA-nnnY | Calculated flood outline today, one layer per storm, such as V-FLHA-100Y | 251 | 0.25 | BORDER |
| V-SITE | Existing site: survey control, buildings, structures, roads, fences and vegetation | 253 | 0.18 | CONTINUOUS; existing fences take FENCE\_X |
| V-UTIL | Existing utilities and poles | 252 | 0.35 | CONTINUOUS; lines take UTIL\_OHE, UTIL\_UGE, UTIL\_GAS, UTIL\_WTR or UTIL\_FO |
| C-PROP | Property and lot lines | 190 | 0.50 | PHANTOM |
| C-PROP-SITE | Project boundary | 200 | 0.50 | CONTINUOUS |
| C-PROP-BLDA | Buildable area: what is left after setbacks and exclusions | 193 | 0.18 | DIVIDE |
| C-SETB | Setbacks, buffers, easements, corridors, fire lanes and clearances | 201 | 0.25 | DASHED |
| C-ENVR | Exclusion areas: wetlands, mapped flood zones, steep slopes, cultural and protected areas | 212 | 0.35 | CONTINUOUS |
| C-ENVR-PATT | Exclusion area hatches | 213 | 0.18 | CONTINUOUS |
| C-FLHA-nnnY | Calculated flood outline after building, one layer per storm, such as C-FLHA-100Y | 213 | 0.18 | CONTINUOUS |
| C-ROAD | Road edges | 85 | 0.25 | CONTINUOUS |
| C-ROAD-CNTR | Road centrelines | 83 | 0.18 | CENTER |
| C-ROAD-PATT | Road surfacing hatch | 83 | 0.18 | CONTINUOUS |
| C-TOPO-MAJR | Proposed major contours | 95 | 0.25 | CONTINUOUS |
| C-TOPO-MINR | Proposed minor contours | 93 | 0.18 | CONTINUOUS |
| C-STRM | Proposed drainage: swales, channels, ponds and basins | 105 | 0.25 | CONTINUOUS |
| C-STRM-AREA | Drainage area outlines | 103 | 0.18 | PHANTOM |
| C-STRM-STRC | Drainage structures: outlets, spillways, culverts and drain pipes | 102 | 0.35 | CONTINUOUS; buried pipes take HIDDEN |
| C-FENC | Fence, gates and security devices | 52 | 0.35 | FENCE\_X |
| C-LIMT | Laydown, temporary areas and grading limits | 72 | 0.35 | DASHED |
| A-TRKR | Tracker and fixed-tilt rack inserts, and the frame inside each block | 155 | 0.25 | CONTINUOUS |
| S-PILE | Piles | 161 | 0.25 | CONTINUOUS |
| S-PILE-TY01 | Pile type 1 symbol, circle, inside the pile blocks | 142 | 0.35 | CONTINUOUS |
| S-PILE-TY02 | Pile type 2 symbol, square, inside the pile blocks | 42 | 0.35 | CONTINUOUS |
| S-PILE-TY03 | Pile type 3 symbol, triangle, inside the pile blocks | 222 | 0.35 | CONTINUOUS |
| S-PILE-TY04 | Pile type 4 symbol, diamond, inside the pile blocks | 112 | 0.35 | CONTINUOUS |
| S-PILE-TY05 | Pile type 5 symbol, hexagon, inside the pile blocks | 62 | 0.35 | CONTINUOUS |
| S-PILE-TY06 | Pile type 6 symbol, inverted triangle, inside the pile blocks | 231 | 0.35 | CONTINUOUS |
| S-PILE-TY07 | Pile type 7 symbol, five-pointed star, inside the pile blocks | 122 | 0.35 | CONTINUOUS |
| E-MODL | Modules, drawn inside the tracker and rack blocks | 173 | 0.18 | CONTINUOUS |
| E-BLCK | Array block boundaries | 142 | 0.35 | BORDER |
| E-DCCB | DC cable: harnesses, home runs, feeders and battery DC cable | 35 | 0.25 | CONTINUOUS; buried lines take HIDDEN |
| E-TRCH | Cable trench edges | 33 | 0.18 | CONTINUOUS |
| E-DCEQ | Combiners, recombiners and DC disconnects | 22 | 0.35 | CONTINUOUS |
| E-BESS | Battery storage units, their enclosures and the storage area outline | 22 | 0.35 | CONTINUOUS |
| E-PCSE | Power conversion stations, their transformers, string inverters, AC combiners and auxiliary power | 11 | 0.35 | CONTINUOUS |
| E-PATT | Equipment pad fill | 13 | 0.18 | CONTINUOUS |
| E-GRND | Ground conductors, grid and rods | 113 | 0.18 | CONTINUOUS; buried conductors take HIDDEN |
| E-LVCB | Low-voltage AC cable, from string inverters to AC combiners and transformers, and battery AC cable | 11 | 0.35 | CONTINUOUS; buried lines take HIDDEN |
| E-MVCB | MV cable | 10 | 0.50 | HIDDEN; overhead lines take UTIL\_OHE |
| E-COMM | Fibre and SCADA cable, weather stations and monitoring equipment | 181 | 0.25 | CONTINUOUS; cable takes UTIL\_FO |
| E-SUBS | Substation equipment, boundary and point of interconnection | 241 | 0.35 | CONTINUOUS |
| E-GENT | Gen-tie line and poles | 240 | 0.50 | UTIL\_OHE; buried lines take HIDDEN |
| 0 | Block contents only | 253 | 0.18 | CONTINUOUS |
| DEFPOINTS | AutoCAD’s own, non-plot | 253 | 0.18 | CONTINUOUS |

Layers 0 and DEFPOINTS are AutoCAD’s own and are not counted in the 58. S-PILE-TY08 onward, used only when a project has more than seven pile types, count as core layers.

**Details and single-line diagrams** are not real-world plan content, so they are drawn on the five G-DETL layers, sorted by weight rather than by subject. The same five serve electrical, civil and structural details and single-line diagrams. Text and dimensions go on G-ANNO, and detail linework never goes on layer 0.

## Sheets, title block and sheet numbers

Four sheet sizes are used. Full sets use Arch D (36 × 24 in) for US projects and A1 (841 × 594 mm) elsewhere. The 4-pack, a short early set of four sheets (array layout, single-line diagram, bill of quantities and energy summary), uses 11 × 17 in (ANSI B) for US projects and A3 (420 × 297 mm) elsewhere. Each has one title block, set along the right edge, which suits wide site plans.

**Title block fields**

| Field | Contents |
| --- | --- |
| Issuer | Name, logo and address of the firm issuing the drawing |
| Project | Project name, project number and site location |
| Sheet | Sheet number and sheet title |
| Revisions | Revision, date, description, drawn by, checked by |
| Status | For example PRELIMINARY – NOT FOR CONSTRUCTION, or ISSUED FOR CONSTRUCTION |
| Seal | Box for the engineer’s seal and signature |
| Scale | “As noted” where viewports carry their own scale |
| Coordinates | Coordinate system name, EPSG code, units and foot definition |
| Generator | Product name and logo, version, run identifier and export date |
| File | File name and plot date, as fields |

**Issuer and generator are slots.** The standard leaves both empty: no firm or product name is drawn into the title block itself. The title block is a block, `ANNO-TTLB-ARCHD`, `ANNO-TTLB-A1`, `ANNO-TTLB-11X17` or `ANNO-TTLB-A3`, whose attributes hold the slot values. Whoever issues or exports the drawing fills them:

- **Issuer slot:** attributes ISSUER\_NAME and ISSUER\_ADDRESS, and a logo space of 2.5 × 1 in (60 × 25 mm) filled by inserting a block named `ANNO-ISSUER-LOGO`.
- **Generator slot:** attributes GEN\_NAME, GEN\_VERSION, GEN\_RUN and GEN\_DATE, on layer G-TTLB, and a logo space of 2 × 0.75 in (50 × 20 mm) filled by inserting `ANNO-GEN-LOGO`.

Swapping one product’s branding for another, or for a client’s, changes only those attributes and logo blocks. A drawing made by hand leaves the generator slot empty.

**Sheet numbers**

Sheet numbers follow the NCS: a section letter, a sheet type digit and a two-digit sequence, as in E-101. The sections are G General, A Array, C Civil, S Structural and E Electrical, and a set shows only the sections it contains. The 4-pack is the exception: its four sheets use the codes AL, SLD, BOQ and EN.

- **G holds front matter and the package-wide schedules:** cover sheet and sheet index, general notes, abbreviations, symbol legend, any vicinity map and project data, and the bill of quantities and energy summary. It holds no design drawings.
- **Every other section starts with a general sheet, 001,** holding the section’s sheet list, general notes, legend and abbreviations.
- **Plans come in series of twenty numbers.** A series’ overall plan ends in 0, and its partial plans end in the area number, so area 3 is A-103, C-143 and E-143. A series holds up to 19 areas; A, with one series, holds 99.
- **Areas hold about 5 to 10 blocks each,** roughly an MV circuit’s worth, though they need not follow the circuits. Every discipline uses the same areas, numbered on A-100, and drawn at 1" = 200' (1:2,000 in metric). Area plans show block outlines, equipment and roads. Row spacing, pile locations and DC string routing are shown on the A-400 block sheets, not on area plans.
- **Single blocks are drawn in the 400 series**. At 10% and 30% there is one sheet per block type, showing the typical block. From 60% on, every block gets its own sheet, with its own IDs. Each pile then shows its type by designation, colour and symbol, so the sheet also reads in black and white. A holds 99 block sheets, A-401 to A-499.
- **When a series runs out of numbers, the sheet number gains a digit,** which gives it ten times the room: past 99 block sheets, A-4001 onward; past 19 areas, series of 200, such as C-1401 for grading area 1.
- **A holds the array.** A-100 is the master plan and key plan, whose numbered areas every partial plan follows, and the A-400 series holds the block sheets. A is also the layer letter for trackers and racks, so array sheets and layers share a letter. 
- **V is a layer letter only.** Survey and existing-conditions sheets are C sheets.
- **Details have no section of their own.** They sit in their discipline with type digit 5, so civil details are C-5xx and electrical details are E-5xx.

| Type digit | Sheet type | Example |
| --- | --- | --- |
| 0 | General: cover, section sheet list, notes, legends | G-001, A-001 |
| 1 | Plans, in series of twenty: the overall plan ends in 0 and partial plans end in the area number | A-100, A-103, C-140 |
| 2 | Elevations and profiles | S-201, C-201 |
| 3 | Sections | C-301 |
| 4 | Large-scale views, such as single blocks | A-401 |
| 5 | Details | E-501 |
| 6 | Schedules and diagrams, including single-line diagrams | E-601 |

No second letter is used. Where a section has several plan series, each takes twenty numbers:

- **Array:** master plan and partial plans A-100.
- **Civil:** existing conditions and constraints C-100, site plan with roads, fence and horizontal control C-120, grading C-140, flooding and drainage C-160, erosion and sediment control C-180. Profiles are type 2: road plan and profile from C-201 onward, culverts and channels from C-260 onward. Sections are type 3: roads and fence from C-301 onward, ponds and channels from C-360 onward. The culvert schedule is a table on the C-160 plan, and moves to C-660 only if it outgrows it.
- **Structural:** overall pile plan S-100, with no partial plans. S-601 is one pile schedule for the whole site, by pile type.
- **Electrical:** MV routing E-100, grounding E-140, normally one sheet for the whole site. E-120 is left unused, because DC collection is drawn on the A-400 block sheets.

Which sheets a package contains, and what each must show, is set in the deliverables specification, not here.

## Viewports, scales and the legibility rule

A viewport’s scale is chosen from the smallest feature its sheet must show clearly, never from the size of the plant. Lines that must be read apart print at least 2 mm (0.08 in) apart.

**Allowed scales**

| Use | Imperial | Metric |
| --- | --- | --- |
| Plans | 1" = 20', 40', 50', 100', 200', 400' | 1:200, 1:500, 1:1,000, 1:2,000, 1:5,000 |
| Details | 1" = 1', 5', 10' | 1:10, 1:20, 1:50, 1:100 |
| Key plans | A smaller standard scale that fits the site, such as 1" = 1,000' | A smaller standard scale that fits the site, such as 1:10,000 |

**The legibility rule**

The scale must print the smallest required separation at 2 mm or more. For a block sheet, that separation is the clear gap between tracker rows. An area plan does not show row spacing, so it is tested on its block outlines, equipment and roads.

| Example | Clear gap between rows | At this scale | Printed gap | Result |
| --- | --- | --- | --- | --- |
| Imperial | 12.5 ft | 1" = 200' | 1.6 mm | Too small for rows |
| Imperial | 12.5 ft | 1" = 100' | 3.2 mm | Legible |
| Metric | 3.8 m | 1:2,000 | 1.9 mm | Too small for rows |
| Metric | 3.8 m | 1:1,000 | 3.8 mm | Legible |

**When the plant will not fit at a legible scale,** do not shrink it. Draw a key plan of the whole site at a small scale, showing only what stays legible there, such as array block outlines, roads, boundaries and the substation. Split the detail across sheets at a legible scale, with matchlines and a small key map on each sheet showing where it sits.

**Viewport rules**

- Viewports are locked once set, and each has one scale, printed under its view title.
- The north arrow and scale bar are driven by the viewport, so they are always right.
- Text, dimensions and hatches are annotative, so they print the same size at every scale.
- The export check tests each plan viewport against the legibility rule.

This standard sets the rule. The deliverables specification says which features each sheet must show, and so which separation the rule tests on that sheet.

## Files and external references

A project is split into a few base files that hold the model, one per subject, and sheet files that hold only title blocks and viewports, referencing the base files. File names run project number, then discipline, then content, as in `P0001-A-ARRAY.dwg`. A drawing made by an app is a single file named the same way, as in `P0001-C-DRAIN.dwg`.

| File | Holds | Layers |
| --- | --- | --- |
| *project*-V-EXIST | Survey, existing conditions, existing topography, aerial images | V-, G-IMAG |
| *project*-C-CIVIL | Boundaries, setbacks, roads, grading, drainage, fence, environmental areas | C- |
| *project*-A-ARRAY | Trackers or racks with their modules, piles, array blocks | A-TRKR, S-PILE, E-MODL, E-BLCK |
| *project*-E-PLANT | DC cable, trenches, combiners, battery storage, power conversion stations, string inverters, AC combiners, grounding, low-voltage AC cable, MV collection, communications | E-DCCB, E-TRCH, E-DCEQ, E-BESS, E-PCSE, E-PATT, E-GRND, E-LVCB, E-MVCB, E-COMM |
| *project*-E-SUBS | Substation, gen-tie, point of interconnection | E-SUBS, E-GENT |
| *project*-SHT-*section*-*content* | Title blocks and viewports, one layout per sheet named by its sheet number; details and single-line diagrams are drawn in the sheet file | G-ANNO, G-TTLB, G-NPLT, G-XREF, G-DETL |

**Rules**

- **File names** use capitals, digits and hyphens, with no spaces, and never a product name.
- **Separate base files** let several people work on one project at once, each in their own discipline.
- **The existing-conditions file may split by source**, as *project*-V-AERIAL, *project*-V-SITE and *project*-V-UTIL, when the aerial, the survey and the utility data come from different places.
- **External references** attach as overlays, with relative paths, at 0,0,0, scale 1 and rotation 0. Every base file is in the same true coordinates, so nothing is moved or scaled to fit.
- **Templates carry no external references.** Overlays are attached when a project is set up, pointing at that project’s own base files, so nothing carries over from another project.
- **One level deep.** Sheet files reference base files; base files never reference one another except as overlays for context, which do not nest.
- **Xref inserts go on G-XREF.** Their layers are controlled per viewport, never by editing the referenced file from a sheet.
- **Issued sets** go out as a transmittal package with the base files, the linetype files, both CTB files and the Inter font files, so the recipient can open and plot them as drawn.

## Checks at export

Each app checks its own drawing before it offers the file, and a full set is checked before it is issued. A wrong layer name, colour, weight or unit stops the export. Anything else gives a warning that names the object and the rule. The DWG page itself does not enforce this standard, because it also handles other people’s drawings.

| Check | Passes when |
| --- | --- |
| Layer names | Every layer is in the core list, and no empty layer remains |
| Colour and weight | Every layer’s colour is an allowed colour, and its lineweight is the weight that colour gives |
| ByLayer | Objects take colour, linetype and lineweight from their layer; lines on the cable, pipe, utility and existing site layers may take a linetype from the standard’s set, and linework inside a block on a patterned layer may be CONTINUOUS |
| Linetypes | Every linetype used is defined in the drawing from the standard’s linetype files |
| Text | Every text style uses the font for its kind of drawing, Regular or Bold, at a standard height, and is annotative in a full set |
| Units and coordinates | Units match the coordinate system, which is stored in the drawing or stated in a note, and model space is unrotated |
| Blocks | Block names follow the patterns, no dynamic blocks remain, and each equipment block has a filled ID |
| Viewports | Each viewport is locked at an allowed scale and passes the legibility rule |
| Title block | Project, sheet, coordinate and generator fields are filled |
| References | Overlays with relative paths, one level deep, inserted at 0,0,0 |

Drawings made by hand can be run through the same checks before they are issued.
