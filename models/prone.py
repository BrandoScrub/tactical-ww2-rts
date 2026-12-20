"""Clips for men under fire, added to every soldier who has the full trooper set (game-side, built on the engine's
Biped and trooper stances; no engine change needed).

  prone        lying on the stomach, weapon laid on the target, breathing      (pinned, or suppressed and halted)
  prone_fire   a shot or a burst from the ground
  drop         from standing to prone (the game plays it backwards to get up)
  crouch       a hunched walk, head down: how a suppressed squad moves

CoH3 shows suppression on the men: suppressed squads move hunched, pinned squads hit the dirt. The game picks these
clips in game/src/render.js (proneFig)."""
import math
import numpy as np
from artkit.figure import Clip, keyframes, cycle, merge, blend
from artkit.parts.trooper import trooper_clips, sighted, head_at
from . import infantry as I

s2 = lambda t: math.sin(2 * math.pi * t)

# Lying on the stomach, up on the elbows, legs apart and toes in the dirt. why: the pose every army taught for
# firing lying down; chest raised just enough for the sights to reach the eye.
PRONE = dict(pelvis=(-10, 0, -40), pelvis_rot=(-8, 84, 0), chest_rot=(0, -22, 0),
             foot_L=(-63, 11, 7, 80, 14), foot_R=(-61, -13, 7, 80, -14),
             knee_L=(1, .25, 0), knee_R=(1, -.25, 0), elbow_L=(0, .5, -1), elbow_R=(0, -.5, -1))
HEAD = (0, -5, 0)            # head held level in the world, eyes on the target


def _body(**over):
    b = dict(PRONE); b.update(over)
    b['head_rot'] = head_at(b['pelvis_rot'], b['chest_rot'], *HEAD)
    return b


def _aimed(u, tube, body, **k):
    """The weapon laid on the target: rifles through the sights, tubes on the shoulder."""
    if tube:
        p = I.shouldered(u, body)
        if k.get('flash') is not None: p['flash'] = np.array([float(k['flash'])])
        return p
    return sighted(u, body, **k)


def prone_clips(u, fire='auto', tube=False):
    """[prone, prone_fire, drop, crouch] for a trooper u. fire: 'auto' (looping burst) or 'bolt' (one shot, bolt
    worked). tube: a shoulder-fired rocket (no sights to look through)."""
    _, st, ex = trooper_clips(u, fire='auto')
    READY = st['ready']
    AIM = _aimed(u, tube, _body())

    # ---- prone: breathing, the head turning a little to watch
    def idle(t):
        b = _body(pelvis=(-10, 0, -40 + .35 * s2(t)), chest_rot=(0, -22 - .8 * s2(t), 0))
        b['head_rot'] = head_at(b['pelvis_rot'], b['chest_rot'], 4 * s2(t / 2), -5, 0)
        return _aimed(u, tube, b)
    prone = Clip('prone', idle, frames=4, fps=3, loop=True)

    # ---- prone_fire
    if tube:
        def shot(t):
            k = math.exp(-6 * t)
            return _aimed(u, tube, _body(pelvis=(-10 - 2.5 * k, 0, -40), chest_rot=(0, -22 - 3 * k, 0)), flash=1 if t < .2 else 0)
        pf = Clip('prone_fire', shot, frames=6, fps=12, loop=False, events={'fire': 0})
    elif fire == 'auto':
        def burst(t):
            k = math.exp(-5 * t)
            return sighted(u, _body(pelvis=(-10 - 1.2 * k, .25 * s2(2 * t), -40), chest_rot=(0, -22 - 1.5 * k, 0)),
                           recoil=2.0 * k, kick=3 * k, flash=1 if t < .3 else 0)
        pf = Clip('prone_fire', burst, frames=6, fps=20, loop=True, events={'fire': 0})
    else:
        BOLT = u.weapon.get('bolt') or (0, 0, 0)
        b0 = sighted(u, _body(), drop=2.0, roll=-18, kick=-3)
        bolt = keyframes(AIM, [
            (0.00, {}),
            (0.12, sighted(u, _body(pelvis=(-12.5, 0, -40), chest_rot=(0, -25, 0)), recoil=3.0, kick=7, flash=1)),
            (0.24, sighted(u, _body(pelvis=(-12, 0, -40), chest_rot=(0, -25, 0)), recoil=2.0, kick=9, flash=0)),
            (0.40, merge(b0, dict(grip_R=0, hand_R=u.prop_point(b0, BOLT)))),
            (0.55, dict(hand_R=u.prop_point(b0, (BOLT[0] - 6, BOLT[1], BOLT[2] + 1.5)))),
            (0.70, dict(hand_R=u.prop_point(b0, BOLT))),
            (0.85, merge(sighted(u, _body()), dict(grip_R=1))),
            (1.00, AIM)])
        pf = Clip('prone_fire', bolt, frames=9, fps=12, loop=False, events={'fire': 1})

    # ---- drop: down on one knee, hands out, onto the stomach, weapon up
    KN = merge(READY, dict(pelvis=(4, 0, -24), pelvis_rot=(0, 22, 0), chest_rot=(0, 18, 0), head_rot=(0, -20, 0),
                           foot_L=(14, 6, 0, 0, 6), foot_R=(-20, -6, 0, 72, -6), knee_L=(1, 0, .6), knee_R=(1, 0, -1.2)))
    HANDS = merge(KN, dict(pelvis=(2, 0, -38), pelvis_rot=(0, 58, 0), chest_rot=(0, 4, 0), head_rot=(0, -40, 0),
                           foot_L=(-30, 9, 0, 50, 10), foot_R=(-36, -10, 0, 72, -10), knee_L=(1, .2, 0), knee_R=(1, -.2, 0)))
    drop = Clip('drop', keyframes(READY, [(0.0, {}), (0.3, KN), (0.62, HANDS), (1.0, AIM)]), frames=6, fps=12, loop=False, drag_ok=True)

    # ---- crouch: the walk's footwork with the hips dropped, the back bent and the head tucked (a suppressed squad
    # moves at half speed, so a careful hunched walk, not a run)
    WALK = ex['walk']
    def crouch(t):
        p = dict(WALK(t))
        pe = np.asarray(p['pelvis'], float); p['pelvis'] = pe + (0, 0, -9)
        pr = np.asarray(p['pelvis_rot'], float); p['pelvis_rot'] = pr + (0, 24, 0)
        cr = np.asarray(p['chest_rot'], float); p['chest_rot'] = cr * (1, .6, 1) + (0, 8, 0)
        p['head_rot'] = np.asarray(head_at(p['pelvis_rot'], p['chest_rot'], 0, 10, 0), float)
        return p
    cr = Clip('crouch', crouch, frames=10, fps=14, loop=True, stride=ex['walk_stride'])
    return [prone, pf, drop, cr]
