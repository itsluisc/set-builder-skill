import { createRoot } from 'react-dom/client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Plan } from './Plan';
import { FloorPlan, Spots } from './Spots';
import { missingFor, problemsIn, proofFor, roomStates, type Project, type SetPlan, type Step } from '../project';
import { savedPlace, savePlace } from '../progress';
import { hush, onVoiceEnd, say, warmUp, type Heard } from '../voice';
import { Back, Check, Close, Missing, Replay, SoundOff, SoundOn } from './icons';
import { OnCamera } from './OnCamera';
import { Picture } from './Picture';
import { Compare, Reveal, type RoomTab } from './Compare';
import type { Person } from '../main';
import { rememberPerson } from '../person';
import { forRoom, loadChoices, loadLooks, storeChoices, type RoomLooks } from '../looks';

const projectId = (new URLSearchParams(location.search).get('project') ?? '').replace(/[^a-z0-9-]/gi, '');
const base = `./projects/${projectId}/`;
const stillOf = (p: Project, set: SetPlan, step: Step) =>
  p.fallback !== 'preview' ? `${base}stills/${set.id}-${step.id}.jpg` : set.preview ? base + set.preview : '';
const voiceOf = (set: SetPlan, id: string) => (projectId.startsWith('job-') ? '' : `${base}voice/${set.id}-${id}.mp3`);

function useOpenSet(): [string, (id: string) => void] {
  const [open, setOpen] = useState(location.hash.slice(1));
  useEffect(() => {
    const read = () => setOpen(location.hash.slice(1));
    addEventListener('hashchange', read);
    return () => removeEventListener('hashchange', read);
  }, []);
  return [open, (id) => void (location.hash = id)];
}

async function tabsFor(id: string | null): Promise<RoomTab[]> {
  if (!id) return [];
  try {
    const people: Person[] = await (await fetch('./people.json')).json();
    const rooms = people.find((p) => p.id === id)?.rooms ?? [];
    if (rooms.length) rememberPerson(id);
    return rooms.filter((r): r is RoomTab => !!r.project);
  } catch {
    return []; // One room still works without the tabs.
  }
}

export function App() {
  const [project, setProject] = useState<Project | null>(null);
  const [room, setRoom] = useState<RoomLooks>({ all: [], best: [] });
  const [rooms, setRooms] = useState<RoomTab[]>([]);
  const [choices, change] = useState(() => loadChoices(projectId));
  const [persistent, remember] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useOpenSet();

  useEffect(() => {
    const plan: Promise<Project> = fetch(`${base}project.json`).then((r) =>
      r.ok ? r.json() : Promise.reject(new Error('This project was not found.')),
    );
    Promise.all([plan, projectId.startsWith('job-') ? null : loadLooks(), tabsFor(new URLSearchParams(location.search).get('person'))])
      .then(([p, catalog, tabs]) => {
        setRooms(tabs);
        const bad = problemsIn(p);
        if (bad.length) throw new Error(bad[0]);
        if (catalog) setRoom(forRoom(catalog, p.id));
        setProject(p);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  // The plan opens first. The pictures join it as they are drawn.
  const drawing = !!project && (!!project.shooting || project.sets.some((s) => s.pending));
  useEffect(() => {
    if (!drawing) return;
    const timer = setInterval(() => {
      const get = (path: string) => fetch(path, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
      Promise.all([get(`${base}project.json`), get('./jobs/' + projectId)])
        .then(([p, job]: [Project | null, { phase: string; message: string } | null]) => {
          if (!p || problemsIn(p).length) return;
          // It stopped halfway. The plan still works, and nobody should wait for the pictures.
          if (job?.phase === 'failed') delete p.shooting;
          if (job?.phase === 'failed') for (const s of p.sets) if (s.pending) Object.assign(s, { pending: false, previewNote: job.message });
          setProject((now) => (JSON.stringify(now) === JSON.stringify(p) ? now : p));
        })
        .catch(() => {
          /* A dropped signal. The next round tries again. */
        });
    }, 2000);
    return () => clearInterval(timer);
  }, [drawing]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [open]);
  if (error) return <p className="wait">Could not open the project. {error}</p>;
  if (!project) return <p className="wait">Opening your room</p>;
  const detail = open.startsWith('set/');
  const set = project.sets.find((s) => s.id === (detail ? open.slice(4) : open));
  if (!set && room.all.length && open !== 'guides')
    return (
      <Compare
        room={room}
        rooms={rooms}
        choices={choices}
        persistent={persistent}
        open={setOpen}
        update={(value) => {
          change(value);
          remember(storeChoices(projectId, value));
        }}
      />
    );
  if (!set) return <Home project={project} open={setOpen} comparison={!!room.all.length} />;
  const lookId = new URLSearchParams(location.search).get('look');
  const fromLook = room.all.some((l) => l.id === lookId);
  const leave = () => setOpen(room.all.length && !fromLook ? 'guides' : '');
  if (detail) return <Overview key={set.id} project={project} set={set} open={setOpen} leave={leave} fromLook={fromLook} />;
  return <Build key={set.id} project={project} set={set} leave={leave} />;
}

const today = (p: Project, s: SetPlan) => (p.photos[s.roomPhoto ?? 1] ?? p.photos[1] ?? Object.values(p.photos)[0])?.file;
const cover = (p: Project, s: SetPlan) =>
  s.preview ? base + s.preview : stillOf(p, s, s.steps.at(-1)!) || base + today(p, s);

export function Home({ project, open, comparison }: { project: Project; open: (id: string) => void; comparison: boolean }) {
  const person = new URLSearchParams(location.search).get('person');
  const snapped = project.id.startsWith('job-');
  const problems = project.problems?.map((s, i) => <p key={i}>{s}</p>);
  const accuracy = <p className="small">{project.accuracy.note}</p>;
  if (snapped && project.sets.every((s) => s.spec)) return <Versions project={project} open={open} person={person} notes={<>{problems}{accuracy}</>} />;
  return (
    <main className={snapped ? 'home comparisons snapped' : 'home'}>
      <section className="lead">
        {comparison && (
          <button className="crumb" onClick={() => open('')}>
            ‹ Compare looks
          </button>
        )}
        <a className="crumb" href={person ? '?person=' + encodeURIComponent(person) : './'}>
          ‹ {person ? 'Rooms' : 'People'}
        </a>
        <h1>{project.title}</h1>
        {!snapped && problems}
      </section>
      {project.sets.map((s, i) => (
        <button className={snapped ? 'lookCard' : s.preview ? 'other wide' : 'other'} key={s.id} data-set={s.id} onClick={() => open('set/' + s.id)}>
          {(s.preview || project.fallback !== 'preview' || (snapped && today(project, s))) && (
            <span className={snapped ? 'wide' : 'still'}>
              <img loading={i ? 'lazy' : 'eager'} src={cover(project, s)} alt="" onError={(e) => (e.currentTarget.hidden = true)} />
              {snapped && s.preview && <b>After</b>}
            </span>
          )}
          {snapped && s.preview && today(project, s) && (
            <span className="before">
              <img loading="lazy" src={base + today(project, s)} alt="" onError={(e) => (e.currentTarget.hidden = true)} />
              <b>Before</b>
            </span>
          )}
          <span className={snapped ? 'openLook' : undefined}>
            <em>{snapped && !s.preview ? 'Your room today' : i === 0 ? 'Recommended' : s.people === 2 ? 'Two people' : 'Solo'}</em>
            <strong>{s.name}</strong>
            <span>{s.line}</span>
            {!s.preview && s.previewNote && <b>{s.previewNote}</b>}
            {savedPlace(project.id, s) > 0 && (
              <b>
                {Math.min(s.steps.length, savedPlace(project.id, s))} of {s.steps.length} done
              </b>
            )}
          </span>
        </button>
      ))}
      {snapped ? (
        <details>
          <summary>What I could not see</summary>
          {problems}
          {accuracy}
        </details>
      ) : accuracy}
    </main>
  );
}

function DeleteRoom({ id, back }: { id: string; back: string }) {
  const [state, set] = useState<'' | 'sure' | 'busy' | 'no'>('');
  const [why, explain] = useState('');
  const go = async () => {
    set('busy');
    const problem = await fetch('./jobs/' + id, { method: 'DELETE' })
      .then(async (r) => (r.ok ? '' : (await r.json()).error || 'That did not work.'))
      .catch(() => 'No connection. Try again.');
    if (!problem) return location.replace(back);
    explain(problem);
    set('no');
  };
  if (state === 'no') return <p role="status">{why}</p>;
  if (!state) return <button className="quiet" onClick={() => set('sure')}>Delete this room</button>;
  return (
    <div className="choices">
      <button disabled={state === 'busy'} onClick={() => void go()}>Yes, take it out of the app</button>
      <button disabled={state === 'busy'} onClick={() => set('')}>Keep it</button>
    </div>
  );
}

/** A room someone just sent: what they have, the look they want, and the best this room can do. */
function Versions({ project, open, person, notes }: { project: Project; open: (id: string) => void; person: string | null; notes: ReactNode }) {
  const waiting = project.sets.filter((s) => s.pending).length;
  return (
    <main className="home versions">
      <a className="crumb" href={person ? '?person=' + encodeURIComponent(person) : './'}>
        ‹ Rooms
      </a>
      <h1>{project.title}</h1>
      {waiting > 0 && (
        <p role="status" className="drawing">
          <i /> Your plan is ready. Drawing {waiting === 1 ? 'the last picture' : waiting + ' pictures'}.
        </p>
      )}
      {project.look && (
        <a className="wanted" href={project.look.url} target="_blank" rel="noreferrer">
          <img src={base + project.look.file} alt="The look you asked for" />
          <span>
            <b>The look you want</b>
            {project.look.line}
          </span>
        </a>
      )}
      {project.sets.map((s) => {
        const light = s.spec!.find((x) => x.id === 'light')!;
        return (
          <button className="version" key={s.id} data-set={s.id} onClick={() => open('set/' + s.id)}>
            <span className="tagline">
              <b>{s.kicker}</b>
              <span>{s.cost}</span>
            </span>
            {s.preview ? (
              <img src={base + s.preview} alt={s.name + ', drawn in your room'} />
            ) : (
              <span className={s.pending ? 'sketch busy' : 'sketch'}>
                <FloorPlan project={project} set={s} />
                <em>{s.pending ? 'Drawing the picture' : s.previewNote}</em>
              </span>
            )}
            <span className="about">
              <strong>{s.name}</strong>
              <span>{s.line}</span>
              <span className="light">Main light {light.big}, {light.small}</span>
            </span>
          </button>
        );
      })}
      <details>
        <summary>What I could not see</summary>
        {notes}
        <DeleteRoom id={project.id} back={person ? '?person=' + encodeURIComponent(person) : './'} />
      </details>
    </main>
  );
}

/** One version of a snapped room: the picture, then exactly where everything goes. */
function Placed({ project, set, leave, start, place }: { project: Project; set: SetPlan; leave: () => void; start: () => void; place: number }) {
  const [broken, setBroken] = useState(false);
  const before = today(project, set);
  const missing = set.spec!.filter((s) => s.have === 'buy').map((s) => s.item!);
  return (
    <main className="home overview placed">
      <button className="crumb" onClick={leave}>
        ‹ All versions
      </button>
      {set.preview && !broken && before ? (
        <Reveal look={{ name: set.name, today: base + before, ours: base + set.preview }} onError={() => setBroken(true)} />
      ) : (
        before && <img className="preview" src={base + before} alt="Your room today" />
      )}
      <section className="lead">
        <p className="kicker">{set.kicker}</p>
        <h1>{set.name}</h1>
        <p>{set.pending ? 'The picture is on its way. The plan below is ready to use.' : (set.previewNote ?? set.line)}</p>
        {set.shot && <OnCamera src={base + set.shot} name={set.name} />}
        <h2>Where everything goes</h2>
        <FloorPlan project={project} set={set} />
        <Spots spec={set.spec!} />
        <button className="done" onClick={start}>
          {!place ? 'Set it up, step by step' : place === set.steps.length ? 'See the steps again' : `Continue, step ${place + 1} of ${set.steps.length}`}
        </button>
        <h2>{set.buy?.length ? 'Shopping list' : missing.length ? 'Still missing' : 'Nothing to buy'}</h2>
        {!!set.buy?.length && <p>{set.cost}</p>}
        {!set.buy?.length && missing.length > 0 && <p>{missing.join(', ')}</p>}
        {set.buy?.map((b, i) => (
          <a key={i} className="item" href={b.link} target="_blank" rel="noreferrer">
            <strong>{b.name}</strong>
            <span>{b.price}</span>
            <p>{b.why}</p>
          </a>
        ))}
        <p className="small">{project.accuracy.note} The picture is a preview, drawn from the same spot as your photo.</p>
      </section>
    </main>
  );
}

export function Overview({
  project,
  set,
  open,
  leave,
  fromLook,
}: {
  project: Project;
  set: SetPlan;
  open: (id: string) => void;
  leave: () => void;
  fromLook: boolean;
}) {
  const [photo, setPhoto] = useState(set.preview);
  const [mode, choose] = useState(photo ? 'Photo' : '3D');
  const before = project.id.startsWith('job-') && today(project, set);
  const noPhoto = () => {
    setPhoto(undefined);
    choose('3D');
  };
  const states = useMemo(() => roomStates(project, set), [project, set]);
  const last = set.steps.length - 1;
  const place = savedPlace(project.id, set);
  const used = new Set(
    set.steps.flatMap((s) => [s.item, ...(s.add ?? []), ...Object.keys(s.change ?? {}), ...(s.labels?.map((l) => l.on) ?? [])]),
  );
  const final = states.at(-1)!;
  const have = project.objects.filter(
    (o) => o.status === 'yours' && (used.has(o.id) || (project.fallback === 'preview' && !o.kit)) && final.objects[o.id].here,
  );
  const start = () => {
    if (place === set.steps.length) savePlace(project.id, set, 0);
    open(set.id);
  };
  if (set.spec && set.light) return <Placed project={project} set={set} leave={leave} start={start} place={place} />;
  return (
    <main className="home overview">
      <button className="crumb" onClick={leave}>
        ‹ {fromLook ? 'Back to look' : 'All sets'}
      </button>
      {mode === 'Plan' ? (
        <Plan project={project} set={set} />
      ) : mode === 'Photo' && photo && before ? (
        <Reveal look={{ name: set.name, today: base + before, ours: base + photo }} onError={noPhoto} />
      ) : mode === 'Photo' && photo ? (
        <img className="preview" src={base + photo} alt={set.name + ' concept'} onError={noPhoto} />
      ) : (
        <div className="model">
          <Picture
            project={project}
            set={set}
            base={base}
            states={states}
            at={last}
            still={photo ? base + photo : set.preview ? '' : stillOf(project, set, set.steps[last])}
            interactive
          />
        </div>
      )}
      <section className="lead">
        <div className="modes">
          {['Photo', '3D', 'Plan'].map((m) => (
            <button key={m} aria-pressed={mode === m} disabled={m === 'Photo' && !photo} onClick={() => choose(m)}>
              {m}
            </button>
          ))}
        </div>
        <p className="kicker">
          {mode === 'Photo' ? (set.previewNote ?? 'Generated preview') : mode === '3D' ? 'Drag to turn the room' : 'All distances are estimates'}
        </p>
        <h1>{set.name}</h1>
        {!set.preview && set.previewNote && <p>{set.previewNote}</p>}
        <button className="done" onClick={start}>
          {!place ? 'Start building' : place === set.steps.length ? 'See it again' : `Continue, step ${place + 1} of ${set.steps.length}`}
        </button>
        <p>{set.cost}</p>
        {set.warning && <p>{set.warning}</p>}
        {missingFor(project, set).map((o) => (
          <p key={o.id}>
            <b>{o.name}</b>: Not in your photos. {o.reason}
          </p>
        ))}
        <h2>You have</h2>
        {!have.length && <p>No gear confirmed in the photos.</p>}
        {have.map((o) => (
          <a className="proof" key={o.id} href={base + project.photos[o.photo!].file}>
            <img loading="lazy" src={base + project.photos[o.photo!].file} alt="" />
            <span>
              <strong>{o.name}</strong>
              {project.photos[o.photo!].source}
            </span>
          </a>
        ))}
        <h2>Worth buying</h2>
        {!set.buy?.length && <p>Try the shot first.</p>}
        {set.buy?.map((b, i) => (
          <div key={i} className="buy">
            {b.withPicture && <img src={base + b.withPicture} alt={b.name} />}
            <a href={b.link} target="_blank" rel="noreferrer">
              {b.name} · {b.price} estimated
            </a>
            <p>{b.why}</p>
          </div>
        ))}
        <p className="small">{project.accuracy.note}</p>
      </section>
    </main>
  );
}

function Build({ project, set, leave }: { project: Project; set: SetPlan; leave: () => void }) {
  const states = useMemo(() => roomStates(project, set), [project, set]);
  const [at, setAt] = useState(() => savedPlace(project.id, set));
  const [saved, setSaved] = useState(true);
  const [voice, setVoice] = useState(true);
  const [heard, setHeard] = useState<Heard>('off');
  const [zoom, setZoom] = useState(false);
  const total = set.steps.length;
  const step = set.steps[at] as Step | undefined;
  const line = step ?? set.finish;
  const file = voiceOf(set, step?.id ?? 'finish');

  const speak = () => void say(file, line.say).then((h) => h && setHeard(h));
  useEffect(() => {
    if (voice) speak();
    if (file && at < total) warmUp(voiceOf(set, set.steps[at + 1]?.id ?? 'finish'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);
  useEffect(() => onVoiceEnd(() => setHeard('off')), []);
  useEffect(() => () => hush(), []);

  const go = (to: number) => {
    setZoom(false);
    setSaved(savePlace(project.id, set, to));
    setAt(to);
  };
  const toggle = () => {
    setVoice(!voice);
    if (voice) hush();
    else speak();
  };

  const bar = (
    <header className="bar">
      <button onClick={leave} aria-label="Leave and keep my place">
        <Close />
      </button>
      <div className="ticks" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={at} aria-label="Steps done">
        {set.steps.map((s, i) => (
          <i key={s.id} className={i < at ? 'past' : i === at ? 'now' : ''} />
        ))}
      </div>
      <button onClick={toggle} aria-label={voice ? 'Turn the voice off' : 'Turn the voice on'}>
        {voice ? <SoundOn /> : <SoundOff />}
      </button>
    </header>
  );

  if (!step) {
    return (
      <main className="build finish">
        {bar}
        {stillOf(project, set, set.steps[total - 1]) ? (
          <img className={set.preview ? 'hero wide' : 'hero'} src={stillOf(project, set, set.steps[total - 1])} alt="The finished shot" />
        ) : (
          <Picture project={project} base={base} set={set} states={states} at={total - 1} still="" />
        )}
        <section className="panel">
          <p className="kicker">
            {set.name}, all {total} steps done
          </p>
          <h1>{set.finish.title}</h1>
          <p className="detail">{set.finish.detail}</p>
          <button className="done" onClick={leave}>
            Back to my sets
          </button>
          <button className="quiet" onClick={() => go(0)}>
            Go through it again
          </button>
        </section>
      </main>
    );
  }

  const proof = proofFor(project, step);
  return (
    <main className={`build ${step.shot ? 'shot' : ''}`}>
      {projectId.startsWith('job-') && set.preview ? (
        <img className="hero wide" src={base + set.preview} alt={set.name + ' preview'} />
      ) : (
        <Picture project={project} base={base} set={set} states={states} at={at} still={stillOf(project, set, step)} />
      )}
      {bar}
      <section className="panel" aria-live="polite">
        <div className="top">
          <p className="kicker">{step.shot ? 'What your phone sees' : `Step ${at + 1} of ${total}`}</p>
          <button className={`replay ${heard}`} onClick={speak} aria-label="Say it again">
            <Replay />
            {heard === 'needs-tap' ? 'Tap to hear it' : 'Hear it'}
          </button>
        </div>
        <h1>{step.title}</h1>
        <p className="detail">{step.detail}</p>
        <div className="truth">
          {proof?.yours && (
            <button className="proof" onClick={() => setZoom(true)} aria-label={`See your ${proof.name.toLowerCase()} in ${proof.source}`}>
              <img src={base + proof.file} alt="" />
              <span>
                <strong>{proof.name}</strong>In your {proof.source!.toLowerCase()}
              </span>
            </button>
          )}
          {proof && !proof.yours && (
            <p className="proof missing">
              <Missing />
              <span>
                <strong>{proof.name}</strong>Not in your photos
              </span>
            </p>
          )}
          {step.estimate && (
            <p className="estimate">
              <strong>Estimate</strong>
              {step.estimate}
            </p>
          )}
        </div>
        <div className="actions">
          {at > 0 && (
            <button className="back" onClick={() => go(at - 1)} aria-label="Back one step">
              <Back />
            </button>
          )}
          <button className="done" onClick={() => go(at + 1)}>
            <Check />
            Done
          </button>
        </div>
        {!saved && <p className="small">This browser is not saving your place.</p>}
      </section>
      {zoom && proof?.file && (
        <button className="zoom" onClick={() => setZoom(false)} aria-label="Close the photo">
          <img src={base + proof.file} alt={`${proof.name} in ${proof.source}`} />
          <span>
            {proof.name}, {proof.source!.toLowerCase()}. Tap to close.
          </span>
        </button>
      )}
    </main>
  );
}

export function mount(root: HTMLElement) {
  createRoot(root).render(<App />);
}
