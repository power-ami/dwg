import json, sys, ezdxf
d = json.load(open(sys.argv[1]))
doc = ezdxf.new('R2000', setup=False)
msp = doc.modelspace()
for l in d['layers']:
    doc.layers.add(l['name'], color=l['color'])
b = doc.blocks.new('PILE')
b.add_circle((0, 0), 0.15)
for i, a in enumerate(d['blocks'][0]['attributes']):
    b.add_attdef(a['tag'], (0.3, -0.4 * i), dxfattribs={'height': 0.3, 'prompt': a['prompt']})
msp.add_lwpolyline([tuple(p) for p in d['entities'][0]['points']], close=True, dxfattribs={'layer': 'BOUNDARY'})
t = d['entities'][1]; msp.add_text(t['text'], dxfattribs={'layer': 'PILE-LABELS', 'height': t['height'], 'insert': tuple(t['at'])})
pl = d['piles']; n = 0
for r in range(pl['rows']):
    for c in range(pl['perRow']):
        n += 1
        ref = msp.add_blockref('PILE', (c * pl['pitch'][0], r * pl['pitch'][1]), dxfattribs={'layer': 'PILES-PASS' if n % pl['failEvery'] else 'PILES-FAIL'})
        ref.add_auto_attribs({'PILE_ID': f'P-{n:03d}', 'EMBED_M': f'{4 + (n % 4) * 0.5:.1f}'})
doc.saveas(sys.argv[2])
