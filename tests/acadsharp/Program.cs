// Reads DWG files with ACadSharp, a reader that shares no code with LibreDWG, and writes each one next to
// it in the JSON format. tests/acadsharp/check.test.ts compares them with what was asked for.
using System.Text.Json;
using System.Text.Json.Nodes;
using ACadSharp;
using ACadSharp.Entities;
using ACadSharp.IO;
using ACadSharp.Objects;
using ACadSharp.Tables;
using CSMath;

string[] attachments = ["topLeft", "topCenter", "topRight", "middleLeft", "middleCenter", "middleRight", "bottomLeft", "bottomCenter", "bottomRight"];

foreach (var file in args) File.WriteAllText(Path.ChangeExtension(file, ".json"), Read(file).ToJsonString());

double Degrees(double radians) => radians * 180 / Math.PI;
JsonArray P3(XYZ p) => [p.X, p.Y, p.Z];
JsonArray P2(XY p) => [p.X, p.Y];
string Name(string name) => name.ToLowerInvariant() switch { "bylayer" => "byLayer", "byblock" => "byBlock", _ => name };
JsonNode Weight(LineWeightType w) => (int)w switch { -1 => "byLayer", -2 => "byBlock", -3 => "default", var n => n / 100.0 };
JsonNode ColorOf(Color c) => c.IsByLayer ? "byLayer" : c.IsByBlock ? "byBlock" : (int)c.Index;
JsonArray List<T>(IEnumerable<T> items, Func<T, JsonNode?> map) => new(items.Select(map).Where(x => x != null).ToArray());

JsonObject Read(string file)
{
    using var reader = new DwgReader(file);
    var d = reader.Read();
    return new JsonObject
    {
        ["format"] = "powerami-dwg",
        ["version"] = "1.0",
        ["units"] = (int)d.Header.InsUnits switch { 1 => "in", 2 => "ft", 4 => "mm", 5 => "cm", 6 => "m", _ => "unitless" },
        ["lineTypeScale"] = d.Header.LineTypeScale,
        ["lineTypes"] = List(d.LineTypes, t => new JsonObject
        {
            ["name"] = Name(t.Name),
            ["description"] = t.Description ?? "",
            ["pattern"] = List(t.Segments, s => s.Length),
            ["texts"] = List(t.Segments.Select((s, i) => (s, i)).Where(x => !string.IsNullOrEmpty(x.s.Text)), x => new JsonObject
            {
                ["at"] = x.i, ["text"] = x.s.Text, ["style"] = x.s.Style?.Name, ["height"] = x.s.Scale,
                ["offset"] = P2(x.s.Offset), ["rotation"] = Degrees(x.s.Rotation),
            }),
        }),
        ["textStyles"] = List(d.TextStyles, s => new JsonObject
        {
            ["name"] = s.Name, ["font"] = s.Filename, ["widthFactor"] = s.Width, ["oblique"] = Degrees(s.ObliqueAngle),
        }),
        ["layers"] = List(d.Layers, l => new JsonObject
        {
            ["name"] = l.Name, ["color"] = (int)l.Color.Index, ["lineType"] = Name(l.LineType.Name),
            ["lineWeight"] = Weight(l.LineWeight), ["visible"] = l.IsOn, ["plot"] = l.PlotFlag,
        }),
        ["blocks"] = List(d.BlockRecords.Where(b => !b.Name.StartsWith('*')), b => new JsonObject
        {
            ["name"] = b.Name, ["basePoint"] = P3(b.BlockEntity.BasePoint),
            ["attributes"] = List(b.Entities.OfType<AttributeDefinition>(), a => Attribute(a, null)),
            ["entities"] = List(b.Entities.Where(e => e is not AttributeDefinition), Item),
        }),
        ["entities"] = List(d.Entities, Item),
        ["layouts"] = List(d.Layouts.Where(l => l.IsPaperSpace && l.AssociatedBlock.Entities.Any()).OrderBy(l => l.TabOrder), Sheet),
    };
}

JsonObject Sheet(Layout l)
{
    var mm = l.PaperUnits == PlotPaperUnits.Inches ? 25.4 : 1;
    return new JsonObject
    {
        ["name"] = l.Name,
        ["paper"] = new JsonObject
        {
            ["size"] = new JsonArray(l.PaperWidth / mm, l.PaperHeight / mm), ["unit"] = mm == 1 ? "mm" : "in",
            ["margins"] = new JsonArray(l.UnprintableMargin.Left / mm, l.UnprintableMargin.Bottom / mm, l.UnprintableMargin.Right / mm, l.UnprintableMargin.Top / mm),
        },
        // The corner of the paper, from the corner of the part that prints, where AutoCAD counts from.
        ["corner"] = P2(l.MinLimits),
        // The first viewport is the sheet itself.
        ["entities"] = List(l.AssociatedBlock.Entities.Where(e => e != l.AssociatedBlock.Entities.OfType<Viewport>().First()), Item),
    };
}

JsonObject Attribute(AttributeBase a, string? value)
{
    var o = new JsonObject
    {
        ["tag"] = a.Tag, ["position"] = P3(a.InsertPoint), ["height"] = a.Height, ["rotation"] = Degrees(a.Rotation), ["style"] = a.Style.Name,
        ["widthFactor"] = a.WidthFactor, ["oblique"] = Degrees(a.ObliqueAngle), ["visible"] = !a.Flags.HasFlag(AttributeFlags.Hidden),
    };
    if (value != null) o["value"] = value;
    return o;
}

JsonObject View(Viewport v)
{
    // A DWG keeps the middle of the view as it is after the turn.
    var (x, y, cos, sin) = (v.ViewCenter.X, v.ViewCenter.Y, Math.Cos(v.TwistAngle), Math.Sin(v.TwistAngle));
    return new()
    {
        ["type"] = "viewport", ["center"] = P3(v.Center), ["width"] = v.Width, ["height"] = v.Height,
        ["viewCenter"] = new JsonArray(cos * x + sin * y, cos * y - sin * x), ["viewHeight"] = v.ViewHeight,
        ["twist"] = Degrees(v.TwistAngle), ["locked"] = ((int)v.Status & 0x4000) != 0,
    };
}

JsonObject Item(Entity e)
{
    JsonObject o = e switch
    {
        LwPolyline p => new()
        {
            ["type"] = "polyline", ["points"] = List(p.Vertices, v => new JsonArray(v.Location.X, v.Location.Y, v.Bulge)),
            ["closed"] = p.IsClosed, ["elevation"] = p.Elevation, ["width"] = p.ConstantWidth,
        },
        Line l => new() { ["type"] = "line", ["start"] = P3(l.StartPoint), ["end"] = P3(l.EndPoint) },
        Arc a => new()
        {
            ["type"] = "arc", ["center"] = P3(a.Center), ["radius"] = a.Radius,
            ["startAngle"] = Degrees(a.StartAngle), ["endAngle"] = Degrees(a.EndAngle),
        },
        Circle c => new() { ["type"] = "circle", ["center"] = P3(c.Center), ["radius"] = c.Radius },
        Point p => new() { ["type"] = "point", ["position"] = P3(p.Location) },
        TextEntity t => new()
        {
            ["type"] = "text", ["position"] = P3(t.InsertPoint), ["height"] = t.Height, ["rotation"] = Degrees(t.Rotation),
            ["text"] = t.Value, ["style"] = t.Style.Name, ["widthFactor"] = t.WidthFactor, ["oblique"] = Degrees(t.ObliqueAngle),
        },
        MText m => new()
        {
            ["type"] = "mtext", ["position"] = P3(m.InsertPoint), ["attachment"] = attachments[(int)m.AttachmentPoint - 1],
            ["height"] = m.Height, ["width"] = m.RectangleWidth, ["text"] = m.Value, ["style"] = m.Style.Name,
            ["rotation"] = Degrees(Math.Atan2(m.AlignmentPoint.Y, m.AlignmentPoint.X)),
        },
        Insert i => new()
        {
            ["type"] = "insert", ["block"] = i.Block.Name, ["position"] = P3(i.InsertPoint), ["scale"] = new JsonArray(i.XScale, i.YScale, i.ZScale),
            ["rotation"] = Degrees(i.Rotation), ["attributes"] = List(i.Attributes, a => Attribute(a, a.Value)),
        },
        Viewport v => View(v),
        _ => new() { ["type"] = e.ObjectName },
    };
    o["layer"] = e.Layer.Name;
    o["color"] = ColorOf(e.Color);
    o["lineType"] = Name(e.LineType.Name);
    o["lineWeight"] = Weight(e.LineWeight);
    o["lineTypeScale"] = e.LineTypeScale;
    o["visible"] = !e.IsInvisible;
    return o;
}
