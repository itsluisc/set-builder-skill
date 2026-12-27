import * as T from 'three';
import type { Vec3 } from '../project';

/** Small building blocks. Ported from Claude's scene.js so the app matches the walkthrough film. */
export const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
export const vec = (p: Vec3) => new T.Vector3(...p);

export const mat = (color: string, extra: T.MeshStandardMaterialParameters = {}) =>
  new T.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

export function add(parent: T.Object3D, geo: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0, shadow = true) {
  const o = new T.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}

export const box = (p: T.Object3D, w: number, h: number, d: number, m: T.Material, x = 0, y = 0, z = 0) =>
  add(p, new T.BoxGeometry(w, h, d), m, x, y, z);

export function softBox(p: T.Object3D, w: number, h: number, d: number, r: number, m: T.Material, x = 0, y = 0, z = 0) {
  const s = new T.Shape();
  const a = w / 2 - r;
  const b = d / 2 - r;
  const q = Math.PI / 2;
  s.absarc(a, b, r, 0, q);
  s.absarc(-a, b, r, q, 2 * q);
  s.absarc(-a, -b, r, 2 * q, 3 * q);
  s.absarc(a, -b, r, 3 * q, 4 * q);
  const g = new T.ExtrudeGeometry(s, { depth: Math.max(0.01, h - 0.12), bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3, curveSegments: 8 });
  g.rotateX(-q);
  g.translate(0, -h / 2 + 0.06, 0);
  return add(p, g, m, x, y, z);
}

export const cyl = (p: T.Object3D, top: number, bottom: number, h: number, m: T.Material, x = 0, y = 0, z = 0, sides = 28) =>
  add(p, new T.CylinderGeometry(top, bottom, h, sides), m, x, y, z);

export function ball(p: T.Object3D, r: number, m: T.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const o = add(p, new T.SphereGeometry(r, 28, 20), m, x, y, z);
  o.scale.set(sx, sy, sz);
  return o;
}

/** Stretch a one-unit rod between two points. Used for legs, and for arms that move. */
export function layRod(o: T.Mesh, a: T.Vector3, b: T.Vector3) {
  const d = b.clone().sub(a);
  o.position.copy(a).addScaledVector(d, 0.5);
  o.scale.set(1, Math.max(0.001, d.length()), 1);
  o.quaternion.setFromUnitVectors(v(0, 1, 0), d.normalize());
}

export function rod(p: T.Object3D, a: T.Vector3, b: T.Vector3, r: number, m: T.Material) {
  const o = add(p, new T.CylinderGeometry(r, r, 1, 12), m);
  layRod(o, a, b);
  return o;
}

export function plane(p: T.Object3D, w: number, h: number, m: T.Material, x = 0, y = 0, z = 0, ry = 0, rx = 0) {
  const o = add(p, new T.PlaneGeometry(w, h), m, x, y, z, false);
  o.rotation.set(rx, ry, 0, 'YXZ');
  return o;
}

/** Painted wood grain. Falls back to plain colour where there is no canvas, such as in tests. */
export function wood(base: string, line: string, planks: number): T.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < planks; i++) {
    g.globalAlpha = 0.12 + 0.2 * r();
    g.fillStyle = r() > 0.5 ? line : '#fff2dd';
    if (r() > 0.5) g.globalAlpha *= 0.35;
    g.fillRect((i * 512) / planks, 0, 512 / planks, 512);
  }
  g.globalAlpha = 0.25;
  g.strokeStyle = line;
  for (let i = 0; i < 60; i++) {
    const x = r() * 512;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 9, 154, x - 9, 307, x + 4, 512);
    g.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

export const woodMat = (base: string, line: string, planks: number, roughness = 0.55) => {
  const map = wood(base, line, planks);
  return mat(map ? '#ffffff' : base, { map, roughness });
};

export function leafShape(w: number, h: number) {
  const s = new T.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(w, h * 0.45, 0, h);
  s.quadraticCurveTo(-w, h * 0.45, 0, 0);
  return new T.ShapeGeometry(s, 10);
}
