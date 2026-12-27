import * as T from 'three';
import type { ObjectSpec, ObjectState, Vec3 } from '../project';
import { add, ball, box, cyl, layRod, leafShape, mat, plane, rod, softBox, v, vec, woodMat } from './shapes';

export interface Built {
  group: T.Group;
  /** Runs whenever the object changes: doors swing, arms reach, lamps switch on. */
  update?: (s: ObjectState, dark: number) => void;
  /** Lamps and panels. Kept apart so they can fade in after the object lands. */
  lights?: T.Light[];
}
export interface Kit {
  picture: (file: string) => T.Texture | null;
  /** The object's place in the room, for things that have to aim. */
  world: (s: ObjectSpec) => T.Vector3;
}
type Kind = (g: T.Group, o: ObjectSpec, kit: Kit) => Omit<Built, 'group'> | void;

const black = () => mat('#17171a', { roughness: 0.5 });
const white = () => mat('#f1eee8');
const steel = () => mat('#b9bcc0', { metalness: 0.6, roughness: 0.35 });
const glow = (color: string) => new T.MeshBasicMaterial({ color });

function tripod(g: T.Object3D, h: number, spread = 0.9, m: T.Material = black()) {
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.5;
    rod(g, v(Math.cos(a) * spread, 0, Math.sin(a) * spread), v(0, Math.min(2.2, h * 0.5), 0), 0.04, m);
  }
  rod(g, v(0, 0.7, 0), v(0, h, 0), 0.045, m);
}

/** A head that sits on a stand and keeps looking at the same point in the room, wherever the stand moves. */
function aimed(g: T.Group, o: ObjectSpec, h: number) {
  const head = new T.Group();
  head.position.y = h;
  g.add(head);
  const target = vec(o.aim ?? [0, h, 0]);
  const point = (s: ObjectState) => {
    const local = target
      .clone()
      .sub(vec(s.at))
      .applyAxisAngle(v(0, 1, 0), (-s.turn * Math.PI) / 180);
    head.quaternion.setFromRotationMatrix(new T.Matrix4().lookAt(local, head.position, v(0, 1, 0)));
    return local;
  };
  return { head, point };
}

const chairLegs = (g: T.Object3D, m: T.Material, seat = 1.45, r = 0.6) => {
  for (let i = 0; i < 4; i++) {
    const a = i * 1.571 + 0.785;
    rod(g, v(Math.cos(a) * r * 1.15, 0, Math.sin(a) * r * 1.15), v(Math.cos(a) * r, seat, Math.sin(a) * r), 0.05, m);
  }
};

function practical(g: T.Group, o: ObjectSpec, h: number, color: string, power: number) {
  const light = new T.PointLight(o.color ?? color, 0, 9);
  light.position.y = h;
  g.add(light);
  return {
    lights: [light],
    update: (s: ObjectState) => {
      light.intensity = power * s.power;
    },
  };
}

export const KINDS: Record<string, Kind> = {
  block(g, o) {
    const [w, d] = o.size!;
    const h = o.height!;
    box(g, w, h, d, mat(o.color ?? '#202025'), 0, h / 2, 0);
    if (typeof o.front === 'string') box(g, w * 0.93, h * 0.88, 0.03, mat(o.front), 0, h / 2, d / 2);
  },
  standingDesk(g, o) {
    const [w, d] = o.size!;
    const h = o.height!;
    box(g, w, 0.16, d, woodMat('#945138', '#642f21', 4), 0, h, 0);
    for (const x of [-w * 0.4, w * 0.4]) {
      box(g, 0.24, h, 0.24, black(), x, h / 2, 0);
      box(g, 0.3, 0.12, d, black(), x, 0.07, 0);
    }
  },
  swivel(g, o) {
    const fabric = mat(o.color!);
    const r = o.size![0] / 2;
    cyl(g, 0.16, 0.16, 1.2, black(), 0, 0.6, 0);
    cyl(g, r * 0.65, r * 0.65, 0.16, black(), 0, 0.08, 0);
    cyl(g, r, r, o.barrel ? 1.15 : 0.22, fabric, 0, o.barrel ? 0.93 : 1.38, 0);
    if (o.barrel) {
      const arc = new T.CylinderGeometry(r, r, 1.36, 36, 1, true, 1.18, 3.92);
      fabric.side = T.DoubleSide;
      add(g, arc, fabric, 0, 2, 0);
    } else {
      softBox(g, 1.85, 1.65, 0.22, 0.1, fabric, 0, 2.2, -0.9);
      for (const x of [-0.92, 0.92]) box(g, 0.13, 0.15, 1.4, black(), x, 2, 0);
    }
  },
  bed(g, o) {
    const [w, d] = o.size!;
    const grey = mat('#44424a');
    softBox(g, w, 1.7, d, 0.16, grey, 0, 0.9, 0);
    for (let i = 0; i < 6; i++) softBox(g, w / 6 - 0.09, 3.5, 0.25, 0.08, grey, ((i - 2.5) * w) / 6, 1.8, 0.15 - d / 2);
    for (const x of [-1.18, 1.18]) softBox(g, 2.12, 0.4, 1.3, 0.24, mat('#686771'), x, 2, 1.1 - d / 2);
  },
  sectional(g, o) {
    const [w, d] = o.size!;
    const grey = mat('#343439');
    for (let i = 0; i < 5; i++) {
      const z = ((i - 2) * d) / 5;
      softBox(g, w - 0.1, 1.38, d / 5 - 0.1, 0.16, grey, 0, 0.75, z);
      softBox(g, 0.75, 1.7, d / 5 - 0.1, 0.16, grey, 0.45 - w / 2, 2, z);
    }
    softBox(g, 1.45, 1.38, 2, 0.15, grey, w / 2 + .76, 0.75, 1 - d / 2);
    softBox(g, w + 1.5, 1.6, 0.6, 0.16, grey, .75, 2, 0.4 - d / 2);
  },
  roundTable(g, o) {
    const [w, d] = o.size!;
    cyl(g, w / 2, w * 0.46, o.height!, black(), 0, o.height! / 2, 0).scale.z = d / w;
  },
  shelf(g, o) {
    const [w, d] = o.size!;
    const h = o.height!;
    const frame = o.books ? white() : black();
    for (const x of [-1, 1]) for (const z of [-1, 1]) box(g, 0.07, h, 0.07, frame, (x * w) / 2, h / 2, (z * d) / 2);
    for (let i = 0; i <= 5; i++) {
      const y = 0.1 + (i * (h - 0.1)) / 5;
      box(g, w, 0.08, d, o.books ? frame : mat('#52392e'), 0, y, 0);
      if (o.books && i < 5)
        for (let j = 0; j < 7; j++) box(g, 0.15, 0.78, 0.8, mat(['#663333', '#35384c', '#b3a181'][j % 3]), (j - 3) * 0.2, y + 0.43, 0);
    }
    if (o.books) {
      const bronze = mat('#805033', { metalness: 0.5 });
      ball(g, 0.46, bronze, 0, h + 0.5, 0, 1, 1.2, 1);
      box(g, 0.14, 0.32, 0.92, bronze, 0, h + 1.1, 0);
    } else box(g, w, 0.77, d, mat('#39281e'), 0, 0.55, 0);
  },
  bulbs(g, o) {
    for (const y of [2.8, 3.94]) {
      cyl(g, 0.17, 0.17, 0.24, black(), 0, y - 0.21, 0);
      ball(g, 0.14, glow('#ffce74'), 0, y, 0);
    }
    return practical(g, o, 3.4, '#ff9636', 6);
  },
  marker(g) {
    cyl(g, 0.38, 0.38, 0.05, mat('#efbb42'), 0, 0.03, 0);
  },
  slats(g, o) {
    const [w, h] = o.size ?? [6, 8];
    box(g, w, h, 0.08, black(), 0, h / 2, 0);
    const oak = mat('#b28c68');
    for (let x = 0.09; x < w; x += 0.19) box(g, 0.13, h, 0.09, oak, x - w / 2, h / 2, 0.08);
    if (o.trim) box(g, w, 0.09, 0.05, black(), 0, 2.5, 0.15);
  },
  triangles(g, o) {
    const [w, h] = o.size ?? [5, 8];
    const satin = mat('#23232a', { roughness: 0.36, flatShading: true });
    box(g, w, h, 0.06, o.gaps ? white() : black(), 0, h / 2, 0);
    const tile = new T.ConeGeometry(0.35, 0.24, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2);
    for (let y = 0.25; y < h; y += 0.5) for (let x = 0.25; x < w; x += 0.5) add(g, tile, satin, x - w / 2, y, 0.14);
  },
  curtains(g, o) {
    const [w, h] = o.size ?? [9, 8];
    const cloth = mat('#15151a');
    box(g, w, h, 0.05, cloth, 0, h / 2, 0);
    for (let x = 0.15; x < w; x += 0.3) cyl(g, 0.16, 0.19, h, cloth, x - w / 2, h / 2, 0, 12);
    rod(g, v(-w / 2, h, 0), v(w / 2, h, 0), 0.04, black());
  },
  whiteboard(g) {
    box(g, 6, 3.8, 0.14, white(), 0, 3.6, 0);
    for (const x of [-3, 3]) {
      box(g, 0.08, 5.6, 0.1, steel(), x, 2.9, 0);
      box(g, 0.1, 0.12, 1.6, black(), x, 0.13, 0);
    }
  },
  screen(g) {
    for (const x of [-1, 0, 1]) box(g, 1.6, 6, 0.1, black(), x * 1.54, 3, 0).rotation.y = x === 0 ? 0.28 : -0.28;
  },
  palm(g, o) {
    cyl(g, 0.48, 0.36, 0.8, black(), 0, 0.4, 0);
    cyl(g, 0.08, 0.13, 5, mat('#74533c'), 0, 2.6, 0);
    if (o.lights) for (let i = 0; i < 24; i++) ball(g, 0.025, glow('#f1c982'), 0.13 * Math.cos(i), 1 + i * 0.15, 0.13 * Math.sin(i));
    for (let n = 0; n < 19; n++) {
      const frond = new T.Group();
      frond.rotation.y = n * 2.4;
      g.add(frond);
      const leaf = mat(n % 2 ? '#405c26' : '#263f21');
      for (let j = 0; j < 7; j++) {
        const t = j / 6;
        ball(frond, 0.14, leaf, t * 1.5, 5 + Math.sin(t * 3) * 0.35 - t * t * (n % 4) * 0.36, 0, 1.75, 0.33, 1.2).rotation.z =
          0.6 - t * (1 + (n % 4) * 0.4);
      }
    }
  },
  sideTable(g) {
    for (const y of [0.25, 2.5]) box(g, 1.6, 0.12, 1.4, black(), 0, y, 0);
    for (const x of [-0.74, 0.74]) for (const z of [-0.64, 0.64]) box(g, 0.09, 2.5, 0.09, black(), x, 1.25, z);
  },
  counter(g, o) {
    const wood = mat(o.color ?? '#372624');
    box(g, 5, 0.16, 2.3, wood, 0, 2.9, 0);
    for (const x of [-2.36, 2.36, 1.12]) box(g, 0.14, 2.85, 2.2, wood, x, 1.42, 0);
    for (const y of [0.14, 1.5]) box(g, 1.2, 0.1, 2.2, wood, 1.74, y, 0);
  },
  deskMic(g) {
    cyl(g, 0.29, 0.29, 0.05, black(), 0, 0.03, 0);
    cyl(g, 0.028, 0.028, 0.8, black(), 0, 0.42, 0);
    cyl(g, 0.12, 0.12, 0.53, black(), 0, 0.88, 0).rotation.x = 1.2;
  },
  windowGrid(g, o) {
    const w = o.size![0], h = o.height!, pane = h - 1.5;
    const frame = black(), film = glow('#bbbbbb'), lit = new T.Color('#74e6e5');
    box(g, w, pane, 0.04, film, 0, h - pane / 2, 0);
    for (let i = 0; i <= 4; i++) {
      box(g, 0.07, pane, 0.1, frame, w * (i / 4 - 0.5), h - pane / 2, 0);
      box(g, w, 0.07, 0.1, frame, 0, h - pane * i / 4, 0);
    }
    tripod(g, 1.5, 0.54);
    return { update: (s) => { film.color.set('#626467').lerp(lit, s.power); } };
  },
  muslin(g, o) {
    const front = new T.Group();
    g.add(front);
    front.quaternion.setFromRotationMatrix(new T.Matrix4().lookAt(vec(o.aim!), vec(o.at!), v(0, 1, 0)));
    cyl(front, 1.39, 1.39, 0.04, white(), 0, 0, 0.07, 24).rotation.x = Math.PI / 2;
  },
  softbox(g, o) {
    const h = o.height ?? 6.5;
    tripod(g, h, 1, steel());
    const { head, point } = aimed(g, o, h);
    cyl(head, 1.42, 0.35, 1.22, black(), 0, 0, -0.63, 16).rotation.x = Math.PI / 2;
    cyl(head, 1.38, 1.38, 0.04, glow('#fff4db'), 0, 0, 0, 16).rotation.x = Math.PI / 2;
    const key = new T.SpotLight(o.color ?? '#ffe8cc', 0, 20, 0.88, 0.85);
    key.position.y = h;
    g.add(key, key.target);
    return {
      lights: [key],
      update(s) {
        key.target.position.copy(point(s));
        key.intensity = 95 * s.power;
      },
    };
  },
  lantern(g, o) {
    const h = o.height ?? 6;
    tripod(g, h);
    ball(g, 0.86, glow('#fffefa'), 0, h, 0);
    return practical(g, o, h, '#fffefa', 30);
  },
  tube(g, o) {
    cyl(g, 0.065, 0.065, 4, glow(o.color ?? '#63bbff'), 0, 3.5, 0);
    tripod(g, 1.5, 0.45);
    return practical(g, o, 3.5, '#005aff', 12);
  },
  drum(g, o) {
    if (o.ceramic) ball(g, 0.34, mat('#939294'), 0, 0.54, 0, 1, 1.48, 1);
    cyl(g, 0.34, 0.34, 0.09, black(), 0, 0.05, 0);
    cyl(g, 0.04, 0.04, 1.3, steel(), 0, 0.69, 0);
    cyl(g, 0.56, 0.63, 1.04, glow('#ffd296'), 0, 1.4, 0);
    return practical(g, o, 1.4, '#ff932e', 14);
  },

  /* ---------- soft things and walls ---------- */
  rug(g, o, kit) {
    const [w, d] = o.size!;
    const t = o.picture ? kit.picture(o.picture) : null;
    if (t) {
      t.wrapS = t.wrapT = T.MirroredRepeatWrapping;
      t.repeat.set(1.5, 1.5);
    }
    plane(g, w, d, mat(t ? '#ffffff' : (o.color ?? '#cccccc'), { map: t, roughness: 1 }), 0, 0.02, 0, 0, -Math.PI / 2);
  },
  hide(g) {
    const s = new T.Shape();
    const pts: [number, number][] = [
      [-1.2, -2.6],
      [-0.7, -2.1],
      [0, -2.5],
      [0.8, -2.1],
      [1.4, -2.7],
      [1.7, -1.9],
      [1.3, -0.9],
      [1.5, 0.2],
      [1.3, 1.2],
      [1.9, 2.1],
      [1.2, 2.5],
      [0.6, 2.1],
      [0, 2.6],
      [-0.7, 2.2],
      [-1.5, 2.5],
      [-1.7, 1.7],
      [-1.3, 0.8],
      [-1.5, -0.3],
      [-1.2, -1.2],
      [-1.8, -2],
    ];
    s.moveTo(...pts[0]);
    s.splineThru([...pts.slice(1), pts[0]].map((p) => new T.Vector2(...p)));
    const lay = (k: number, y: number, m: T.Material) => {
      const f = add(g, new T.ShapeGeometry(s, 6), m, 0, y, 0, false);
      f.rotation.x = -Math.PI / 2;
      f.scale.setScalar(k);
    };
    lay(1, 0.03, mat('#e8e0d4', { roughness: 1 }));
    lay(0.86, 0.045, mat('#5b3427', { roughness: 1 }));
  },
  fleece(g) {
    const m = mat('#ece6d8', { roughness: 1 });
    for (const [x, z, r] of [
      [0, 0, 1.3],
      [0.7, 0.9, 0.9],
      [-0.7, 0.9, 0.9],
      [0.6, -1, 0.9],
      [-0.6, -1, 0.85],
    ])
      ball(g, r, m, x, 0.03, z, 1, 0.09, 1);
  },
  sofa(g, o) {
    const m = mat(o.color ?? '#a07a1c', { roughness: 0.7 });
    softBox(g, 3, 1, 6.6, 0.2, m, 0, 0.85, 0);
    softBox(g, 0.8, 1.5, 6.6, 0.2, m, -1.15, 1.9, 0);
    softBox(g, 3, 0.9, 0.6, 0.2, m, 0, 1.5, -3.1);
    softBox(g, 3, 0.9, 0.6, 0.2, m, 0, 1.5, 3.1);
    [
      ['#1f2c3b', -0.7],
      ['#d8d0c0', 1.3],
      ['#5d5a26', 2.3],
      ['#c7564e', -2.3],
    ].forEach(([c, z], i) => {
      const p = softBox(g, 1.5, 0.45, 1.5, 0.3, mat(c as string), -0.4, 2.1, z as number);
      p.rotation.z = -1.1;
      p.rotation.y = 0.12 * (i - 1);
    });
  },
  picture(g, o, kit) {
    const [w, h] = o.size!;
    box(g, w + 0.08, h + 0.08, 0.1, mat('#c8ad72', { metalness: 0.3, roughness: 0.4 }));
    plane(g, w, h, mat('#ffffff', { map: kit.picture(o.picture!), roughness: 0.5 }), 0, 0, 0.06);
  },
  'round-mirror'(g) {
    const rim = cyl(g, 1.2, 1.2, 0.1, mat('#8a7a5e', { metalness: 0.5 }), 0, 0, 0, 40);
    const glass = cyl(g, 1.08, 1.08, 0.12, mat('#9fb0b3', { metalness: 0.05, roughness: 0.15 }), 0, 0, 0.02, 40);
    rim.rotation.x = glass.rotation.x = Math.PI / 2;
  },
  'french-doors'(g, o) {
    const width = o.size![0];
    const leaf = (l: number) => {
      const d = new T.Group();
      const m = white();
      for (const x of [0.12, l - 0.12]) box(d, 0.24, 6.8, 0.12, m, x, 3.4, 0);
      box(d, l, 0.8, 0.12, m, l / 2, 0.4, 0);
      box(d, l, 0.28, 0.12, m, l / 2, 6.7, 0);
      for (let i = 1; i < 3; i++) box(d, 0.07, 6, 0.08, m, (l * i) / 3, 3.6, 0);
      for (let i = 1; i < 5; i++) box(d, l, 0.07, 0.08, m, l / 2, 0.8 + i * 1.15, 0);
      plane(d, l, 5.9, mat('#cfe0e6', { transparent: true, opacity: 0.14, side: T.DoubleSide }), l / 2, 3.6, 0.01).castShadow = false;
      g.add(d);
      return d;
    };
    const a = leaf(width / 2);
    const b = leaf(width / 2);
    a.position.x = -width / 2;
    b.position.x = width / 2;
    return {
      update: (s) => {
        a.rotation.y = -s.open * 1.9;
        b.rotation.y = Math.PI + s.open * 1.9;
      },
    };
  },

  /* ---------- living room ---------- */
  'floor-lamp'(g) {
    const leg = mat('#6b3d1f');
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + 0.4;
      rod(g, v(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95), v(0, 4.2, 0), 0.05, leg);
    }
    const shade = new T.MeshStandardMaterial({ color: '#efe2c8', emissive: '#ffb45e', side: T.DoubleSide });
    add(g, new T.CylinderGeometry(0.72, 0.78, 1.05, 36, 1, true), shade, 0, 4.75, 0, false);
    const light = new T.PointLight('#ffa24d', 0, 0, 2);
    light.position.y = 4.9;
    g.add(light);
    return {
      lights: [light],
      update: (s, dark) => {
        light.intensity = s.power * (16 - 7.5 * dark);
        shade.emissiveIntensity = s.power * (0.55 + 0.5 * dark);
      },
    };
  },
  'big-plant'(g) {
    ball(g, 0.8, mat('#e9e5de'), 0, 0.95, 0, 1, 0.85, 1);
    const leaf = leafShape(0.55, 2);
    const m = mat('#2c5230', { side: T.DoubleSide, roughness: 0.5 });
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4;
      const r = 0.35 + 0.05 * i;
      const e = v(Math.cos(a) * r, 1.9 + i * 0.28, Math.sin(a) * r);
      rod(g, v(0, 1.4, 0), e, 0.03, m);
      const l = add(g, leaf, m, e.x, e.y, e.z);
      l.rotation.order = 'YXZ';
      l.rotation.set(0.9 - 0.05 * i, -a + 1.57, 0);
    }
  },
  basket(g) {
    cyl(g, 0.8, 0.65, 1.3, mat('#3a2618'), 0, 0.65, 0);
    ball(g, 0.9, mat('#b7a48f'), 0, 1.5, 0, 1, 0.5, 1);
  },
  ottoman(g) {
    cyl(g, 1.15, 1.15, 1.25, mat('#ddd4c7'), 0, 0.65, 0, 40);
    cyl(g, 0.95, 0.95, 0.16, mat('#4a1f17'), 0, 1.36, 0, 8);
  },
  'hay-box'(g) {
    box(g, 2.3, 0.55, 1.1, mat('#dfe3e6'), 0, 0.3, 0);
    box(g, 2.1, 0.1, 0.95, mat('#97894a'), 0, 0.6, 0);
  },
  'glass-table'(g) {
    cyl(g, 1.5, 1.5, 0.05, mat('#bcd3cf', { transparent: true, opacity: 0.45, roughness: 0.1 }), 0, 1.55, 0, 40);
    cyl(g, 0.5, 0.5, 1.5, mat('#aeb0ae'), 0, 0.75, 0);
  },
  tunnel(g, o) {
    const t = add(g, new T.TorusGeometry(1.3, 0.52, 16, 30, 2.6), mat(o.color ?? '#a39a9b'), 0, 0.5, 0);
    t.rotation.set(-Math.PI / 2, 0, 3.4);
  },
  'play-tube'(g) {
    const t = cyl(g, 0.45, 0.45, 3.4, mat('#eceae6', { side: T.DoubleSide }), 0, 0.46, 0, 24);
    t.rotation.x = Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const r = add(g, new T.TorusGeometry(0.46, 0.025, 8, 28), mat('#cfccc6'), 0, 0.46, -1.65 + i * 0.66);
      r.castShadow = false;
    }
  },
  backpack: (g) => void softBox(g, 1.1, 1.8, 0.8, 0.25, black(), 0, 0.95, 0),
  armchair(g, o) {
    const c = o.color ?? '#6f8791';
    softBox(g, 2.4, 1.1, 2.3, 0.6, mat(c), 0, 0.75, 0);
    add(g, new T.CylinderGeometry(1.25, 1.15, 1.5, 30, 1, true, 2.2, 3.7), mat(c, { side: T.DoubleSide }), 0, 1.7, 0);
    softBox(g, 1.5, 0.4, 0.8, 0.15, mat('#e5dcc9'), 0, 1.6, -0.6).rotation.x = -1.1;
  },
  'floor-mirror'(g) {
    box(g, 2.6, 4.4, 0.12, black(), 0, 2.3, 0).rotation.x = -0.12;
    box(g, 2.4, 4.2, 0.03, mat('#9fb0b3', { metalness: 0.05, roughness: 0.15 }), 0, 2.3, 0.08).rotation.x = -0.12;
  },
  table(g, o) {
    const [w, d] = o.size ?? [4, 1.9];
    box(g, w, 0.14, d, woodMat('#b98248', '#6e4119', 5), 0, 2.5, 0);
    const leg = mat('#6b3d1f');
    for (const x of [-w / 2 + 0.25, w / 2 - 0.25]) for (const z of [-d / 2 + 0.25, d / 2 - 0.25]) box(g, 0.16, 2.45, 0.16, leg, x, 1.22, z);
  },

  /* ---------- office ---------- */
  tree(g) {
    const m = mat('#dfe3ea', { roughness: 0.9 });
    for (let i = 0; i < 7; i++) add(g, new T.ConeGeometry(1.7 - 0.21 * i, 1.9, 22), m, 0, 1.4 + i * 0.88, 0);
    const lit = new T.MeshBasicMaterial({ toneMapped: false });
    const bulbs = new T.InstancedMesh(new T.SphereGeometry(0.07, 10, 8), lit, 120);
    const at = new T.Matrix4();
    for (let i = 0; i < 120; i++) {
      const f = i / 120;
      const r = (1 - f) * 1.75 + 0.05;
      const a = i * 2.399;
      at.setPosition(Math.cos(a) * r, 0.8 + f * 6.6, Math.sin(a) * r);
      bulbs.setMatrixAt(i, at);
    }
    bulbs.frustumCulled = false;
    g.add(bulbs);
    const light = new T.PointLight('#ffcf8a', 0, 0, 2);
    light.position.set(-1.8, 4, 0);
    g.add(light);
    return {
      lights: [light],
      update: (s, dark) => {
        light.intensity = s.power * (9 - 6.5 * dark);
        lit.color.set(s.power > 0.5 ? '#ffc867' : '#777777');
      },
    };
  },
  /** Local x runs to the sitter's right. The sitter is on the +z side. */
  desk(g, o) {
    const [w, d] = o.size!;
    const h = o.height!;
    const top = woodMat('#8f6a47', '#5a3b22', 4);
    box(g, w * 0.27, 0.12, d, top, -w * 0.365, h, 0);
    box(g, w * 0.46, 0.12, d, white(), 0, h, 0);
    box(g, w * 0.27, 0.12, d, top, w * 0.365, h, 0);
    box(g, w * 0.44, 0.02, d * 0.72, mat('#a9c6bb'), 0, h + 0.07, 0.1);
    const m = white();
    for (const x of [-w * 0.36, w * 0.36]) {
      box(g, 0.28, h - 0.25, 0.2, m, x, h / 2, 0);
      box(g, 0.24, 0.14, d * 1.05, m, x, 0.24, 0);
      for (const z of [-d * 0.48, d * 0.48]) ball(g, 0.1, black(), x, 0.1, z);
    }
  },
  laptop(g) {
    const m = mat('#b98f7c', { metalness: 0.35, roughness: 0.45 });
    box(g, 0.7, 0.05, 0.5, steel(), 0, 0.03, 0);
    for (const x of [-0.3, 0.3]) box(g, 0.05, 0.4, 0.4, steel(), x, 0.2, 0).rotation.x = 0.3;
    const lid = new T.Group();
    lid.position.set(0, 0.42, 0);
    lid.rotation.x = 0.16;
    g.add(lid);
    box(lid, 1.05, 0.05, 0.72, m, 0, 0, 0.1);
    box(lid, 0.92, 0.01, 0.32, black(), 0, 0.03, 0);
    const back = new T.Group();
    back.position.set(0, 0.02, -0.26);
    back.rotation.x = -0.3;
    lid.add(back);
    box(back, 1.05, 0.72, 0.04, m, 0, 0.36, 0);
    plane(back, 0.97, 0.63, glow('#4d5fd0'), 0, 0.37, 0.025);
  },
  'desk-lamp'(g) {
    cyl(g, 0.12, 0.3, 0.62, mat('#b98d3c', { roughness: 0.4 }), 0, 0.31, 0);
    const shade = new T.MeshStandardMaterial({ color: '#e9b877', emissive: '#ff9d3c', side: T.DoubleSide });
    add(g, new T.CylinderGeometry(0.4, 0.42, 0.85, 32, 1, true), shade, 0, 1.05, 0, false);
    const light = new T.PointLight('#ffa24d', 0, 0, 2);
    light.position.y = 1.1;
    g.add(light);
    return {
      lights: [light],
      update: (s) => {
        light.intensity = s.power * 2.2;
        shade.emissiveIntensity = 0.08 + s.power * 0.5;
      },
    };
  },
  'potted-plant'(g) {
    cyl(g, 0.38, 0.27, 0.58, mat('#e6e8ec', { roughness: 0.3 }), 0, 0.29, 0);
    cyl(g, 0.34, 0.34, 0.04, mat('#3b2a1d'), 0, 0.57, 0);
    const leaf = leafShape(0.22, 0.62);
    const m = mat('#4f8a3c', { side: T.DoubleSide, roughness: 0.5 });
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4;
      const e = v(Math.cos(a) * 0.3, 0.72 + (i % 3) * 0.16, Math.sin(a) * 0.3);
      rod(g, v(0, 0.55, 0), e, 0.015, m);
      const l = add(g, leaf, m, e.x, e.y, e.z);
      l.rotation.order = 'YXZ';
      l.rotation.set(1.2, -a + 1.57, 0);
    }
  },
  flamingo(g) {
    const m = mat('#e0574f', { roughness: 0.4 });
    cyl(g, 0.32, 0.34, 0.06, mat('#c9a24a', { metalness: 0.5, roughness: 0.35 }), 0, 0.03, 0);
    rod(g, v(0, 0.05, 0), v(0, 0.36, 0), 0.015, mat('#c9a24a'));
    ball(g, 0.15, m, 0, 0.44, 0, 1.35, 0.85, 0.8);
    rod(g, v(-0.16, 0.48, 0), v(-0.24, 0.74, 0), 0.035, m);
    ball(g, 0.06, m, -0.25, 0.76, 0);
  },
  /** Base is clamped to the desk. The mic end goes wherever "tip" says and points at "aim". */
  'mic-arm'(g, o) {
    const m = black();
    cyl(g, 0.09, 0.09, 0.3, m, 0, 0.12, 0);
    const lower = rod(g, v(0, 0, 0), v(0, 1, 0), 0.035, m);
    const upper = rod(g, v(0, 0, 0), v(0, 1, 0), 0.035, m);
    const mic = new T.Group();
    g.add(mic);
    const body = cyl(mic, 0.115, 0.115, 0.34, mat('#1f1f22', { roughness: 0.45 }), 0, 0, -0.27);
    const foam = cyl(mic, 0.13, 0.13, 0.24, mat('#101012', { roughness: 1 }), 0, 0, 0);
    body.rotation.x = foam.rotation.x = Math.PI / 2;
    ball(mic, 0.13, mat('#101012', { roughness: 1 }), 0, 0, 0.1, 1, 1, 0.7);
    add(mic, new T.TorusGeometry(0.117, 0.012, 8, 28), glow('#3fd07a'), 0, 0, -0.16, false);
    const aim = vec(o.aim ?? [0, 1, 1]);
    return {
      update: (s) => {
        const tip = vec(s.tip);
        const back = v(0, 0.2, 0);
        const hold = tip.clone().add(tip.clone().sub(aim).setLength(0.4));
        // Bend the arm upward at the elbow so both halves keep their length.
        const span = hold.clone().sub(back);
        const lift = Math.sqrt(Math.max(0.01, 1.35 ** 2 - (Math.min(2.68, span.length()) / 2) ** 2));
        const elbow = back
          .clone()
          .addScaledVector(span, 0.5)
          .add(v(0, lift, 0));
        layRod(lower, back, elbow);
        layRod(upper, elbow, hold);
        mic.position.copy(tip);
        mic.quaternion.setFromRotationMatrix(new T.Matrix4().lookAt(aim, tip, v(0, 1, 0)));
      },
    };
  },
  chair(g) {
    const m = mat('#8a5a33', { roughness: 0.5 });
    chairLegs(g, m, 1.4, 0.62);
    cyl(g, 0.78, 0.78, 0.14, m, 0, 1.42, 0);
    ball(g, 0.86, mat('#efe8dc', { roughness: 1 }), 0, 1.5, 0, 1, 0.16, 1);
    const back = add(g, new T.TorusGeometry(0.8, 0.055, 10, 30, Math.PI), m, 0, 2.45, -0.1);
    back.rotation.set(Math.PI / 2, 0, Math.PI);
    for (const x of [-0.55, 0, 0.55]) rod(g, v(x * 0.8, 1.45, -0.6), v(x, 2.45, -0.1 - Math.sqrt(0.64 - x * x)), 0.035, m);
  },
  stool(g, o) {
    if (o.color) {
      chairLegs(g, black(), 1.5, 0.71);
      softBox(g, 1.6, 0.23, 1.35, 0.15, mat(o.color), 0, 1.46, 0);
      return;
    }
    const m = mat('#d9b98a', { roughness: 0.55 });
    chairLegs(g, m, 1.42, 0.5);
    cyl(g, 0.62, 0.62, 0.12, m, 0, 1.46, 0);
  },
  'window-shelf'(g, o) {
    const [w, d] = o.size!;
    const y = o.height!;
    box(g, w, 0.3, d, white(), 0, y, 0);
    const books = ['#7a4b32', '#caa66a', '#39545c', '#a8443a', '#d9d2c2', '#5d5a26'];
    books.forEach((c, i) => box(g, 0.16, 0.7 + (i % 3) * 0.12, 0.5, mat(c), w / 2 - 1.6 + i * 0.19, y + 0.55, -0.3));
    for (const x of [-w / 2 + 1.4, -w / 2 + 3.2]) {
      box(g, 1, 0.65, 0.06, black(), x, y + 0.5, -0.5).rotation.x = -0.15;
      plane(g, 0.8, 0.46, mat('#e9e6df'), x, y + 0.5, -0.45, 0, -0.15);
    }
  },
  'exercise-ball': (g) => void ball(g, 1.1, mat('#dc93a6', { roughness: 0.35 }), 0, 1.05, 0),
  'gear-cases'(g) {
    const m = black();
    for (let i = 0; i < 3; i++) {
      softBox(g, 1.5, 0.82, 1.1, 0.12, m, 0, 0.55 + i * 0.86, 0);
      for (const x of [-0.45, 0.45]) box(g, 0.16, 0.2, 0.06, mat('#5a5a5e'), x, 0.72 + i * 0.86, 0.56);
    }
    for (const x of [-0.75, 0.75]) {
      const w = cyl(g, 0.28, 0.28, 0.12, mat('#3a3a3d'), x, 0.28, -0.4, 20);
      w.rotation.z = Math.PI / 2;
    }
  },
  trampoline(g) {
    const t = add(g, new T.TorusGeometry(1.5, 0.09, 10, 40), black(), 0, 1.6, 0);
    t.rotation.x = -0.16;
    const d = cyl(g, 1.45, 1.45, 0.04, mat('#222225', { side: T.DoubleSide }), 0, 1.6, 0, 40);
    d.rotation.x = Math.PI / 2 - 0.16;
  },

  /* ---------- people and filming kit ---------- */
  /** A plain figure, never a likeness. */
  person(g, o) {
    const pose = o.pose as string;
    const top = mat((o.top as string) ?? '#26262b');
    const skin = mat('#b98063', { roughness: 0.6 });
    const hair = mat('#2e1d15', { roughness: 0.7 });
    const leg = mat('#2f3946');
    const lean = new T.Group();
    lean.position.y = 1.6;
    lean.rotation.x = 0.08;
    g.add(lean);
    ball(lean, 0.62, top, 0, 0.28, 0, 0.95, 0.6, 0.7);
    cyl(lean, 0.6, 0.5, 1.35, top, 0, 0.95, 0).scale.z = 0.58;
    ball(lean, 0.6, top, 0, 1.62, 0, 1.16, 0.4, 0.6);
    cyl(lean, 0.17, 0.2, 0.45, skin, 0, 1.98, 0.02);
    ball(lean, 0.37, skin, 0, 2.5, 0.05, 0.86, 1.13, 0.95);
    ball(lean, 0.055, skin, 0, 2.47, 0.41, 0.8, 1.2, 1);
    ball(lean, 0.415, hair, 0, 2.58, -0.05, 0.95, 1.08, 0.92);
    ball(lean, 0.3, hair, 0, 2.2, -0.24, 1.15, 1.35, 0.6);
    ball(lean, 0.36, skin, 0, 2.42, 0.115, 0.83, 1, 0.87);
    ball(lean, 0.1, mat('#8f4b41'), 0, 2.3, 0.385, 1, 0.28, 0.45);
    const eye = mat('#2a1c15', { roughness: 0.35 });
    for (const s of [-1, 1]) {
      ball(lean, 0.03, eye, s * 0.125, 2.5, 0.412, 1.25, 0.8, 0.5);
      ball(lean, 0.05, hair, s * 0.13, 2.6, 0.4, 1.7, 0.25, 0.5);
      const shoulder = v(s * 0.62, 1.55, 0);
      const elbow = pose === 'table' ? v(s * 0.74, 1.06, 0.62) : v(s * 0.72, 0.72, 0.3);
      const hand = pose === 'table' ? v(s * 0.2, 1.24, 1.32) : v(s * 0.22, 0.45, 1);
      rod(lean, shoulder, elbow, 0.17, top);
      ball(lean, 0.17, top, elbow.x, elbow.y, elbow.z);
      rod(lean, elbow, hand, 0.13, top);
      ball(lean, 0.13, skin, hand.x, hand.y, hand.z, 1, 0.7, 1.3);
      ball(lean, 0.2, top, shoulder.x, shoulder.y, shoulder.z);
      rod(g, v(s * 0.3, 1.72, 0.1), v(s * 0.32, 1.75, 1.45), 0.24, leg);
      ball(g, 0.24, leg, s * 0.32, 1.75, 1.45);
      rod(g, v(s * 0.32, 1.75, 1.45), v(s * 0.32, 0.25, 1.5), 0.17, leg);
      ball(g, 0.2, black(), s * 0.32, 0.16, 1.7, 0.9, 0.7, 1.7);
    }
  },
  'phone-stand'(g, o) {
    const h = o.height!;
    tripod(g, h - 0.32, 0.75);
    const { head, point } = aimed(g, o, h);
    box(head, 0.3, 0.6, 0.04, mat('#1b1b1f', { roughness: 0.3 }), 0, -0.2, 0);
    plane(head, 0.26, 0.55, glow('#f4e6cf'), 0, -0.2, 0.025);
    ball(head, 0.035, glow('#e2364f'), 0, 0.03, 0.03, 1, 1, 0.4);
    box(head, 0.36, 0.1, 0.1, black(), 0, -0.42, -0.04);
    return { update: (s) => void point(s) };
  },
  panel(g, o) {
    const h = o.height!;
    const [w, t] = o.size ?? [1.1, 0.8];
    tripod(g, h, 0.85);
    const { head, point } = aimed(g, o, h);
    box(head, w, t, 0.12, black(), 0, 0, -0.07);
    const face = glow('#fff3df');
    plane(head, w * 0.92, t * 0.9, face, 0, 0, 0.005);
    const light = new T.SpotLight(o.color ?? '#ffe6c8', 0, 0, 0.75, 0.9, 2);
    light.position.set(0, h, 0);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.bias = -0.002;
    light.shadow.normalBias = 0.04;
    light.shadow.radius = 6;
    g.add(light, light.target);
    return {
      lights: [light],
      update: (s) => {
        light.target.position.copy(point(s));
        light.intensity = ((o.brightness as number) ?? 62) * s.power;
        face.color.set(s.power > 0.5 ? (o.color ?? '#fff3df') : '#8d8a84');
      },
    };
  },
  'boom-mic'(g, o, kit) {
    const m = black();
    const h = o.height!;
    tripod(g, h, 0.8, m);
    const from = kit.world(o);
    const end = vec(o.aim as Vec3).sub(from);
    rod(g, v(0, h - 0.1, 0), end, 0.04, m);
    cyl(g, 0.13, 0.13, 0.65, m, end.x, end.y - 0.25, end.z).rotation.z = 0.25;
  },
};
