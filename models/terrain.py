"""Map terrain pieces for central Italy, summer 1944: the field walls, hedgerows, trees and rock the map places
(map.js: 'wall' heavy cover / blocks vehicles, 'hedge' light cover / blocks vehicles, olive and cypress trees,
rock outcrops that block sight and movement). Metres in, units out (kit.M). Grey blockouts (DESIGN_METHOD.md 6).

References: Tuscan and Umbrian dry-stone terrace walls (muri a secco: battered, through-stones, a coping course);
roadside hedgerows of bramble, hawthorn and laurel on low earth banks; Olea europaea (old trees 4-6 m, split
hollow trunks, wide flat silver-green crowns); Cupressus sempervirens 'Stricta' (narrow columns, 10-20 m);
limestone outcrops of the Apennine foothills; CoH3 Italy maps (low walls read as a pale band, trees as clumps).
"""
import os, sys, math
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path: sys.path.insert(0, ROOT)
import numpy as np
from artkit import shapes as sh
from artkit.assembly import Assembly
from artkit.core.geom import Geometry
from models.kit import M


def stone_wall(length=4.0, height=1.0, seed=1, module=False):
    """BRIEF
      is:        a dry-stone field wall (muro a secco) along a lane or field edge
      does:      heavy cover; blocks vehicles; infantry vault it; shells knock gaps in it
      gameplay:  about 1 m high: a crouching man is covered, a standing one sees over
      built:     field stones laid without mortar in rough courses, the faces battered inward (about 0.65 m thick at
                 the base, 0.45 m at the top), a course of flat coping stones on top to shed rain and hold it together
      read_at_play_size: "a pale knee-to-waist stone band"
    The faces carry the painted field_wall texture (rough courses of field stone), so the body is one battered block;
    the proudest face stones and the coping are modelled because they break the outline. module=True: a 1 m piece centred on the origin.
    """
    a = Assembly(); a.note(f'dry-stone wall {length} x {height} m')
    base, top, cap = .65, .45, .16; n = max(1, int(round(length)))     # built a metre at a time, so the game's pieces cut cleanly
    zt = height - cap; half = lambda z: base / 2 + (top - base) / 2 * z / zt
    a.add('body', Geometry.join([sh.convex([((i + e) * M, sy * w / 2 * M, z * M) for e in (0, 1) for sy in (-1, 1) for w, z in ((base, 0), (top, zt))], 'wall_body') for i in range(n)]), grounded=True, tag='body')   # why: two battered faces of laid stone; the slope lets a dry wall stand
    def stone(x, y, z, l, w, h, rng, mat, taper=.74):
        """A field stone roughly l x w x h: corners knocked off unevenly, shaded round."""
        p = [(x + sx * l / 2 * (.8 + .2 * rng.random()) * kx, y + sy * w / 2 * (.86 + .14 * rng.random()) * kx, z + h * kz * (1 if kz < 1 else .88 + .24 * rng.random())) for sx in (-1, 1) for sy in (-1, 1) for kx, kz in ((.88, 0), (1, .45), (taper, 1))]
        return sh.soften(sh.convex([tuple(v * M for v in q) for q in p], mat), 40)
    faces, coping = [], []
    for i in range(n):
        rng = np.random.default_rng(seed + (0 if module else i))       # module: every metre is the same metre, so neighbours fit
        for sy in (-1, 1):                                              # why: the biggest stones stand proud of the face, so the wall's side is lumpy and not a printed board; kept off the ends, which finish flat
            for x, z, l, h in ((.26, .03, .3, .24), (.66, .04, .4, .24), (.42, .32, .34, .22), (.78, .36, .24, .2), (.22, .56, .24, .18), (.62, .58, .34, .18)):
                faces.append(stone(i + x + rng.normal() * .015, sy * (half(z + h / 2) - .05), z, l, .16, h, rng, 'wall_stone_pale'))
        cuts = np.array([0, .3, .62, 1.0]) + np.r_[0, rng.normal(size=2) * .035, 0]
        for x0, x1 in zip(cuts[:-1], cuts[1:]):                        # why: coping: heavy flat stones laid across the top hold the wall together and throw rain clear
            coping.append(stone(i + (x0 + x1) / 2, rng.normal() * .015, zt - .02, (x1 - x0) * 1.06, top + .1 + .05 * rng.random(), cap * (.95 + .2 * rng.random()), rng, 'coping', .93))
    a.add('faces', Geometry.join(faces), grounded=True, tag='body')
    a.add('coping', Geometry.join(coping), tag='trim')
    if module: a.shift(-length / 2 * M, 0, 0)
    return a


def _leaves(x, y, z, r, mat, seed, flat=.85):
    """A clump of foliage: a lumpy ball of leaf masses (metres), shaded round, never a smooth balloon."""
    g = sh.sphere(r * M, mat, seg=14, rings=9); rng = np.random.default_rng(seed); ph = rng.random(6) * 6
    def bump(p):
        d = p / (r * M); q = 1 + .13 * math.sin(d[0] * 5 + ph[0]) * math.sin(d[1] * 5 + ph[1]) + .12 * math.sin(d[2] * 6 + ph[2]) * math.sin((d[0] - d[1]) * 4 + ph[3])
        return np.array([d[0] * q, d[1] * q, d[2] * q * flat]) * r * M
    return sh.soften(g.warp(bump), 89).rz(rng.random() * 360).move(x * M, y * M, z * M)


def hedgerow(length=4.0, seed=2, module=False):
    """BRIEF
      is:        an Italian roadside hedgerow: bramble, hawthorn and laurel grown on a low earth bank
      does:      light cover; blocks sight through it; blocks vehicles (the bank and stems); infantry push through
      gameplay:  4 m piece, about 1.8 m high: taller than a man so it hides, but thin
      built:     a bank of earth thrown up from the ditch beside it, woody stems rooted along its crest, foliage
                 massed on top and spilling down the sides
      read_at_play_size: "a dark green lumpy band"
    """
    a = Assembly(); rng = np.random.default_rng(seed); a.note(f'hedgerow {length} m')
    n = max(1, int(round(length)))
    a.add('bank', Geometry.join([sh.convex([((i + e) * M, y * M, z * M) for e in (0, 1) for y, z in ((-.62, 0), (-.34, .22), (.34, .22), (.62, 0))], 'bank') for i in range(n)]), grounded=True, tag='base')   # why: the ditch spoil the hedge was planted on
    xs = np.arange(.25, length, .5) + rng.random() * .05
    for i, x in enumerate(xs):                                          # why: stems along the crest carry the foliage
        a.strut(f'stem_{i}', (x * M, 0, .2 * M), ((x + rng.normal() * .1) * M, rng.normal() * .1 * M, 1.1 * M), .05 * M, 'bark', free=True, tag='detail')
    gs = []
    for i in range(n):                                                  # why: foliage masses: many small clumps, spilling down both sides nearly to the ground, sunlit on top
        r2 = np.random.default_rng(seed * 101 + (0 if module else i))
        for y, z, r, k, mats in ((0, 1.32, .36, 3, ('hedge_light', 'hedge_foliage')), (-.3, .98, .34, 3, ('hedge_foliage',)), (.3, .98, .34, 3, ('hedge_foliage',)),
                                 (-.46, .5, .33, 3, ('hedge_foliage', 'hedge_dark')), (.46, .5, .33, 3, ('hedge_foliage', 'hedge_dark')), (0, .8, .4, 2, ('hedge_dark',))):
            for q in range(k):
                x = i + (q + .5 + (.25 if z > 1.2 or z < .6 else -.1)) / k
                gs.append(_leaves(x + r2.normal() * .04, y + r2.normal() * .05, z + r2.normal() * .08, r * (.85 + .35 * r2.random()), mats[int(r2.integers(len(mats)))], int(r2.integers(1e6))))
    a.add('foliage', Geometry.join(gs), tag='body')
    if module: a.shift(-length / 2 * M, 0, 0)
    return a


def olive(seed=3, h=4.5):
    """BRIEF
      is:        an old olive tree in a grove (map.js 'olive', blocks a 2 m circle, hides men under it)
      does:      blocks movement at the trunk; the crown blocks sight a little; the groves are light concealment
      gameplay:  crown about 5 m across and low: units under it are half-hidden, so the crown must stay thin
      built:     a short thick trunk split into two or three leaning limbs, each carrying a flat cloud of small
                 grey-green leaves; old trees are hollow and twisted
      read_at_play_size: "a squat tree with a wide silvery flat-topped crown"
    """
    a = Assembly(); rng = np.random.default_rng(seed); a.note(f'olive tree {h} m')
    a.add('trunk', sh.cyl((0, 0, 0), (0, 0, 1.1 * M), .3 * M, 'bark', r1=.22 * M, seg=9), grounded=True, tag='body')   # why: a short thick bole; olives are pruned low so the fruit can be picked
    tips = []
    for i in range(3):                                                  # why: the trunk splits into leaning limbs, each carrying part of the crown
        ang = i * 2.1 + rng.random() * .6; d = 1.0 + .5 * rng.random()
        tip = (math.cos(ang) * d * M, math.sin(ang) * d * M, (2.4 + .4 * rng.random()) * M)
        a.add(f'limb_{i}', sh.cyl((0, 0, 1.0 * M), tip, .17 * M, 'bark', r1=.09 * M, seg=7), tag='body'); tips.append(tip)
    gs = []; leaf = lambda: ('foliage_olive', 'olive_light', 'olive_dark')[int(rng.integers(3))]
    for (tx, ty, tz) in tips:                                           # why: a flat cloud of foliage over each limb end; light gets through between them
        for j in range(8):
            t = j * .9 + rng.random(); d = .75 * (j > 0)
            gs.append(_leaves(tx / M + d * math.cos(t), ty / M + d * math.sin(t), tz / M + .3 + .45 * rng.random() + .25 * (j == 0), .46 + .2 * rng.random(), leaf(), int(rng.integers(1e6)), .7))
    for j in range(5):                                                  # why: the crown closes over the centre
        t = j * 1.26 + rng.random(); d = .65 * (j > 0)
        gs.append(_leaves(d * math.cos(t), d * math.sin(t), h - 1.0 + .3 * rng.random(), .6 + .2 * rng.random(), leaf(), int(rng.integers(1e6)), .7))
    a.add('crown', Geometry.join(gs), tag='body')
    return a


def cypress(seed=5, h=10.0):
    """BRIEF
      is:        an Italian cypress (Cupressus sempervirens 'Stricta'), lining drives and farm tracks
      does:      blocks movement and sight at its 1 m footprint; a landmark the eye navigates by
      gameplay:  tall and thin; must not hide much ground behind it from the camera
      built:     a short trunk hidden in a dense column of foliage, widest a third of the way up, tapering to a point
      read_at_play_size: "a dark green flame"
    """
    a = Assembly(); a.note(f'cypress {h} m')
    a.add('trunk', sh.cyl((0, 0, 0), (0, 0, .8 * M), .18 * M, 'bark', seg=7), grounded=True, tag='body')   # why: the bole shows only at the foot
    prof = [(.35, .5), (.85, 1.6), (1.0, h * .3), (.85, h * .55), (.5, h * .82), (0.0, h)]
    rng = np.random.default_rng(seed); ph = rng.random(4) * 6
    def flute(p):                                                       # why: the branches grow upright in tongues, so the column is ribbed and its edge ragged, not a balloon
        t = math.atan2(p[1], p[0]); z = p[2] / M
        q = 1 + .13 * math.sin(t * 6 + .5 * z + ph[0]) + .08 * math.sin(t * 9 - .7 * z + ph[1]) + .05 * math.sin(z * 3.1 + t * 2 + ph[2])
        return np.array([p[0] * q, p[1] * q, p[2]])
    zs = np.linspace(.35, h, 26); rs = np.interp(zs, [z for _, z in prof], [r for r, _ in prof])
    a.add('column', sh.soften(sh.blob_lathe([(r * M, z * M) for r, z in zip(rs, zs)], 'foliage_dark', seg=36).warp(flute), 80), tag='body')   # why: upright branches packed tight, widest low down
    return a


def outcrop(size=4.0, seed=6):
    """BRIEF
      is:        a limestone outcrop breaking through the dry grass
      does:      blocks movement and sight; men on top shoot down past cover (elevation rules)
      gameplay:  3-5 m across, about 1.5-2 m high
      built:     bedded limestone weathered into blocky slabs with flat tops (bedding planes), smaller blocks
                 fallen at the foot
      read_at_play_size: "a pale blocky rock heap"
    """
    a = Assembly(); rng = np.random.default_rng(seed); a.note(f'limestone outcrop {size} m')
    def bed(r, z0, z1, cx, cy, k=7):
        """One bedding layer: an irregular flat-topped block, the top face drawn in where the edges weathered."""
        ang = np.sort(rng.random(k) * 2 * math.pi); rad = r * (.7 + .3 * rng.random(k))
        lo = [((cx + math.cos(t) * q) * M, (cy + math.sin(t) * q) * M, z0 * M) for t, q in zip(ang, rad)]
        hi = [((cx + math.cos(t) * q * .82) * M, (cy + math.sin(t) * q * .82) * M, z1 * M) for t, q in zip(ang, rad)]
        return sh.convex(lo + hi, 'limestone')
    beds = ((size * .5, 0, .7, 0, 0), (size * .38, .7, 1.3, size * .08, -size * .06), (size * .22, 1.3, 1.75, size * .14, -size * .1))
    for i, (r, z0, z1, cx, cy) in enumerate(beds):                       # why: limestone breaks along level bedding planes, so it weathers into stepped flat-topped slabs
        a.add(f'bed_{i}', bed(r, z0, z1, cx, cy), grounded=(i == 0), tag='body')
    for i in range(4):                                                   # why: blocks fallen off the faces lie at the foot
        t = rng.random() * 2 * math.pi; d = size * (.55 + .1 * rng.random()); r = size * (.07 + .05 * rng.random())
        a.add(f'fallen_{i}', bed(r, 0, r * 1.1, math.cos(t) * d, math.sin(t) * d, 5), grounded=True, tag='detail')
    return a


VARIANTS = {
    'stone_wall': stone_wall,
    'hedgerow':   hedgerow,
    'olive':      olive,
    'cypress':    cypress,
    'outcrop':    outcrop,
}

GREYS = {'stone_rough': (170, 170, 165), 'stone_dressed': (210, 210, 205), 'earth': (140, 132, 118),
         'bark': (95, 90, 84), 'foliage': (120, 125, 112), 'hedge_foliage': (120, 125, 112), 'field_wall': (170, 170, 165), 'foliage_olive': (160, 165, 150),
         'foliage_dark': (90, 96, 86), 'coping': (205, 203, 196), 'wall_body': (170, 170, 165), 'wall_stone_pale': (182, 182, 176), 'field_stone': (165, 165, 160), 'bank': (130, 126, 104), 'hedge_light': (138, 143, 126), 'hedge_dark': (96, 101, 90), 'olive_light': (178, 182, 168), 'olive_dark': (138, 143, 130), 'limestone': (200, 198, 190)}


if __name__ == '__main__':
    from tools.render import shot, mats, sheet
    out = sys.argv[1] if len(sys.argv) > 1 else 'scratch'; os.makedirs(out, exist_ok=True)
    G = mats((180, 180, 176), GREYS)
    keys = sys.argv[2:] or list(VARIANTS)
    close, labs, play = [], [], []
    man = sh.block(-.2 * M, .2 * M, -.15 * M, .15 * M, 0, 1.8 * M, 'opening')
    for key in keys:
        asm = VARIANTS[key]()
        print(key, 'check:', asm.check() or 'empty')
        g = asm.geometry(); lo, hi = g.bounds()
        print(f'   size {((hi[0]-lo[0])/M):.2f} x {((hi[1]-lo[1])/M):.2f} x {((hi[2]-lo[2])/M):.2f} m')
        ref = Geometry.join([g, man.move(lo[0] - .8 * M, (lo[1] + hi[1]) / 2, 0)])
        close.append(shot(ref, .6, G)); labs.append(key); play.append(shot(g, .4, G))
    sheet(close, labs, cols=5).save(f'{out}/terrain_close.png')
    sheet(play, None, cols=5, zoom=2).save(f'{out}/terrain_play.png')
    print('wrote', out)
