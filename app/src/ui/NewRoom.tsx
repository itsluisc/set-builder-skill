import { createRoot } from 'react-dom/client';
import { useEffect, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import type { Person, RoomLink } from '../main';
import { LIMIT, shotsFrom, type Shot } from '../media';
import { Close } from './icons';

type Job = { id: string; name: string; person: string; phase: string; message: string; plan?: number };

type ShotsProps = { what: string; shots: Shot[]; change: Dispatch<SetStateAction<Shot[]>>; space: number; reading: boolean; busy: (on: boolean) => void };

function Shots({ what, shots, change, space, reading, busy }: ShotsProps) {
  const [note, tell] = useState('');
  const add = async (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    busy(true);
    tell('Reading what you picked');
    const { shots: found, unread, left } = await shotsFrom(files, space);
    change((now) => [...now, ...found]); // one may have been removed while this was reading
    tell(
      [unread && 'Could not read ' + unread + ' of them. Try another.', left && 'Kept the first ' + found.length + ', that is plenty.'].filter(Boolean).join(' '),
    );
    busy(false);
  };
  const full = space <= 0;
  return (
    <>
      <div className={shots.length ? 'choices camera more' : 'choices camera'}>
        <label>
          {what}
          <input type="file" accept="image/*,video/*" capture="environment" disabled={reading || full} onChange={(e) => void add(e.currentTarget)} />
        </label>
        <label>
          From my photos
          <input type="file" accept="image/*,video/*" multiple disabled={reading || full} onChange={(e) => void add(e.currentTarget)} />
        </label>
      </div>
      <p role="status" className="small">
        {note || (full && shots.length ? 'That is plenty. Tap one to remove it.' : '')}
      </p>
      {!!shots.length && (
        <div className="shots">
          {shots.map((shot, i) => (
            <button
              type="button"
              key={shot.url}
              aria-label={'Remove picture ' + (i + 1)}
              onClick={() => {
                URL.revokeObjectURL(shot.url);
                change((now) => now.filter((s) => s !== shot));
              }}
            >
              <img src={shot.url} alt="" />
              <Close />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

const done: Record<string, number> = { sending: 12, queued: 22, looking: 92 };

function NewRoom({ person, slot, job }: { person: Person; slot?: RoomLink; job?: string }) {
  const [photos, setPhotos] = useState<Shot[]>([]);
  const [gear, setGear] = useState<Shot[]>([]);
  const [reading, setReading] = useState(false);
  const [look, setLook] = useState('');
  const [wanted, setWanted] = useState<Shot[]>([]);
  const [count, setCount] = useState(1);
  const space = LIMIT - photos.length - gear.length - wanted.length;
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [id, setId] = useState(job);
  const [phase, setPhase] = useState('');
  const rooms = '?person=' + person.id;
  /** Stay on this room without losing the guest pass, so the page can still be shared. */
  const stay = (job?: string) => {
    const query = new URLSearchParams(location.search);
    query.set('new', slot?.id ?? '');
    if (job) query.set('job', job);
    else query.delete('job');
    history.replaceState(null, '', '?' + query);
  };
  useEffect(() => {
    if (!id) return;
    if (!/^job-[a-f0-9-]{36}$/.test(id)) {
      setError('Room not found.');
      setId(undefined);
      return;
    }
    let active = true;
    let timer: number;
    const poll = async () => {
      try {
        const response = await fetch('./jobs/' + id, { cache: 'no-store' });
        if (response.status === 400 || response.status === 404) {
          setId(undefined);
          return setError('Room not found.');
        }
        if (!response.ok) throw Error();
        const row: Job = await response.json();
        if (!active) return;
        // The plan is worth opening right away. The pictures arrive on that page.
        if (row.phase === 'ready' || row.plan) return location.replace(rooms + '&project=' + id);
        if (row.phase === 'failed') {
          setError(row.message);
          setStatus('');
          setId(undefined);
          stay();
          return;
        }
        setPhase(row.phase);
        setStatus(row.message);
        setError('');
        timer = window.setTimeout(poll, 1000);
      } catch {
        // A phone drops its signal walking around. Keep trying.
        if (active) {
          setError('No connection. Your room is safe, still trying.');
          timer = window.setTimeout(poll, 2500);
        }
      }
    };
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    window.scrollTo(0, 0);
    if (!photos.length) return setError('Add a photo or a video of the room first.');
    const data = new FormData(e.currentTarget);
    data.set('person', person.id);
    data.set('room', slot?.id ?? '');
    const name = slot?.name ?? (String(data.get('name') ?? '').trim() || 'New room');
    if (!slot) data.set('name', name);
    photos.forEach((s) => data.append('photo', s.blob, 'room.jpg'));
    gear.forEach((s) => data.append('gearPhoto', s.blob, 'gear.jpg'));
    wanted.forEach((s) => data.append('lookPhoto', s.blob, 'look.jpg'));
    setPhase('sending');
    setStatus('Sending your room');
    try {
      const res = await fetch('./jobs?' + new URLSearchParams({ person: person.id, room: slot?.id ?? '', name }), { method: 'POST', headers: { 'X-Set-Builder': 'room' }, body: data });
      const result = await res.json();
      if (!res.ok || !result.id) {
        setStatus('');
        setError(result.error || 'The worker did not start.');
        return;
      }
      stay(result.id);
      setStatus(result.message);
      setId(result.id);
    } catch {
      setStatus('');
      setError('That did not send. Check your signal and tap Send again.');
    }
  }
  return (
    <>
      <a className="crumb" href={rooms}>
        ‹ {person.name}
      </a>
      <h1>{slot?.name ?? 'New room'}</h1>
      {(status || id) && (
        <>
          <h2 role="status">{status || 'Checking your room'}</h2>
          <div className="progress">
            <i data-long={phase === 'looking' || undefined} style={{ width: (done[phase] ?? 6) + '%' }} />
          </div>
          {phase === 'sending' ? (
            <p>Keep this page open until it is sent.</p>
          ) : (
            <p>Your plan opens in about 20 seconds, the pictures follow. You can close this page. Your room will be under {person.name}.</p>
          )}
          {!!photos.length && (
            <div className="shots">
              {photos.map((s) => (
                <img key={s.url} src={s.url} alt="" />
              ))}
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <form hidden={!!status || !!id} onSubmit={submit}>
        <h2>1. The room</h2>
        <p>Turn the lights on. Stand in each corner, step back and get as much of the room in as you can. A slow video works too.</p>
        <Shots what="Take photo or video" shots={photos} change={setPhotos} space={space} reading={reading} busy={setReading} />

        <h2>2. What you have</h2>
        <p>Snap the mic, the lights, the camera. Or just type it.</p>
        <Shots what="Snap your gear" shots={gear} change={setGear} space={space} reading={reading} busy={setReading} />
        <input type="text" name="gear" aria-label="Your gear in words" maxLength={600} placeholder="Shure mic, one small light" />

        <h2>3. The look you want</h2>
        <p>A name, a YouTube link or a picture. Leave it empty and I pick.</p>
        <input type="text" name="inspiration" id="look" aria-label="The look you want" value={look} onChange={(e) => setLook(e.target.value)} placeholder="A show or a person you like" maxLength={600} />
        <Shots what="Snap a picture of it" shots={wanted} change={setWanted} space={Math.min(space, 2 - wanted.length)} reading={reading} busy={setReading} />

        {!slot && (
          <label>
            Room name
            <input name="name" type="text" maxLength={50} placeholder="Living room" />
          </label>
        )}
        <div className="choices">
          <label>
            <input type="radio" name="count" value="1" checked={count === 1} onChange={() => setCount(1)} />
            One person
          </label>
          <label>
            <input type="radio" name="count" value="2" checked={count === 2} onChange={() => setCount(2)} />
            Two people
          </label>
        </div>
        <button className="done" disabled={reading}>
          {reading ? 'Reading' : 'Build my sets'}
        </button>
        <p className="small">Pictures go to private storage and the owner’s Mac, then to Codex, ChatGPT and Grok to plan and draw. Keep faces and private screens out. A name you type is searched on YouTube.</p>
      </form>
    </>
  );
}

export function mount(main: HTMLElement, person: Person, slot?: RoomLink, job?: string) {
  createRoot(main).render(<NewRoom person={person} slot={slot} job={job} />);
}
