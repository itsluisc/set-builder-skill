import { useEffect, useRef, useState } from 'react';
import type { Eye, Stage } from '../engine/room';
import { mixStates, type Project, type RoomState, type SetPlan } from '../project';

import { Plan } from './Plan';

interface Props {
  project: Project;
  base: string;
  set: SetPlan;
  states: RoomState[];
  at: number;
  still: string;
  interactive?: boolean;
}
interface Move {
  from: RoomState;
  to: RoomState;
  eyeFrom: Eye;
  eyeTo: Eye;
  k: number;
  seconds: number;
}

const ease = (k: number) => k * k * (3 - 2 * k);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The one picture. It moves from the last step to this one, then rests until something changes. */
export function Picture({ project, base, set, states, at, still, interactive }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const sharp = useRef<HTMLCanvasElement>(null);
  const blurred = useRef<HTMLCanvasElement>(null);
  const live = useRef<{ stage: Stage; engine: typeof import('../engine/room'); move?: Move; orbit: number; dirty: boolean; step: number } | null>(null);
  const [mode, setMode] = useState<'loading' | '3d' | 'saved'>('loading');
  const [labels, setLabels] = useState<{ text: string; x: number; y: number }[]>([]);
  const [failedStill, setFailedStill] = useState('');
  const hasStill = still && failedStill !== still;
  const [settled, setSettled] = useState('');
  const step = set.steps[at];
  const wanted = useRef(at);
  wanted.current = at;

  const eyeFor = (engine: typeof import('../engine/room'), i: number) => {
    const s = set.steps[i];
    return engine.eyeOf(s.shot ? project.shots[s.shot] : project.views[s.view!]);
  };

  useEffect(() => {
    let frame = 0;
    let gone = false;
    let watch: ResizeObserver | undefined;
    import('../engine/room')
      .then((engine) => {
        if (gone) return;
        const room = new engine.Room(project, base);
        const stage = new engine.Stage(sharp.current!, blurred.current!, room);
        const l = (live.current = { stage, engine, orbit: 0, dirty: true, step: -1 } as NonNullable<typeof live.current>);
        room.setSun(set.sun);
        room.whenPictureLoads(() => (l.dirty = true));
        watch = new ResizeObserver(() => {
          const { clientWidth: w, clientHeight: h } = box.current!;
          if (!w || !h) return;
          stage.size(w, h, Math.min(devicePixelRatio || 1, 2));
          l.dirty = true;
        });
        watch.observe(box.current!);
        begin(wanted.current);
        setMode('3d');
        let last = performance.now();
        const loop = (now: number) => {
          frame = requestAnimationFrame(loop);
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          draw(dt);
        };
        frame = requestAnimationFrame(loop);
      })
      .catch((e) => {
        console.warn('3D is not available, showing the saved pictures.', e);
        if (!gone) setMode('saved');
      });
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      watch?.disconnect();
      live.current?.stage.dispose();
      live.current = null;
    };
    // The room is built once per set. Steps move it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, set]);

  /** Start moving to a step from wherever the picture is now. */
  function begin(i: number) {
    const l = live.current;
    if (!l || l.step === i) return;
    const m = l.move;
    const shot = !!set.steps[i].shot;
    l.move = {
      from: m ? mixStates(m.from, m.to, ease(m.k)) : states[i],
      to: states[i + 1],
      eyeFrom: m ? l.engine.mixEyes(m.eyeFrom, m.eyeTo, ease(m.k)) : eyeFor(l.engine, i),
      eyeTo: eyeFor(l.engine, i),
      k: interactive || calm() ? 1 : 0,
      seconds: shot ? 2 : 1.3,
    };
    l.step = i;
    l.orbit = 0;
    l.dirty = true;
    setSettled('');
    setLabels([]);
  }

  function draw(dt: number) {
    const l = live.current;
    const m = l?.move;
    if (!l || !m) return;
    const moving = m.k < 1;
    if (moving) m.k = Math.min(1, m.k + dt / m.seconds);
    if (!moving && !l.dirty) return;
    l.dirty = false;
    const k = ease(m.k);
    const now = set.steps[l.step];
    if (interactive && l.orbit) {
      const view = set.steps.findLast((s) => s.view)?.view;
      l.stage.drawRoom(m.to, view ? project.views[view] : m.eyeTo, l.orbit);
    } else if (now.shot && m.k === 1) l.stage.drawShot(m.to, project.shots[now.shot]);
    else l.stage.drawRoom(mixStates(m.from, m.to, k), l.engine.mixEyes(m.eyeFrom, m.eyeTo, k), l.orbit);
    if (m.k === 1) {
      const w = box.current!.clientWidth;
      setLabels(
        now.shot
          ? []
          : (now.labels ?? []).reduce<{ text: string; x: number; y: number }[]>((kept, { on, text }) => {
              const p = l.stage.labelAt(on);
              // No label for something off the picture, and never one label on top of another.
              if (!p || p[1] < 30 || p[0] < 0 || p[0] > w) return kept;
              const spot = { text, x: Math.max(64, Math.min(w - 64, p[0])), y: Math.max(94, p[1]) };
              return kept.some((q) => Math.abs(q.x - spot.x) < 90 && Math.abs(q.y - spot.y) < 38) ? kept : [...kept, spot];
            }, []),
      );
      setSettled(now.id);
    }
  }

  useEffect(() => begin(at));

  const drag = useRef<number | null>(null);
  return (
    <div
      ref={box}
      className={`picture ${mode} ${set.preview ? 'wide' : ''}`}
      data-settled={mode === 'saved' ? step.id : settled}
      role="img"
      aria-label={`${step.title}. ${step.detail}`}
      onPointerDown={(e) => {
        drag.current = e.clientX;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const l = live.current;
        if (drag.current === null || !l || (!interactive && step.shot)) return;
        l.orbit = Math.max(-0.7, Math.min(0.7, l.orbit - (e.clientX - drag.current) * 0.005));
        l.dirty = true;
        drag.current = e.clientX;
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      {mode === 'saved' && !hasStill && <Plan project={project} set={set} />}
      {hasStill && <img onError={() => setFailedStill(still)} src={still} alt="" />}
      <canvas ref={blurred} />
      <canvas ref={sharp} />
      {labels.map((l) => (
        <span key={l.text} className="label" style={{ left: l.x, top: l.y }}>
          {l.text}
        </span>
      ))}
      {mode === 'saved' && (
        <span className="note">{hasStill ? '3D is not available here. Showing a saved picture.' : '3D is not available. Showing the plan.'}</span>
      )}
    </div>
  );
}
