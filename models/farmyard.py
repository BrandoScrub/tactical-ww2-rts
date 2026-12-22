"""Farmyard and roadside objects that make the Italian countryside look lived in: hay ricks and bales, a farm cart, a
stone well, a woodpile, wine casks, a roadside shrine, a stone trough and a telegraph pole. The map places them
(maps.js 'objects', map.js OBJECTS: each blocks a small footprint and gives light cover round it, as small props do
in CoH3). Metres in, units out (kit.M). Grey blockouts (DESIGN_METHOD.md 6), painted by tools/build_props.py.

References: Umbrian and Tuscan farmyards (aie) in 1930s-40s photographs: the pagliaio, a cone of hay built round a
tall pole (stollo) and thatched down its sides; the two-wheeled carretto with tall wheels and shafts; a well-head of
rough stone with an iron or timber frame and a pulley; firewood stacked against the house; chestnut wine casks on
timber cradles; edicole votive, small plastered shrines with a niche and a tiled roof at crossroads; stone troughs
(abbeveratoi) by the yard; the single-arm timber telegraph poles along the state roads; CoH3 Italian maps, which
scatter carts, hay, barrels and shrines round every farm so a house reads as a home and not a box.
Sizes: a man 1.8 m; a pagliaio about 3-4 m across and 4-5 m high; carretto wheels 1.3-1.5 m; a well-head 1.1-1.3 m
across, 0.8 m high; a 225 l barrique 0.7 m across, 0.95 m long; a telegraph pole 6-7 m.
"""
import os, sys, math
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path: sys.path.insert(0, ROOT)
import numpy as np
from artkit import shapes as sh
from artkit.assembly import Assembly
from artkit.core.geom import Geometry
from models.kit import M


def _bx(x0, x1, y0, y1, z0, z1, mat):
    """A block by its extents in metres."""
    return sh.block(x0 * M, x1 * M, y0 * M, y1 * M, z0 * M, z1 * M, mat)


def _cask(L, r_end, r_belly, mat, seg=12):
    """A cask lying along x, centred on the origin: staves bulge to the belly, hoops at the ends."""
    prof = [(r_end * M, -L / 2 * M), ((r_end + r_belly) / 2 * M, -L / 4 * M), (r_belly * M, 0), ((r_end + r_belly) / 2 * M, L / 4 * M), (r_end * M, L / 2 * M)]
    return sh.blob_lathe(prof, mat, seg=seg).ry(90)


def haystack(seed=1, d=3.4, h=4.2):
    """BRIEF
      is:        a pagliaio: a hay rick built round a tall pole, the way central Italian farms stored hay into the 1950s
      does:      blocks movement and sight at its 3.4 m foot; men beside it get light cover
      gameplay:  a soft round landmark by the farmhouses, about twice a man's height
      built:     hay forked up round the stollo (pole) in layers, each lapping the last and tied with hay rope,
                 drawn in to a cap; the pole sticks out of the top, often capped with a pot against the rain
      read_at_play_size: "a golden cone in three laps with a stick in its top"
    """
    a = Assembly(); rng = np.random.default_rng(seed); a.note(f'pagliaio {d} x {h} m')
    r = d / 2
    prof = [(r * .95, 0), (r, .35), (r * .97, .8), (r * .86, 1.35), (r * .88, 1.42), (r * .72, 2.1), (r * .74, 2.17), (r * .5, 2.95), (r * .52, 3.02), (r * .24, 3.75), (.07, h)]
    zs = np.unique(np.r_[np.linspace(0, h, 16), [z for _, z in prof]]); rs = np.interp(zs, [z for _, z in prof], [x for x, _ in prof]); ph = rng.random(3) * 6
    def rough(p):                                                       # why: forked hay lies in tufts and slumps unevenly
        t = math.atan2(p[1], p[0]); z = p[2] / M; q = 1 + .035 * math.sin(t * 7 + z * 2 + ph[0]) + .03 * math.sin(t * 4 - z * 3 + ph[1]) + .02 * math.sin(t * 11 + ph[2])
        return np.array([p[0] * q, p[1] * q, p[2]])
    a.add('rick', sh.soften(sh.blob_lathe([(x * M, z * M) for x, z in zip(rs, zs)], 'hay', seg=28).warp(rough), 70), grounded=True, tag='body')   # why: hay forked on in layers, each lapping the one below like thatch, sheds rain
    for q, (z, rr) in enumerate(((1.36, r * .9), (2.12, r * .76), (2.97, r * .54))):   # why: twisted hay ropes tie each layer down against the wind
        t = np.linspace(0, 2 * math.pi, 25)
        a.add(f'rope_{q}', sh.sweep(np.stack([rr * np.cos(t), rr * np.sin(t), z + .03 * np.sin(t * 5)], 1) * M, .045 * M, 'hay_dark'), tag='trim')
    a.add('pole', sh.cyl((0, 0, h * .9 * M), (rng.normal() * .05 * M, rng.normal() * .05 * M, (h + .7) * M), .07 * M, 'bark', seg=6), tag='trim')   # why: the stollo the rick was built round; its top shows above the cap
    a.add('pot', sh.cyl((0, 0, (h + .62) * M), (0, 0, (h + .78) * M), .1 * M, 'terracotta', r1=.07 * M, seg=7), tag='trim')   # why: an upturned pot keeps rain out of the pole's hole
    return a


def haybales(seed=2):
    """BRIEF
      is:        rectangular hay bales stacked in the yard, as wire-tied bales were by the 1940s on the larger farms
      does:      light cover; blocks movement at its 2.4 x 1.0 m foot; men can shoot over it
      gameplay:  waist high, like a short wall, so it reads as cover
      built:     bales about 0.9 x 0.45 x 0.4 m, two courses on a row of three, the top course set back
      read_at_play_size: "a low pale-gold block, stepped on top"
    """
    a = Assembly(); rng = np.random.default_rng(seed); a.note('hay bales')
    L, W, H = .8, .5, .4
    for c, (n, y) in enumerate(((3, -.25), (3, .25), (2, 0))):           # why: a row of three both sides, two on top, each course laid over the joints
        z = (c // 2) * H
        for i in range(n):
            x = (i - (n - 1) / 2) * (L + .02) + rng.normal() * .03
            g = _bx(x - L / 2, x + L / 2, y - W / 2, y + W / 2, z, z + H, 'hay')
            tie = Geometry.join([_bx(x + t - .02, x + t + .02, y - W / 2 - .012, y + W / 2 + .012, z, z + H + .012, 'hay_dark') for t in (-.2, .2)])
            a.add(f'bale_{c}_{i}', g, grounded=(z == 0), tag='body')
            a.add(f'tie_{c}_{i}', tie, grounded=(z == 0), tag='trim')   # why: two wires hold each bale; they mark where one ends
    return a


def cart(seed=3):
    """BRIEF
      is:        a carretto: a two-wheeled farm cart, parked with its shafts down where the mule was unhitched
      does:      blocks movement at its 3.6 x 1.6 m foot; light cover beside it
      gameplay:  a recognisable 'someone lives here' object; tall wheels read at play size
      moves:     on two 1.4 m spoked wheels on one axle; drawn by a mule between the shafts
      built:     a plank bed with side boards on two long timbers that run forward as the shafts; iron-tyred wheels
      read_at_play_size: "a wooden box on two big wheels, tipped forward"
    """
    a = Assembly(); a.note('carretto')
    R = .7; tilt = math.degrees(math.atan2(R - .05, 2.0))               # the shaft tips rest on the ground ahead
    g = []
    for s in (-1, 1):                                                   # why: two long timbers are the frame and run on forward as the shafts
        g.append(sh.cyl((-1.0 * M, s * .55 * M, 0), (2.0 * M, s * .5 * M, 0), .06 * M, 'wood', seg=6))
    g.append(_bx(-1.0, .9, -.68, .68, .02, .08, 'planks'))              # why: the bed: planks across the timbers
    for s in (-1, 1): g.append(_bx(-1.0, .9, s * .68 - .03, s * .68 + .03, .08, .5, 'planks'))   # why: side boards hold a load in
    g.append(_bx(-1.0, -.95, -.68, .68, .08, .45, 'planks'))            # why: the tailboard
    g.append(_bx(.85, .9, -.68, .68, .08, .35, 'planks'))               # why: the front board the driver's feet rest on
    body = Geometry.join(g).ry(tilt).move(0, 0, R * M)
    a.add('body', body, tag='body')
    a.add('axle', sh.cyl((0, -.82 * M, R * M), (0, .82 * M, R * M), .05 * M, 'steel', seg=6), tag='trim')   # why: the axle the bed sits on
    for s in (-1, 1):                                                   # why: big wheels roll over ruts; iron tyres, a hub, spokes
        y = s * .78
        t = np.linspace(0, 2 * math.pi, 25); rim = lambda rr: np.stack([rr * np.cos(t), np.full(25, y), R + rr * np.sin(t)], 1) * M
        g = [sh.sweep(rim(R - .09), [(-.05 * M, -.05 * M), (.05 * M, -.05 * M), (.05 * M, .05 * M), (-.05 * M, .05 * M)], 'wood'), sh.sweep(rim(R - .02), [(-.05 * M, -.02 * M), (.05 * M, -.02 * M), (.05 * M, .02 * M), (-.05 * M, .02 * M)], 'iron')]
        g += [sh.cyl((0, y * M, R * M), ((R - .08) * math.cos(q) * M, y * M, (R + (R - .08) * math.sin(q)) * M), .045 * M, 'wood', seg=6) for q in np.arange(8) * math.pi / 4 + .2]
        a.add(f'wheel_{s}', Geometry.join(g), grounded=True, tag='body')
        a.add(f'hub_{s}', sh.cyl((0, (y - .1) * M, R * M), (0, (y + .1) * M, R * M), .12 * M, 'steel', seg=8), tag='trim')
    return a


def well(seed=4):
    """BRIEF
      is:        a farm well-head (pozzo): a round stone curb over the shaft, an iron frame and a pulley for the bucket
      does:      blocks movement at its 1.3 m foot; light cover round it
      gameplay:  waist high and small; the frame makes it read as a well, not a stump
      built:     rough stone laid round the shaft with a dressed stone cap; two posts carry a crossbar and pulley
      serviced:  a bucket on a rope over the pulley
      read_at_play_size: "a grey ring with a little arch over it"
    """
    a = Assembly(); a.note('pozzo')
    r = .65
    a.add('curb', sh.prism(r * M, .72 * M, 'stone_rough', n=14), grounded=True, tag='body')   # why: the stone curb round the shaft
    ring = [((r + .04) * math.cos(t) * M, (r + .04) * math.sin(t) * M) for t in np.linspace(0, 2 * math.pi, 15)[:-1]]
    a.add('cap', sh.prism((r + .04) * M, .1 * M, 'stone_dressed', n=14).move(0, 0, .72 * M), tag='trim')   # why: a dressed cap course the bucket rests on
    a.add('mouth', sh.prism((r - .13) * M, .02 * M, 'shaft', n=14).move(0, 0, .82 * M), tag='trim')     # why: the dark shaft mouth; the water is far below
    for s in (-1, 1):                                                   # why: two posts carry the crossbar
        a.strut(f'post_{s}', (0, s * (r - .02) * M, .82 * M), (0, s * (r - .02) * M, 2.0 * M), .09 * M, 'iron')
    a.strut('bar', (0, -(r + .02) * M, 2.0 * M), (0, (r + .02) * M, 2.0 * M), .08 * M, 'iron')
    a.add('pulley', sh.cyl((0, -.04 * M, 1.85 * M), (0, .04 * M, 1.85 * M), .14 * M, 'iron', seg=10), tag='trim')   # why: the wheel the rope runs over
    a.add('bucket', sh.cyl((.3 * M, .25 * M, .82 * M), (.3 * M, .25 * M, 1.12 * M), .14 * M, 'wood', r1=.16 * M, seg=8), tag='detail')   # why: the bucket left on the cap
    return a


def woodpile(seed=5):
    """BRIEF
      is:        firewood cut to stove length and stacked between stakes, by the house for the winter
      does:      light cover; blocks movement at its 2.2 x 0.9 m foot
      gameplay:  about 1.1 m high: cover a crouching man shoots over
      built:     logs 0.8 m long laid crossways in layers between two pairs of stakes; a few on the ground ahead
      read_at_play_size: "a brown stacked block with round log ends"
    """
    a = Assembly(); rng = np.random.default_rng(seed); a.note('woodpile')
    gs = []
    for row in range(4):                                                # why: logs laid across, each layer in the hollows of the last
        z = .14 + row * .235; n = 7 - (row % 2)
        for i in range(n):
            x = (i - (n - 1) / 2) * .28 + rng.normal() * .01; r = .125 + .025 * rng.random(); e = .4 + rng.normal() * .03
            gs.append(sh.cyl((x * M, -e * M, z * M), (x * M, e * M, z * M), r * M, 'logs', seg=9))
            for q in (-1, 1): gs.append(sh.cyl((x * M, q * e * M, z * M), (x * M, q * (e + .012) * M, z * M), (r - .03) * M, 'log_end', seg=9))   # why: fresh-cut ends are pale: they say firewood
    a.add('stack', Geometry.join(gs), grounded=True, tag='body')
    for s in (-1, 1):
        for t in (-1, 1):                                               # why: stakes at both ends hold the stack upright
            a.add(f'stake_{s}_{t}', sh.cyl((s * 1.02 * M, t * .3 * M, 0), (s * 1.05 * M, t * .3 * M, 1.15 * M), .05 * M, 'bark', seg=6), grounded=True, tag='trim')
    a.add('block', sh.cyl((.3 * M, .8 * M, 0), (.3 * M, .8 * M, .45 * M), .22 * M, 'logs', seg=9) + sh.cyl((.3 * M, .8 * M, .45 * M), (.3 * M, .8 * M, .465 * M), .18 * M, 'log_end', seg=9), grounded=True, tag='detail')   # why: the chopping block in front
    return a


def casks(seed=6):
    """BRIEF
      is:        wine casks (botti) rolled out of the cellar onto a timber cradle, one stood on end
      does:      light cover; blocks movement at its 2.2 x 1.5 m foot
      gameplay:  about 1 m high: the vineyard farm's mark
      built:     oak staves held by iron hoops; casks lie on two timber sleepers so they don't roll
      read_at_play_size: "a row of fat brown drums on their sides"
    """
    a = Assembly(); rng = np.random.default_rng(seed); a.note('botti')
    for s in (-1, 1): a.add(f'sleeper_{s}', _bx(-.95, .95, s * .32 - .07, s * .32 + .07, 0, .12, 'timber'), grounded=True, tag='base')   # why: sleepers stop the casks rolling
    for i, x in enumerate((-.62, 0, .62)):                              # why: three casks lying side by side
        g = _cask(.95, .3, .36, 'cask').rz(90).move(x * M, 0, .44 * M)
        a.add(f'cask_{i}', g, tag='body')
        for y in (-.36, .36):                                           # why: iron hoops near each end hold the staves
            a.add(f'hoop_{i}_{y}', sh.cyl((x * M, (y - .02) * M, .44 * M), (x * M, (y + .02) * M, .44 * M), .345 * M, 'iron', seg=12), tag='trim')
    up = _cask(.9, .3, .35, 'cask').ry(90).move(.2 * M, .85 * M, .45 * M)   # why: one stood on end, waiting to be filled
    a.add('cask_up', up, grounded=True, tag='body')
    return a


def shrine(seed=7):
    """BRIEF
      is:        an edicola votiva: a small plastered shrine at a crossroads or farm gate, a painted saint in its niche
      does:      blocks movement at its 0.9 m foot; light cover beside it
      gameplay:  a slim landmark taller than a man that marks lanes and junctions
      built:     a stone pier plastered and whitewashed, a niche near the top, a little tiled gable roof, a step
      read_at_play_size: "a white post with a red roof"
    """
    a = Assembly(); a.note('edicola votiva')
    a.add('step', _bx(-.5, .5, -.5, .5, 0, .18, 'stone_dressed'), grounded=True, tag='base')   # why: a step to kneel on
    a.add('pier', _bx(-.36, .36, -.36, .36, .18, 2.1, 'whitewash'), tag='body')                  # why: the plastered pier
    a.add('plinth', _bx(-.41, .41, -.41, .41, .18, .55, 'stone_dressed'), tag='trim')         # why: a stone foot keeps splashed mud off the plaster
    a.add('niche', _bx(.33, .37, -.24, .24, 1.15, 1.85, 'niche'), tag='trim')                 # why: the niche with the picture, facing the lane (+x)
    a.add('saint', _bx(.36, .385, -.13, .13, 1.2, 1.6, 'saint') + _bx(.36, .385, -.08, .08, 1.6, 1.76, 'halo'), tag='detail')   # why: the painted Madonna in her blue cloak: the one bright spot
    a.add('roof', sh.gable(.94 * M, .94 * M, .35 * M, 'roof_tile', overhang=4, thick=4).move(-.47 * M, -.47 * M, 2.1 * M), tag='body')   # why: a tiled roof keeps rain off the picture
    return a


def trough(seed=8):
    """BRIEF
      is:        a stone water trough (abbeveratoio) for the animals, fed from the well or a spring
      does:      light cover; blocks movement at its 2.2 x 0.8 m foot
      gameplay:  knee high: men lie behind it
      built:     a long block of dressed stone hollowed out, standing on two stone feet
      read_at_play_size: "a pale grey box with a dark top"
    """
    a = Assembly(); a.note('abbeveratoio')
    for s in (-1, 1): a.add(f'foot_{s}', _bx(s * .8 - .15, s * .8 + .15, -.32, .32, 0, .14, 'stone_rough'), grounded=True, tag='base')   # why: stone feet lift it off the mud
    sides = [_bx(-1.1, 1.1, -.4, -.3, .14, .62, 'stone_dressed'), _bx(-1.1, 1.1, .3, .4, .14, .62, 'stone_dressed'),
             _bx(-1.1, -1.0, -.3, .3, .14, .62, 'stone_dressed'), _bx(1.0, 1.1, -.3, .3, .14, .62, 'stone_dressed'), _bx(-1.0, 1.0, -.3, .3, .14, .22, 'stone_dressed')]
    a.add('basin', Geometry.join(sides), tag='body')                    # why: the hollowed basin's walls and floor
    a.add('water', _bx(-1.0, 1.0, -.3, .3, .5, .52, 'water'), tag='trim')   # why: water standing in it
    return a


def pole(seed=9, h=6.5):
    """BRIEF
      is:        a timber telegraph pole along the state road, one crossarm with glass insulators
      does:      nothing in play (too thin to stop anything); it lines the roads so they read from a distance
      gameplay:  tall and thin like the cypresses, but straight and bare
      built:     a creosoted pole, a crossarm bolted near the top braced by two struts, white insulators on pins
      read_at_play_size: "a thin dark post with a short bar at the top"
    """
    a = Assembly(); a.note(f'telegraph pole {h} m')
    a.add('pole', sh.cyl((0, 0, 0), (0, 0, h * M), .12 * M, 'creosote', r1=.09 * M, seg=7), grounded=True, tag='body')   # why: the pole carries the wires clear of carts
    a.strut('arm', (0, -.75 * M, (h - .35) * M), (0, .75 * M, (h - .35) * M), .09 * M, 'creosote')   # why: the crossarm spreads the wires
    for s in (-1, 1): a.strut(f'brace_{s}', (0, 0, (h - 1.0) * M), (0, s * .45 * M, (h - .38) * M), .05 * M, 'iron')   # why: braces hold the arm level
    for y in (-.65, -.25, .25, .65):                                     # why: glass insulators on pins keep the wires off the wood
        a.add(f'ins_{y}', sh.cyl((0, y * M, (h - .3) * M), (0, y * M, (h - .12) * M), .045 * M, 'insulator', seg=6), tag='trim')
    return a


VARIANTS = {
    'haystack': haystack,
    'haybales': haybales,
    'cart':     cart,
    'well':     well,
    'woodpile': woodpile,
    'casks':    casks,
    'shrine':   shrine,
    'trough':   trough,
    'pole':     pole,
}

GREYS = {'hay': (205, 200, 180), 'bark': (95, 90, 84), 'terracotta': (170, 140, 120), 'wood': (150, 140, 125), 'planks': (165, 155, 140),
         'steel': (90, 90, 92), 'iron': (80, 80, 82), 'stone_rough': (170, 170, 165), 'stone_dressed': (210, 210, 205), 'water': (50, 60, 64),
         'logs': (140, 120, 95), 'timber': (130, 120, 105), 'cask': (130, 100, 80), 'stucco': (225, 222, 212), 'niche': (60, 55, 50), 'whitewash': (235, 232, 224), 'saint': (90, 110, 150), 'halo': (220, 190, 120), 'shaft': (40, 38, 36), 'log_end': (200, 180, 150), 'hay_dark': (165, 155, 130),
         'roof_tile': (170, 110, 90), 'creosote': (70, 62, 52), 'insulator': (230, 235, 230)}


if __name__ == '__main__':
    from tools.render import shot, mats, sheet
    out = sys.argv[1] if len(sys.argv) > 1 else 'scratch'; os.makedirs(out, exist_ok=True)
    G = mats((180, 180, 176), GREYS)
    keys = sys.argv[2:] or list(VARIANTS)
    close, labs, play = [], [], []
    man = sh.block(-.2 * M, .2 * M, -.15 * M, .15 * M, 0, 1.8 * M, 'niche')
    for key in keys:
        asm = VARIANTS[key]()
        print(key, 'check:', asm.check() or 'empty')
        g = asm.geometry(); lo, hi = g.bounds()
        print(f'   size {((hi[0]-lo[0])/M):.2f} x {((hi[1]-lo[1])/M):.2f} x {((hi[2]-lo[2])/M):.2f} m')
        ref = Geometry.join([g, man.move(lo[0] - .8 * M, (lo[1] + hi[1]) / 2, 0)])
        close.append(shot(ref, .6, G)); labs.append(key); play.append(shot(g, .4, G))
    sheet(close, labs, cols=5).save(f'{out}/farmyard_close.png')
    sheet(play, None, cols=5, zoom=2).save(f'{out}/farmyard_play.png')
    print('wrote', out)
