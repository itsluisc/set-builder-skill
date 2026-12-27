import * as T from 'three';
import { mix3, type ObjectSpec, type Project, type RoomState, type Shot, type View } from '../project';
import { KINDS, type Built } from './kinds';
import { v, vec } from './shapes';
import { buildShell } from './shell';

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
/** Pictures in the film were 3:4. Wider or taller screens keep the same width of room in view. */
const FILM_ASPECT = 0.75;

interface Item extends Built {
  spec: ObjectSpec;
}

/** One room, drawn from one project file. Dollhouse views, walking views and camera shots all read the same state. */
export class Room {
  readonly scene = new T.Scene();
  readonly items = new Map<string, Item>();
  private shell;
  private hemi = new T.HemisphereLight('#fff6ea', '#8b6a52', 1.6);
  private sun = new T.DirectionalLight('#e9f1ff', 1.5);
  private onPicture: () => void = () => {};

  constructor(
    readonly project: Project,
    base: string,
  ) {
    // A late picture always asks for a redraw. The first page could leave the rug blank until someone touched it.
    const loader = typeof document === 'undefined' ? null : new T.TextureLoader();
    const picture = (file: string) => {
      const t = loader?.load(base + file, () => this.onPicture()) ?? null;
      if (t) t.colorSpace = T.SRGBColorSpace;
      return t;
    };
    this.shell = buildShell(project, picture);
    this.scene.add(this.shell.group, this.hemi, this.sun, this.sun.target);

    const specs = new Map(project.objects.map((o) => [o.id, o]));
    const world = (o: ObjectSpec): T.Vector3 => {
      const p = vec(o.at ?? [0, 0, 0]);
      const parent = o.on ? specs.get(o.on) : undefined;
      return parent ? p.applyAxisAngle(v(0, 1, 0), ((parent.turn ?? 0) * Math.PI) / 180).add(world(parent)) : p;
    };
    for (const spec of project.objects) {
      const group = new T.Group();
      const built = KINDS[spec.kind](group, spec, { picture, world }) ?? {};
      this.items.set(spec.id, { spec, group, ...built });
    }
    for (const { spec, group } of this.items.values()) (spec.on ? this.items.get(spec.on)!.group : this.scene).add(group);
    this.scene.traverse((o) => {
      if ((o as T.Light).isLight) o.layers.enable(1);
    });
  }

  whenPictureLoads(fn: () => void) {
    this.onPicture = fn;
  }

  setSun(name: string) {
    const s = this.project.suns[name];
    this.sun.position.set(...s.from);
    this.sun.target.position.set(...s.to);
  }

  apply(state: RoomState) {
    for (const { spec, group, update, lights } of this.items.values()) {
      const s = state.objects[spec.id];
      group.visible = s.here > 0.01;
      group.position.set(s.at[0], s.at[1] + (1 - smooth(s.here)) * (spec.kit ? 5 : 9), s.at[2]);
      group.rotation.y = (s.turn * Math.PI) / 180;
      update?.(s, state.dark);
      const lit = smooth((s.here - 0.7) / 0.3);
      lights?.forEach((l) => (l.intensity *= lit));
    }
    for (const b of this.shell.blinds) b.mesh.scale.y = Math.max(0.02, state.blinds[b.id] ?? 0);
    this.hemi.intensity = 1.7 - 1.58 * state.dark;
    this.sun.intensity = 1.5 * (1 - state.dark);
  }

  /** Show what a viewer at this point should see. Leave room out to show the whole home. */
  reveal(from: T.Vector3, room?: string) {
    const inside = from.y < this.project.height;
    const eye: [number, number, number] = [from.x, from.y, from.z];
    for (const w of this.shell.walls) w.group.visible = (!room || w.room === room) && w.facesPoint(eye);
    for (const f of this.shell.floors) f.mesh.visible = !room || f.room === room;
    for (const c of this.shell.ceilings) c.visible = inside;
    for (const { spec, group } of this.items.values()) if (room && !spec.on && spec.room && spec.room !== room) group.visible = false;
  }

  /** Middle of the top of an object, where its label goes. */
  labelPoint(id: string) {
    const b = new T.Box3().setFromObject(this.items.get(id)!.group);
    return b.getCenter(v(0, 0, 0)).setY(b.max.y + 0.1);
  }
}

export interface Eye {
  from: [number, number, number];
  aim: [number, number, number];
  fov: number;
  room?: string;
}

export const eyeOf = (view: View | Shot): Eye => ({ from: view.from, aim: view.aim, fov: view.fov, room: (view as View).room });

export const mixEyes = (a: Eye, b: Eye, k: number): Eye => ({
  from: mix3(a.from, b.from, k),
  aim: mix3(a.aim, b.aim, k),
  fov: a.fov + (b.fov - a.fov) * k,
  room: a.room === b.room ? b.room : b.from[1] > 9 ? b.room : undefined,
});

/** Draws a Room to the screen. Throws when the device has no WebGL, and the app then uses saved pictures. */
export class Stage {
  private gl: T.WebGLRenderer;
  private cam = new T.PerspectiveCamera(50, 1, 0.1, 90);
  private blurCtx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;

  constructor(
    private canvas: HTMLCanvasElement,
    private blurred: HTMLCanvasElement,
    readonly room: Room,
  ) {
    this.gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = T.PCFShadowMap;
    this.gl.toneMapping = T.ACESFilmicToneMapping;
    this.blurCtx = blurred.getContext('2d')!;
  }

  size(w: number, h: number, dpr: number) {
    this.w = w;
    this.h = h;
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(w, h, false);
    this.blurred.width = Math.round((w * dpr) / 2);
    this.blurred.height = Math.round((h * dpr) / 2);
  }

  private look(eye: Eye, fov: number) {
    this.cam.fov = fov;
    this.cam.aspect = this.w / this.h;
    this.cam.position.set(...eye.from);
    this.cam.lookAt(...eye.aim);
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
  }

  /** The room from above or at eye level. Dark sets are brightened from above so steps stay readable. */
  drawRoom(state: RoomState, eye: Eye, orbit = 0) {
    const turned = v(...eye.from)
      .sub(v(...eye.aim))
      .applyAxisAngle(v(0, 1, 0), orbit)
      .add(v(...eye.aim));
    const { room, gl } = this;
    room.apply(state);
    room.reveal(turned, eye.room);
    const inside = turned.y < room.project.height;
    const fit = Math.max(0.95, FILM_ASPECT / (this.w / this.h));
    this.look({ ...eye, from: [turned.x, turned.y, turned.z] }, (2 * Math.atan(Math.tan((eye.fov * Math.PI) / 360) * (inside ? 1 : fit)) * 180) / Math.PI);
    this.blurred.style.opacity = '0';
    gl.toneMappingExposure = inside ? 1 + 0.5 * state.dark : 1.15 + 1.15 * state.dark;
    this.cam.layers.set(0);
    room.scene.background = new T.Color(inside ? '#0c0a09' : '#241b15');
    gl.render(room.scene, this.cam);
  }

  /**
   * What the phone or camera sees. The background is copied to a second canvas and blurred with CSS,
   * then the people are drawn sharp on top. Safari has no canvas blur filter, and this avoids needing one.
   */
  drawShot(state: RoomState, shot: Shot) {
    const { room, gl } = this;
    room.apply(state);
    const at = v(...shot.from);
    room.reveal(at);
    // Leave both shoulders in the frame on tall phones.
    const two = shot.sharp.filter((id) => room.items.get(id)?.spec.kind === 'person').length === 2;
    const fit = two ? 0.79 / (this.w / this.h) : 1;
    this.look(eyeOf(shot), (360 / Math.PI) * Math.atan(Math.tan((shot.fov * Math.PI) / 360) * fit));
    gl.toneMappingExposure = 1;
    // Layer 0 is the background, 1 is what stays sharp, 2 is gear the phone cannot see. Lights are on every
    // layer, because hidden gear still lights the face and three.js skips lights the camera's layer misses.
    const layer = (ids: string[], n: number) =>
      ids.forEach((id) =>
        room.items.get(id)!.group.traverse((o) => {
          if (!(o as T.Light).isLight) o.layers.set(n);
        }),
      );
    layer(shot.sharp, 1);
    layer(shot.hide, 2);
    room.scene.traverse((o) => (o as T.Light).isLight && o.layers.enableAll());
    const { layers } = this.cam;
    // First pass: everything together, so walls and people shade each other. Both later passes reuse those shadows.
    room.scene.background = new T.Color('#050404');
    layers.set(0);
    layers.enable(1);
    gl.render(room.scene, this.cam);
    gl.shadowMap.autoUpdate = false;
    layers.set(0);
    gl.render(room.scene, this.cam);
    this.blurCtx.drawImage(this.canvas, 0, 0, this.blurred.width, this.blurred.height);
    this.blurred.style.opacity = '1';
    this.blurred.style.filter = `blur(${(this.h * 0.011 * shot.blur).toFixed(1)}px)`;
    // Blur mixes in the empty space past the edge, so the picture is enlarged just enough to push that off screen.
    this.blurred.style.transform = `scale(${1 + 0.05 * shot.blur})`;
    room.scene.background = null;
    gl.setClearColor(0, 0);
    layers.set(1);
    gl.render(room.scene, this.cam);
    gl.shadowMap.autoUpdate = true;
    layer([...shot.sharp, ...shot.hide], 0);
  }

  /** Screen position of an object's label, or null when it is behind the viewer. */
  labelAt(id: string): [number, number] | null {
    const p = this.room.labelPoint(id).project(this.cam);
    return p.z < 1 ? [((p.x + 1) / 2) * this.w, ((1 - p.y) / 2) * this.h] : null;
  }

  dispose() {
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
