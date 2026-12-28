import { expect, test } from "@playwright/test";
import * as THREE from "three";
import { OBB } from "three/addons/math/OBB.js";
import { createPouchGeometry, deformStrip } from "../../lib/pack/pouch-geometry";
import {
  COAST,
  coastHoldAt,
  openingAt,
  pullOn,
  pullSeal,
  sealRelease,
} from "../../lib/pack/opening";
import { planPutAway } from "../../lib/pack/put-away";
import { createRig, handRest } from "../../lib/pack/rig";
import { applyEntrance, finishEntrance, primeEntrance } from "../../lib/pack/entrance";
import { followTearHand } from "../../lib/pack/tear-motion";
import {
  depthOrder,
  coastPose,
  worldPerPx,
  gatherPose,
  handPose,
  isMobile,
  oneCardHand,
  openingFanPose,
  packPose,
  packUp,
  portraitCoast,
  stackPose,
  wideDealPose,
} from "../../lib/pack/layout";
import { CAMERA, CARD, EASE, PACK, TEAR, TIMING } from "../../lib/pack/tunables";

test.describe("motion continuity", () => {
  test("the strip leaves at the edge for an automatic pull and a drag", () => {
    const run = TIMING.autoTear;
    for (const edge of [0.15, 0.4, 0.79]) {
      for (const pull of [pullSeal, pullOn(0), pullOn(0.6), pullOn(1)]) {
        const crossing = sealRelease(run, edge, pull) - 2 / TEAR.handFollow;
        expect(pull(crossing / run)).toBeCloseTo(edge, 6);
      }
    }
  });

  test("the kite coasts through the aligned print at continuous speed", () => {
    expect(openingAt(0)).toBe(0);
    expect(openingAt(COAST.clear)).toBeCloseTo(0.225, 6);
    expect(openingAt(COAST.riffle)).toBeCloseTo(0.735, 6);
    expect(openingAt(COAST.duration)).toBe(1);
    const dt = 0.0001;
    for (const t of [COAST.aligned, COAST.gather]) {
      const before = (openingAt(t) - openingAt(t - dt)) / dt;
      const after = (openingAt(t + dt) - openingAt(t)) / dt;
      expect(before).toBeCloseTo(after, 3);
    }
    for (const fps of [30, 60, 120]) {
      let aligned = 0;
      for (let i = 1; i / fps < COAST.duration; i++) {
        const u = openingAt(i / fps);
        if (u >= 0.5 && u <= 0.58) aligned++;
        expect(u).toBeGreaterThan(openingAt((i - 1) / fps));
      }
      expect(aligned / fps).toBeGreaterThanOrEqual(0.4);
    }
  });

  test("a grip survives a missed sky frame without rewinding a late press", () => {
    expect(coastHoldAt(0, COAST.aligned)).toBeNull();
    expect(coastHoldAt(COAST.aligned, COAST.gather + 0.01)).toBe(COAST.hold);
    const late = COAST.gather - 0.01;
    expect(coastHoldAt(late, COAST.gather + 0.1)).toBe(late);
    expect(coastHoldAt(COAST.gather + 0.01, COAST.duration)).toBeNull();
  });

  test("the fan closes face up and keeps its stacking order as the pouch catches it", () => {
    for (const vp of [
      { width: 375, height: 812 },
      { width: 1280, height: 800 },
    ]) {
      const pack = packPose(vp);
      const from = Array.from({ length: 5 }, (_, i) => handPose(vp, i, 1.75));
      const order = depthOrder(from, pack);
      const rig = createRig(5);
      const close = planPutAway(rig, vp, from);
      close.begin();
      for (const [i, card] of rig.cards.entries()) {
        expect(card.x).toBeCloseTo(from[i].x);
        expect(card.y).toBeCloseTo(from[i].y);
      }
      for (let frame = 1; frame < close.marks.landed * 60; frame++) {
        close.apply(frame / 60);
        expect(rig.transfer).toBe(0);
        expect(depthOrder(rig.cards, pack)).toEqual(order);
      }
      close.apply(close.marks.landed);
      expect(rig.withdraw).toBe(0);
      for (const [i, card] of rig.cards.entries()) {
        const home = stackPose(order[i], pack);
        for (const key of Object.keys(home) as (keyof typeof home)[]) {
          expect(card[key]).toBeCloseTo(home[key], 6);
        }
      }
    }
  });

  test("a ribbon column crossing the tear front has no positional jump", () => {
    const geo = createPouchGeometry();
    try {
      const state = { progress: 0, hand: handRest(), mouth: 0, recoil: 0, edge: 0 };
      for (const progress of [1 / 84, 17 / 84, 37 / 84, 63 / 84, 83 / 84]) {
        state.progress = progress - 1e-6;
        deformStrip(geo.strip, state);
        const before = Float32Array.from(geo.strip.geo.attributes.position.array);
        state.progress = progress + 1e-6;
        deformStrip(geo.strip, state);
        const after = geo.strip.geo.attributes.position.array;
        let jump = 0;
        for (let i = 0; i < before.length; i++)
          jump = Math.max(jump, Math.abs(after[i] - before[i]));
        // Two millionths of travel must not jump a visible fraction of a millimetre.
        expect(jump, `tear front at ${progress}`).toBeLessThan(0.002);
      }
    } finally {
      geo.dispose();
    }
  });

  test("hand response carries velocity and agrees at 60 and 120 Hz", () => {
    const run = (hz: number) => {
      const hand = { x: 0, y: 0, z: 0 };
      const velocity = { x: 0, y: 0, z: 0 };
      const target = { x: 3, y: 1, z: 0.5 };
      for (let i = 0; i < hz / 12; i++)
        followTearHand(hand, velocity, target, 1 / hz, TEAR.handFollow);
      return { hand, velocity };
    };
    const a = run(60);
    const b = run(120);
    expect(a.hand.x).toBeCloseTo(b.hand.x, 6);
    expect(a.velocity.x).toBeCloseTo(b.velocity.x, 6);
    expect(a.hand.x).toBeLessThan(3);
    const before = a.hand.x;
    followTearHand(a.hand, a.velocity, { x: -3, y: 0, z: 0 }, 1e-6, TEAR.handFollow);
    expect(a.hand.x).toBeGreaterThan(before);
    expect(a.hand.x - before).toBeLessThan(0.001);
    expect(a.velocity.x).toBeGreaterThan(0);
  });

  test("card moves respond immediately, build speed and land without reversing", () => {
    for (const [ease, duration] of [
      [EASE.travel, TIMING.pickup],
      [EASE.travel, TIMING.putBack],
      [EASE.flip, TIMING.flip],
    ] as const) {
      const frame = 1 / (30 * duration);
      const first = ease(frame);
      expect(ease(0)).toBe(0);
      expect(first).toBeGreaterThan(0);
      expect(first).toBeLessThan(0.15);
      expect(ease(2 * frame) - first).toBeGreaterThan(first);
      for (let i = 1; i <= 60; i++) expect(ease(i / 60)).toBeGreaterThan(ease((i - 1) / 60));
      expect(ease(1)).toBe(1);
      expect(1 - ease(1 - frame)).toBeLessThan(first);
    }
    // The wide hand must still be below the returning card when the
    // stacking order changes, or a neighbour pops in front of the print.
    const contact = TIMING.putBackContact;
    expect(EASE.travel(contact)).toBeGreaterThan(0.8);
    expect(EASE.rejoin((contact * TIMING.putBack) / TIMING.rejoin.pointer)).toBeLessThan(0.4);
    expect(EASE.rejoin(0)).toBe(0);
    expect(EASE.rejoin(1)).toBe(1);

    // Keep both faces readable for comparable portions of the turn.
    expect(EASE.flip(0.4)).toBeLessThan(0.5);
    expect(EASE.flip(0.55)).toBeGreaterThan(0.5);
  });

  test("the opening fits the frame and the wide deal spreads continuously into the hand", () => {
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 320, height: 568 },
      { width: 844, height: 390 },
    ]) {
      const pack = packPose(vp);
      const up = packUp(pack);
      const hand = Array.from({ length: 5 }, (_, i) => handPose(vp, i, 2));
      const slots = depthOrder(hand, pack);
      const stack = slots.map((slot) => {
        const p = stackPose(slot, pack);
        for (const axis of ["x", "y", "z"] as const) p[axis] += up[axis] * TIMING.liftOut * pack.s;
        return p;
      });
      const mobile = oneCardHand(vp);
      const fan = mobile ? slots.map((slot, i) => openingFanPose(vp, i, slot)) : hand;
      let lastSpan = 0;
      const camera = new THREE.PerspectiveCamera(CAMERA.fov, vp.width / vp.height, 1, 120);
      camera.position.z = CAMERA.distance;
      camera.updateMatrixWorld();
      let extent = 0;
      for (let frame = 0; frame <= 20; frame++) {
        const u = frame / 20;
        const poses = stack.map((p, i) =>
          mobile ? gatherPose(p, fan[i], pack, u, u, 0) : wideDealPose(p, fan[i], pack, i, u),
        );
        expect(depthOrder(poses, pack)).toEqual(slots);
        if (!mobile) {
          const span = poses[4].x - poses[0].x;
          expect(span).toBeGreaterThan(lastSpan);
          lastSpan = span;
          if (u === 1) {
            poses.forEach((pose, i) => {
              for (const key of Object.keys(pose) as (keyof typeof pose)[])
                expect(pose[key]).toBeCloseTo(hand[i][key], 8);
            });
          }
        }
        for (const p of poses) {
          const turn = new THREE.Euler(p.rx, p.ry, p.rz);
          for (const x of [-1, 1])
            for (const y of [-1, 1]) {
              const corner = new THREE.Vector3((x * CARD.width) / 2, (y * CARD.height) / 2, 0)
                .multiplyScalar(p.s)
                .applyEuler(turn)
                .add(new THREE.Vector3(p.x, p.y, p.z))
                .project(camera);
              extent = Math.max(extent, Math.abs(corner.x), Math.abs(corner.y));
            }
        }
      }
      expect(extent, `${vp.width}×${vp.height}: outermost corner`).toBeLessThan(1);
    }
  });

  test("the first frame contains the whole pack and the camera hands over without a jump", () => {
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 412, height: 839 },
      { width: 320, height: 568 },
      { width: 844, height: 390 },
    ]) {
      const rig = createRig(5);
      primeEntrance(rig, vp);
      const camera = new THREE.PerspectiveCamera(CAMERA.fov, vp.width / vp.height, 1, 120);
      const c = rig.camera;
      camera.position.set(c.x, c.y, c.z);
      camera.lookAt(c.tx, c.ty, c.tz);
      camera.updateMatrixWorld();
      const p = rig.pack;
      const rotation = new THREE.Euler(p.rx, p.ry, p.rz);
      const normal = new THREE.Vector3(0, 0, 1).applyEuler(rotation);
      const sight = camera.position
        .clone()
        .sub(new THREE.Vector3(p.x, p.y, p.z))
        .normalize();
      // The first image shows the pack at three quarters (2026-11-13): about
      // 53 degrees off its face on a desktop, 46 on a phone. The face reads,
      // turned; never the edge-on sliver it replaced.
      expect(normal.dot(sight)).toBeGreaterThan(0.5);
      expect(normal.dot(sight)).toBeLessThan(0.75);
      for (const x of [-PACK.width * 0.525, PACK.width * 0.525]) {
        for (const y of [-PACK.height / 2, PACK.height / 2]) {
          for (const z of [-0.6, 0.6]) {
            const point = new THREE.Vector3(x, y, z)
              .multiplyScalar(p.s)
              .applyEuler(rotation)
              .add(new THREE.Vector3(p.x, p.y, p.z))
              .project(camera);
            expect(Math.abs(point.x), `${vp.width} wide: pack edge`).toBeLessThan(0.9);
            expect(Math.abs(point.y), `${vp.height} high: pack edge`).toBeLessThan(0.9);
          }
        }
      }
      Object.assign(rig.entrance, { d: 1, u: 1, w: 1, g: 1 });
      applyEntrance(rig, vp);
      const last = { ...rig.camera };
      const pack = { ...rig.pack };
      const graze = { ...rig.graze };
      finishEntrance(rig, vp);
      // Reveal to the approved resting angle, which is intentionally not face-on.
      expect(rig.pack).toEqual(packPose(vp));
      for (const key of Object.keys(last) as (keyof typeof last)[])
        expect(rig.camera[key]).toBeCloseTo(last[key], 10);
      expect(rig.pack).toEqual(pack);
      for (const key of Object.keys(graze) as (keyof typeof graze)[])
        expect(rig.graze[key]).toBeCloseTo(graze[key], 10);
    }
  });
});

test.describe("the coast folded into the print", () => {
  for (const [width, height] of [
    [320, 568],
    [375, 812],
    [568, 320],
    [768, 1024],
    [844, 390],
    [1280, 800],
    [1920, 1080],
  ]) {
    const vp = { width, height };
    const pack = packPose(vp);
    const hand = Array.from({ length: 5 }, (_, i) => handPose(vp, i, 2));
    const at = (t: number) => hand.map((p, i) => coastPose(vp, pack, i, t, p));

    test(`${width}px pulls one stack through the mouth and lands in the hand`, () => {
      const folded = at(0);
      const up = packUp(pack);
      for (const u of [0.03, 0.11, 0.21]) {
        for (const [i, p] of at(u).entries()) {
          const offset = new THREE.Vector3(p.x - folded[i].x, p.y - folded[i].y, p.z - folded[i].z);
          const axis = new THREE.Vector3(up.x, up.y, up.z);
          expect(offset.dot(axis)).toBeGreaterThan(0);
          expect(offset.cross(axis).length()).toBeCloseTo(0, 6);
          expect(p.s).toBeCloseTo(folded[i].s, 6);
          expect(p.ry).toBeCloseTo(Math.PI + pack.ry, 6);
          if (i !== 2) expect(p.z).toBeLessThan(at(u)[2].z);
        }
      }
      for (const [i, p] of at(1).entries()) {
        for (const key of Object.keys(p) as (keyof typeof p)[]) {
          expect(p[key]).toBeCloseTo(hand[i][key], 6);
        }
      }
    });

    test(`${width}px turns each sheet clear of its neighbours`, () => {
      // A crossing can last less than one refresh. Sample the actual opening
      // clock, including the acceleration out of the hold, at 4 ms intervals.
      for (let ms = 0; ms < TIMING.coast.deal * 1000; ms += 4) {
        const cards = at(openingAt(COAST.gather + ms / 1000));
        const stock = cards.map(({ x, y, z, rx, ry, rz, s }) => {
          const rotation = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
          return new OBB(
            new THREE.Vector3(x, y, z),
            new THREE.Vector3(CARD.width, CARD.height, CARD.thickness).multiplyScalar(s / 2),
            new THREE.Matrix3().setFromMatrix4(rotation),
          );
        });
        for (let i = 0; i < cards.length; i++) {
          for (let j = i + 1; j < cards.length; j++) {
            // Once both sheets are face up, the hand deliberately packs
            // the slightly exaggerated edge meshes closer than their thickness.
            if (cards[i].ry === 0 && cards[j].ry === 0) continue;
            if (stock[i].intersectsOBB(stock[j])) {
              throw new Error(`Cards ${i + 1} and ${j + 1} crossed ${ms} ms into the deal`);
            }
          }
        }
      }
    });

    test(`${width}px frames the complete print and keeps stock behind the turn`, () => {
      const screenWidth = width * worldPerPx(vp);
      const screenHeight = height * worldPerPx(vp);
      for (const u of [0.51, 0.54, 0.58]) {
        const open = at(u);
        const w = open[2].s * CARD.width;
        const h = open[2].s * CARD.height;
        for (const [i, p] of open.entries()) {
          expect(p.ry).toBeCloseTo(Math.PI, 6);
          const perspective = 1 - p.z / CAMERA.distance;
          expect(Math.abs(p.x) + w / 2).toBeLessThan((screenWidth * perspective) / 2);
          expect(Math.abs(p.y) + h / 2).toBeLessThan((screenHeight * perspective) / 2);
          if (width < height) {
            if (i === 2) continue;
            expect(p.z).toBeLessThan(open[2].z);
            expect(Math.abs(p.x)).toBeGreaterThan(w / 2);
            expect(Math.abs(p.y - open[2].y)).toBeGreaterThan(h / 2);
            expect(h * 2).toBeGreaterThan(screenHeight * 0.53);
          } else {
            expect(p.y).toBeCloseTo(open[2].y, 6);
            expect(p.x).toBeCloseTo((i - 2) * (w + 1.6 * worldPerPx(vp)), 6);
          }
        }
      }
      // A ribbon of edge-on cards used to expose the empty stage.
      for (let frame = 60; frame <= 98; frame++) {
        const faces = at(frame / 100).filter((card) => Math.abs(Math.cos(card.ry)) >= 0.8);
        expect(faces.length).toBeGreaterThanOrEqual(1);
      }
      // As the kite turns edge-on, the face-up cards carry the picture.
      for (let frame = 58; frame < 100; frame++) {
        const cards = at(frame / 100);
        if (Math.abs(Math.cos(cards[2].ry)) < 0.5) {
          expect(cards.filter((card) => Math.cos(card.ry) > 0.8)).toHaveLength(4);
        }
        // On wide screens the end cards used to collapse into the middle
        // before dealing back out. Keep their centres two widths apart.
        if (!isMobile(vp) && !portraitCoast(vp)) {
          expect(cards[4].x - cards[0].x).toBeGreaterThan(2 * cards[0].s * CARD.width);
        }
      }
    });
  }
});
