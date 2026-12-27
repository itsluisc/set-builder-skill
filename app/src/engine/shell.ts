import * as T from 'three';
import type { Project, Vec3, Wall } from '../project';
import { box, mat, plane, woodMat } from './shapes';

export interface WallPart {
  room: string;
  group: T.Group;
  /** Walls disappear when seen from behind, like an open dollhouse. */
  facesPoint: (p: Vec3) => boolean;
}

/** Floors, ceilings, walls, windows and blinds, all from the project file. */
export function buildShell(project: Project, picture: (f: string) => T.Texture | null) {
  const group = new T.Group();
  const walls: WallPart[] = [];
  const floors: { room: string; mesh: T.Object3D }[] = [];
  const ceilings: T.Object3D[] = [];
  const blinds: { id: string; mesh: T.Mesh }[] = [];
  const H = project.height;
  const paint = mat('#c4bcb4', { roughness: 0.95 });
  const trim = mat('#f1eee8');
  const dark = mat('#17171a', { roughness: 0.5 });

  for (const f of project.floors) {
    const w = f.x[1] - f.x[0];
    const d = f.z[1] - f.z[0];
    const cx = (f.x[0] + f.x[1]) / 2;
    const cz = (f.z[0] + f.z[1]) / 2;
    const [base, line] = f.planks ?? ['#a2582c', '#5c2a12'];
    const m = woodMat(base, line, 14, 0.45);
    if (m.map) {
      m.map.wrapS = m.map.wrapT = T.RepeatWrapping;
      m.map.repeat.set(w / 8, d / 6.5);
    }
    floors.push({ room: f.room, mesh: plane(group, w, d, m, cx, 0, cz, 0, -Math.PI / 2) });
    ceilings.push(plane(group, w, d, mat('#ded6cc'), cx, H, cz, 0, Math.PI / 2));
  }

  for (const w of project.walls) walls.push(buildWall(w));

  function buildWall(w: Wall): WallPart {
    const dx = w.to[0] - w.from[0];
    const dz = w.to[1] - w.from[1];
    const len = Math.hypot(dx, dz);
    const g = new T.Group();
    g.position.set(w.from[0], 0, w.from[1]);
    g.rotation.y = Math.atan2(-dz, dx);
    group.add(g);
    const fill = (x0: number, x1: number, y0: number, y1: number) => {
      if (x1 - x0 > 0.01 && y1 - y0 > 0.01) plane(g, x1 - x0, y1 - y0, paint, (x0 + x1) / 2, (y0 + y1) / 2, 0);
    };
    let x = 0;
    for (const o of [...(w.openings ?? [])].sort((a, b) => a.at - b.at)) {
      const l = o.at - o.width / 2;
      const r = o.at + o.width / 2;
      const sill = o.sill ?? 0;
      fill(x, l, 0, H);
      fill(l, r, 0, sill);
      fill(l, r, o.top, H);
      base(x, o.kind === 'doorway' ? l : r);
      if (o.kind === 'arch') {
        // Fill just the two shoulders. The hallway and its light show through the opening.
        const radius = o.width / 2;
        const shoulder = new T.Shape();
        shoulder.moveTo(l, o.top);
        shoulder.lineTo(l, o.top - radius);
        shoulder.absarc(o.at, o.top - radius, radius, Math.PI, 0, true);
        shoulder.lineTo(r, o.top);
        shoulder.closePath();
        g.add(new T.Mesh(new T.ShapeGeometry(shoulder), paint));
      } else if (o.kind === 'doorway') {
        for (const s of [l - 0.12, r + 0.12]) box(g, 0.28, o.top, 0.12, trim, s, o.top / 2, 0.03);
        box(g, o.width + 0.5, 0.34, 0.12, trim, o.at, o.top + 0.15, 0.03);
      } else {
        const h = o.top - sill;
        const mid = sill + h / 2;
        const glass = new T.MeshBasicMaterial({ map: o.view ? picture(o.view) : null, color: o.view ? '#ffffff' : '#dfe9ee' });
        plane(g, o.width, h, glass, o.at, mid, -0.12);
        const bars = o.width > 4 ? [-0.5, 0, 0.5] : [-0.5, 0.5];
        for (const b of bars) box(g, 0.28, h + 0.3, 0.16, trim, o.at + b * o.width, mid, 0.04);
        for (const y of [sill, mid, o.top]) box(g, o.width + 0.3, 0.18, 0.18, trim, o.at, y, 0.05);
        box(g, o.width + 0.7, 0.42, 0.4, dark, o.at, o.top + 0.2, 0.2);
        if (o.blinds) {
          const m = plane(g, o.width + 0.2, h, mat(o.blinds.startsWith('white') ? '#e9e6e0' : '#1b1a1c', { side: T.DoubleSide }), o.at, o.top, 0.2);
          m.geometry.translate(0, -h / 2, 0);
          blinds.push({ id: o.blinds, mesh: m });
        }
      }
      x = r;
    }
    fill(x, len, 0, H);
    base(x, len);
    function base(a: number, b: number) {
      if (b - a > 0.05) box(g, b - a, 0.55, 0.07, trim, (a + b) / 2, 0.28, 0.035);
    }
    // With the room on the right-hand side, "inside" is this normal.
    const nx = -dz / len;
    const nz = dx / len;
    return { room: w.room, group: g, facesPoint: (p) => (p[0] - w.from[0]) * nx + (p[2] - w.from[1]) * nz > 0.02 };
  }

  return { group, walls, floors, ceilings, blinds };
}
