/**
 * A project is one person's real space plus the sets they can build in it.
 * Everything the app shows comes from a project JSON file, so a new room is a new file and not new code.
 * Units are feet. x runs west to east, y is up from the floor, z runs north to south.
 */
export type Vec3 = [number, number, number];
export type Point = [number, number];

/**
 * yours     visible in the owner's photos. Must name the photo.
 * missing   not visible in any photo. The app always says so.
 * stand-in  a plain figure marking where a person goes.
 */
export type Status = 'yours' | 'missing' | 'stand-in';

export interface Opening {
  kind: 'window' | 'doorway' | 'arch';
  /** Distance from the start of the wall to the middle of the opening. */
  at: number;
  width: number;
  sill?: number;
  top: number;
  /** Picture seen through the glass. */
  view?: string;
  /** Name of the blinds that cover this window. */
  blinds?: string;
}

/** List walls clockwise seen from above, so the room is on your right as you walk from "from" to "to". */
export interface Wall {
  id: string;
  room: string;
  /** What someone standing there sees, such as "window wall". */
  name?: string;
  from: Point;
  to: Point;
  openings?: Opening[];
}

export interface ObjectSpec {
  id: string;
  kind: string;
  status: Status;
  name: string;
  room?: string;
  at?: Vec3;
  /** Degrees. 0 faces south, 90 faces east. */
  turn?: number;
  /** Rides on another object, with "at" measured from it. */
  on?: string;
  photo?: string;
  /** Starts out of the room and arrives in a step. */
  kit?: boolean;
  reason?: string;
  power?: number;
  open?: number;
  /** Where the working end is, for a mic arm. Measured like "at". */
  tip?: Vec3;
  aim?: Vec3;
  height?: number;
  size?: number[];
  color?: string;
  picture?: string;
  [extra: string]: unknown;
}

export interface Change {
  at?: Vec3;
  turn?: number;
  tip?: Vec3;
  open?: number;
  power?: number;
}

export interface View {
  from: Vec3;
  aim: Vec3;
  fov: number;
  /** Show only this room, like a dollhouse with the near side open. */
  room?: string;
}

export interface Shot {
  from: Vec3;
  aim: Vec3;
  fov: number;
  sharp: string[];
  hide: string[];
  blur: number;
}

export interface Step {
  id: string;
  title: string;
  detail: string;
  /** Spoken line. About ten words. */
  say: string;
  /** The object this step is about. Drives the "in your photos" tag. */
  item?: string;
  /** For things that are part of the building, such as blinds: the photo that shows them, and their name. */
  proof?: { photo: string; name: string };
  /** Any distance or position nobody has measured. */
  estimate?: string;
  add?: string[];
  remove?: string[];
  change?: Record<string, Change>;
  blinds?: Record<string, number>;
  dark?: number;
  view?: string;
  shot?: string;
  labels?: { on: string; text: string }[];
}

/** One thing to put in the right place: the numbers first, then the words. */
export interface Placement {
  id: 'seat' | 'camera' | 'light' | 'glow' | 'mic';
  title: string;
  big: string;
  small: string;
  how?: string;
  item?: string;
  /** In a photo, only said by the owner, or still to get. */
  have?: 'photo' | 'said' | 'buy';
}

export interface SetPlan {
  /** What this version is for, in the words on the card. */
  kicker?: string;
  spec?: Placement[];
  light?: { x: number; z: number; angle: number; side: 'left' | 'right'; distance: number; fixed: boolean };
  /** The picture is still being drawn. */
  pending?: boolean;
  preview?: string;
  /** What the phone records in this set, upright, the way it gets posted. */
  shot?: string;
  /** One-based room photo closest to the preview's camera angle. */
  roomPhoto?: number;
  previewNote?: string;
  people?: number;
  buy?: { name: string; why: string; price: string; link: string; withPicture?: string }[];
  id: string;
  name: string;
  line: string;
  /** Plain words. Only say $0 when nothing in the set is missing. */
  cost: string;
  warning?: string;
  sun: string;
  blinds?: Record<string, number>;
  dark?: number;
  finish: { title: string; detail: string; say: string };
  steps: Step[];
}

export interface Project {
  /** The views through the phone are still being painted. A page that is open keeps looking. */
  shooting?: boolean;
  schema: 1;
  roomId?: string;
  fallback?: 'preview';
  problems?: string[];
  /** The look they asked for. Never something they own. */
  look?: { file: string; line: string; url?: string; source?: string };
  id: string;
  title: string;
  accuracy: { measured: boolean; note: string };
  height: number;
  floors: { room: string; x: Point; z: Point; planks?: [string, string] }[];
  walls: Wall[];
  suns: Record<string, { from: Vec3; to: Vec3 }>;
  photos: Record<string, { file: string; source: string }>;
  objects: ObjectSpec[];
  views: Record<string, View>;
  shots: Record<string, Shot>;
  sets: SetPlan[];
}

export interface ObjectState {
  /** 0 is out of the room, 1 is in place. */
  here: number;
  at: Vec3;
  turn: number;
  tip: Vec3;
  open: number;
  power: number;
}

export interface RoomState {
  dark: number;
  blinds: Record<string, number>;
  objects: Record<string, ObjectState>;
}

const startOf = (o: ObjectSpec): ObjectState => ({
  here: o.kit ? 0 : 1,
  at: o.at ?? [0, 0, 0],
  turn: o.turn ?? 0,
  tip: o.tip ?? [0, 0, 0],
  open: o.open ?? 0,
  power: o.power ?? 1,
});

/** The room before step 1, then the room after each step. Each step only lists what it changes. */
export function roomStates(project: Project, set: SetPlan): RoomState[] {
  let now: RoomState = {
    dark: set.dark ?? 0,
    blinds: { ...set.blinds },
    objects: Object.fromEntries(project.objects.map((o) => [o.id, startOf(o)])),
  };
  const all = [now];
  for (const step of set.steps) {
    const objects = { ...now.objects };
    const edit = (id: string, change: Partial<ObjectState>) => {
      objects[id] = { ...objects[id], ...change };
    };
    step.add?.forEach((id) => edit(id, { here: 1 }));
    step.remove?.forEach((id) => edit(id, { here: 0 }));
    for (const [id, change] of Object.entries(step.change ?? {})) edit(id, change);
    now = { dark: step.dark ?? now.dark, blinds: { ...now.blinds, ...step.blinds }, objects };
    all.push(now);
  }
  return all;
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const mix3 = (a: Vec3, b: Vec3, k: number): Vec3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

export function mixStates(a: RoomState, b: RoomState, k: number): RoomState {
  const objects: RoomState['objects'] = {};
  for (const id in b.objects) {
    const p = a.objects[id];
    const q = b.objects[id];
    objects[id] = {
      here: mix(p.here, q.here, k),
      at: mix3(p.at, q.at, k),
      turn: mix(p.turn, q.turn, k),
      tip: mix3(p.tip, q.tip, k),
      open: mix(p.open, q.open, k),
      power: mix(p.power, q.power, k),
    };
  }
  const blinds: Record<string, number> = {};
  for (const id in b.blinds) blinds[id] = mix(a.blinds[id] ?? 0, b.blinds[id], k);
  return { dark: mix(a.dark, b.dark, k), blinds, objects };
}

/** Things a set needs that no photo shows. */
export function missingFor(project: Project, set: SetPlan): ObjectSpec[] {
  const used = new Set(set.steps.flatMap((s) => s.add ?? []));
  return project.objects.filter((o) => o.status === 'missing' && used.has(o.id));
}

/** What to tell the owner about the thing in this step: proof that they have it, or that they do not. */
export function proofFor(p: Project, step: Step): { yours: boolean; name: string; file?: string; source?: string } | null {
  if (step.proof) return { yours: true, name: step.proof.name, ...p.photos[step.proof.photo] };
  const o = p.objects.find((x) => x.id === step.item);
  if (!o || o.status === 'stand-in') return null;
  return o.status === 'yours' ? { yours: true, name: o.name, ...p.photos[o.photo!] } : { yours: false, name: o.name };
}

/** Returns plain-language problems. An empty list means the file is safe to show. Tests also pass the list of known shapes. */
export function problemsIn(p: Project, kinds?: string[]): string[] {
  const bad: string[] = [];
  const ids = new Set(p.objects.map((o) => o.id));
  if (p.schema !== 1) bad.push(`This app reads schema 1, not ${p.schema}`);
  if (ids.size !== p.objects.length) bad.push('Two objects share an id');
  for (const o of p.objects) {
    if (kinds && !kinds.includes(o.kind)) bad.push(`${o.id}: no shape for kind "${o.kind}"`);
    if (o.status === 'yours' && !(o.photo && p.photos[o.photo])) bad.push(`${o.id}: marked as yours without a photo to prove it`);
    if (o.status === 'missing' && o.photo) bad.push(`${o.id}: marked missing but names a photo`);
    if (o.status === 'missing' && !o.kit) bad.push(`${o.id}: missing things cannot already be in the room`);
    if (o.on && !ids.has(o.on)) bad.push(`${o.id}: sits on unknown object "${o.on}"`);
  }
  if (new Set(p.sets.map((s) => s.id)).size !== p.sets.length) bad.push('Two sets share an id');
  for (const set of p.sets) {
    if (!set.steps.length) bad.push(set.id + ': no steps');
    for (const b of set.buy ?? []) {
      if (!b.name || !b.why || !b.price || !/^https:\/\//.test(b.link)) bad.push(set.id + ': check the shopping link');
    }
    if (!p.suns[set.sun]) bad.push(`${set.id}: unknown sun "${set.sun}"`);
    if (/\$0/.test(set.cost) && missingFor(p, set).length) bad.push(`${set.id}: says $0 but needs something that is missing`);
    const stepIds = new Set(set.steps.map((s) => s.id));
    if (stepIds.size !== set.steps.length) bad.push(`${set.id}: two steps share an id`);
    for (const s of set.steps) {
      const at = `${set.id}/${s.id}`;
      const named = [
        ...(s.add ?? []),
        ...(s.remove ?? []),
        ...Object.keys(s.change ?? {}),
        ...(s.labels ?? []).map((l) => l.on),
        ...(s.item ? [s.item] : []),
      ];
      named.filter((id) => !ids.has(id)).forEach((id) => bad.push(`${at}: unknown object "${id}"`));
      if (s.proof && !p.photos[s.proof.photo]) bad.push(`${at}: unknown photo "${s.proof.photo}"`);
      if (s.shot ? !p.shots[s.shot] : !p.views[s.view ?? '']) bad.push(`${at}: no picture to show`);
      const adds = (s.add ?? []).map((id) => p.objects.find((o) => o.id === id));
      const missing = adds.find((o) => o?.status === 'missing');
      if (missing && s.item !== missing.id) bad.push(`${at}: brings in "${missing.id}" without saying it is missing`);
    }
  }
  for (const [id, shot] of Object.entries(p.shots)) {
    [...shot.sharp, ...shot.hide].filter((o) => !ids.has(o)).forEach((o) => bad.push(`shot ${id}: unknown object "${o}"`));
  }
  return bad;
}
