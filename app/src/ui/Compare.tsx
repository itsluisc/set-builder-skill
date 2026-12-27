import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  address,
  filters,
  matching,
  readBrowse,
  scores,
  steps,
  thumb,
  views,
  type Browse,
  type Choices,
  type Filter,
  type Look,
  type RoomLooks,
  type View,
} from '../looks';
import { Back, Check, Close, Heart } from './icons';

const watch = ({ theirs: { at } }: Look) => (at ? 'Watch at ' + at.replace(/^about (.*)$/, '$1 (approx.)') : 'Watch video');
const price = (look: Look) => (look.buy.usd ? 'About $' + look.buy.usd + ' to upgrade' : '$0');
const link = (url: string) => (/^https:\/\//i.test(url) ? url : undefined);

type Open = string | ((view: View) => void);
/** A picture you can tap, as a link or a button. */
function Tap({ open, view, label, className, pressed, children }: { open: Open; view: View; label?: string; className?: string; pressed?: boolean; children: ReactNode }) {
  if (typeof open === 'string')
    return (
      <a className={className} href={view === 'ours' ? open : open + '&view=' + view} aria-label={label}>
        {children}
      </a>
    );
  return (
    <button className={className} aria-label={label} aria-pressed={pressed} onClick={() => open(view)}>
      {children}
    </button>
  );
}

export function Reference({ look, large = false, eager = false, open }: { look: Look; large?: boolean; eager?: boolean; open?: Open }) {
  const { creator, theirs } = look;
  const [src, show] = useState(link(theirs.big || theirs.img));
  const retry = () => show(src === theirs.big && src !== theirs.img ? link(theirs.img) : undefined);
  if (!src)
    return (
      <a className="noStill" href={link(theirs.url)} target="_blank" rel="noreferrer">
        <strong>{creator}</strong>
        <span>{watch(look)}</span>
      </a>
    );
  const still = (
    <img
      src={src}
      alt={creator + ' set'}
      loading={large || eager ? 'eager' : 'lazy'}
      referrerPolicy="no-referrer"
      onError={retry}
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth <= 120) retry();
      }}
    />
  );
  if (!open)
    return (
      <span className="reference">
        {still}
        <a className="watch" href={link(theirs.url)} target="_blank" rel="noreferrer">
          <strong>{creator}</strong>
          <span>{watch(look)}</span>
        </a>
      </span>
    );
  return (
    <Tap open={open} view="theirs" label={'See ' + creator + ' larger'}>
      {still}
      <b>{creator}</b>
    </Tap>
  );
}

/** One picture of a look. The two photos of the room are ours, the inspiration is a still from the video. */
function Shot({ look, view, open, eager = false, large = false }: { look: Look; view: View; open: Open; eager?: boolean; large?: boolean }) {
  if (view === 'theirs') return <Reference look={look} eager={eager} open={open} />;
  const file = look[view];
  return (
    <Tap open={open} view={view} className={large ? 'wide' : undefined} label={'See ' + views[view].toLowerCase() + ' larger, ' + look.name}>
      <img src={large ? file : thumb(file)} alt="" loading={eager ? 'eager' : 'lazy'} />
      <b>{view === 'today' ? 'Before' : 'After'}</b>
    </Tap>
  );
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
export function sliderStep(value: number, key: string) {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return clamp(value + 5);
    case 'ArrowLeft':
    case 'ArrowDown':
      return clamp(value - 5);
    case 'PageUp':
      return clamp(value + 10);
    case 'PageDown':
      return clamp(value - 10);
    case 'Home':
      return 0;
    case 'End':
      return 100;
    default:
      return undefined;
  }
}

export function Reveal({ look, onError }: { look: Pick<Look, 'name' | 'ours' | 'today'>; onError?: () => void }) {
  const [percent, move] = useState(45);
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    move(clamp((100 * (e.clientX - rect.left)) / rect.width));
  };
  return (
    <div
      className="reveal"
      role="slider"
      tabIndex={0}
      aria-label="Compare your room today with your new look"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={percent + '% today, ' + (100 - percent) + '% new look'}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e);
      }}
      onKeyDown={(e) => {
        const next = sliderStep(percent, e.key);
        if (next !== undefined) {
          e.preventDefault();
          move(next);
        }
      }}
    >
      <img src={look.ours} alt={look.name + ' preview'} draggable={false} onError={onError} />
      <img src={look.today} alt="Room before setup" draggable={false} onError={onError} style={{ clipPath: 'inset(0 ' + (100 - percent) + '% 0 0)' }} />
      <span className="divider" style={{ left: percent + '%' }}>
        <i>
          <Back />
          <Back />
        </i>
      </span>
      <b hidden={percent < 24}>Your room today</b>
      <b hidden={percent > 76}>Your new look</b>
    </div>
  );
}

function CreatorSheet({ names, selected, choose }: { names: string[]; selected: string; choose: (name: string) => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="who" aria-haspopup="dialog" onClick={() => sheet.current?.showModal()}>
        <span>{selected || 'Creator'}</span>
        <Back />
      </button>
      <dialog
        ref={sheet}
        className="creators"
        aria-label="Choose a creator"
        onClick={(e) => {
          if (e.target === e.currentTarget) sheet.current?.close();
        }}
      >
        <div>
          <header>
            <h2>Creator</h2>
            <button aria-label="Close" onClick={() => sheet.current?.close()}>
              <Close />
            </button>
          </header>
          {['', ...names].map((name) => (
            <button
              key={name}
              aria-pressed={selected === name}
              onClick={() => {
                sheet.current?.close();
                choose(name);
              }}
            >
              {name || 'All creators'}
              {name === selected && <Check />}
            </button>
          ))}
        </div>
      </dialog>
    </>
  );
}

function Setup({ look, open }: { look: Look; open: (id: string) => void }) {
  const [expanded, expand] = useState(false);
  if (look.set)
    return (
      <button className="quiet" onClick={() => open('set/' + look.set)}>
        Set it up step by step
      </button>
    );
  return (
    <>
      <button className="quiet" aria-expanded={expanded} onClick={() => expand(!expanded)}>
        {expanded ? 'Hide steps' : 'Show me the steps'}
      </button>
      {expanded && (
        <ol className="shortSteps">
          {steps(look.free).map((step, i) => (
            <li key={i}>{step}</li>
          ))}
          <li>Set the camera at eye level. Check the edges of the frame.</li>
          <li>Record ten seconds. Check the eyes, listen for echo and save a reset photo.</li>
        </ol>
      )}
    </>
  );
}

function Detail({
  look,
  view,
  see,
  choices,
  update,
  persistent,
  back,
  next,
  open,
}: {
  look: Look;
  view: View;
  see: (view: View) => void;
  choices: Choices;
  update: (value: Choices) => void;
  persistent: boolean;
  back: () => void;
  next: (direction: number) => void;
  open: (id: string) => void;
}) {
  const [buy, spend] = useState(false);
  const tabs = ['Free now', 'Spend to upgrade'];
  const saved = choices.saved.includes(look.id);
  const picked = choices.picked === look.id;
  return (
    <main
      className="home lookDetail"
      onKeyDown={(e) => {
        if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.key === 'ArrowRight') next(1);
        if (e.key === 'ArrowLeft') next(-1);
      }}
    >
      <nav className="lookNav">
        <button className="crumb" onClick={back}>
          <Back /> Looks
        </button>
        <button aria-label="Previous look" onClick={() => next(-1)}>
          <Back />
        </button>
        <button aria-label="Next look" onClick={() => next(1)}>
          Next <Back />
        </button>
      </nav>
      <h1>{look.name}</h1>
      <div className={view === 'theirs' ? 'largeStill' : 'wholeStill'}>
        {view === 'theirs' ? <Reference look={look} large /> : <img src={look[view]} alt={views[view] + ', ' + look.name} />}
      </div>
      <div className="pair">
        {(Object.keys(views) as View[])
          .filter((v) => v !== view)
          .map((v) => (
            <Shot key={v} look={look} view={v} open={see} eager />
          ))}
      </div>
      <section className="lead">
        <p>
          <strong>What to copy: </strong>
          {look.copy}
        </p>
        <div className="modes" role="tablist" aria-label="Setup options">
          {tabs.map((title, i) => (
            <button
              key={title}
              role="tab"
              id={'cost-' + i}
              aria-selected={Number(buy) === i}
              tabIndex={Number(buy) === i ? 0 : -1}
              aria-controls="setup-cost"
              onClick={() => spend(i === 1)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  e.preventDefault();
                  spend(!buy);
                  document.getElementById('cost-' + (1 - i))?.focus();
                }
              }}
            >
              {title}
            </button>
          ))}
        </div>
        <p id="setup-cost" role="tabpanel" aria-labelledby={'cost-' + Number(buy)}>
          {buy ? (
            <>
              <strong>Estimate: ${look.buy.usd}.</strong> {look.buy.text}
            </>
          ) : (
            look.free
          )}
        </p>
        <div className="rating">
          {(Object.keys(scores) as (keyof typeof scores)[]).map((k) => (
            <label key={k}>
              {scores[k]}
              <meter min={0} max={5} value={look.score[k]} />
              {look.score[k]}/5
            </label>
          ))}
          <p>{look.why}</p>
        </div>
        <div className="chooseLook">
          <button
            aria-pressed={saved}
            onClick={() => update({ ...choices, saved: saved ? choices.saved.filter((id) => id !== look.id) : [...choices.saved, look.id] })}
          >
            <Heart />
            {saved ? 'Saved' : 'Save'}
          </button>
          <button className="done" aria-pressed={picked} onClick={() => update({ ...choices, picked: picked ? '' : look.id })}>
            {picked ? (
              <>
                <Check />
                Picked
              </>
            ) : (
              'Pick this look'
            )}
          </button>
        </div>
        {!persistent && <p role="status">Storage is blocked. Choices last until you leave this page.</p>}
        <Setup look={look} open={open} />
        <h2>Slide to compare</h2>
        <Reveal look={look} />
        <p className="small">Your new look is a preview, not a photo. Check the gear, fit and lighting in your room.</p>
        <button className="quiet" onClick={() => next(1)}>
          Next look ›
        </button>
      </section>
    </main>
  );
}

export function LookCard({
  look,
  eager,
  saved,
  top = false,
  save,
  open,
}: {
  look: Look;
  eager: boolean;
  saved: boolean;
  top?: boolean;
  save?: () => void;
  open: Open;
}) {
  return (
    <article className="lookCard" id={'look-' + look.id}>
      <Shot look={look} view="ours" open={open} eager={eager} large />
      <div className="pair">
        <Shot look={look} view="today" open={open} eager={eager} />
        <Shot look={look} view="theirs" open={open} eager={eager} />
      </div>
      <div className="lookWords">
        <Tap open={open} view="ours" className="openLook">
          {top && <em>Top pick</em>}
          <strong>{look.name}</strong>
          <span>{look.copy}</span>
          <span>{price(look)}</span>
        </Tap>
        {save ? (
          <button className="heart" aria-label={(saved ? 'Saved, ' : 'Save ') + look.name} aria-pressed={saved} onClick={save}>
            <Heart />
          </button>
        ) : (
          saved && (
            <span className="heart" data-saved>
              <Heart />
            </span>
          )
        )}
      </div>
    </article>
  );
}

export type RoomTab = { name: string; project: string };
export function Compare({
  room,
  rooms = [],
  choices,
  update,
  persistent,
  open,
}: {
  room: RoomLooks;
  rooms?: RoomTab[];
  choices: Choices;
  update: (value: Choices) => void;
  persistent: boolean;
  open: (id: string) => void;
}) {
  const [state, set] = useState(() => readBrowse(location.search));
  useEffect(() => {
    const read = () => set(readBrowse(location.search));
    addEventListener('popstate', read);
    return () => removeEventListener('popstate', read);
  }, []);
  // Coming back from a look lands on the same spot in the feed.
  const spot = useRef({ id: '', y: 0 });
  useLayoutEffect(() => {
    const { id, y } = spot.current;
    if (!state.look && id) document.getElementById('look-' + id)?.scrollIntoView({ block: 'start' });
    else window.scrollTo(0, state.look ? 0 : y);
  }, [state]);
  useEffect(() => {
    history.scrollRestoration = 'manual';
    return () => {
      history.scrollRestoration = 'auto';
    };
  }, []);
  const go = (patch: Partial<Browse>, replace = true) => {
    const target = { ...state, ...patch };
    const url = address(location.search, target);
    if (replace) history.replaceState(target.look ? history.state : null, '', url);
    else history.pushState({ fromRoom: true }, '', url);
    set(target);
  };
  const filterBy = (patch: Partial<Browse>) => {
    spot.current = { id: '', y: 0 };
    go(patch);
  };
  const show = (look: Look, view: View = 'ours') => {
    spot.current = { id: '', y: window.scrollY };
    go({ look: look.id, view }, false);
  };
  const flip = (id: string) => update({ ...choices, saved: choices.saved.includes(id) ? choices.saved.filter((s) => s !== id) : [...choices.saved, id] });
  const list = matching(room, state, choices.saved);
  const current = room.all.find((l) => l.id === state.look);
  if (current) {
    const sequence = list.includes(current) && list.length > 1 ? list : room.all;
    const next = (dir: number) => {
      const index = (sequence.indexOf(current) + dir + sequence.length) % sequence.length;
      spot.current = { id: sequence[index].id, y: 0 };
      go({ look: sequence[index].id, view: 'ours' });
    };
    return (
      <Detail
        key={current.id}
        look={current}
        view={state.view}
        see={(view) => go({ view })}
        choices={choices}
        persistent={persistent}
        update={update}
        back={() => (history.state?.fromRoom ? history.back() : go({ look: '', view: 'ours' }))}
        next={next}
        open={open}
      />
    );
  }
  const person = new URLSearchParams(location.search).get('person');
  const picked = room.all.find((l) => l.id === choices.picked);
  const names = [...new Set(room.all.map((l) => l.creator))].sort();
  const useful = (Object.keys(filters) as Filter[]).filter((k) => {
    const found = matching(room, { ...state, creator: '', filter: k }, []).length;
    return k === 'all' || k === 'saved' || (found > 0 && found < room.all.length);
  });
  const here = new URLSearchParams(location.search).get('project');
  const place = rooms.findIndex((r) => r.project === here);
  const next = rooms.length > 1 ? rooms[(place + 1) % rooms.length] : undefined;
  const roomLink = (project: string) => '?' + new URLSearchParams({ project, ...(person ? { person } : {}) });
  const roomName =
    ({ studio: 'studio', living: 'living room', bedroom: 'bedroom' } as Record<string, string>)[room.all[0].room] ?? 'room';
  return (
    <main className="home comparisons">
      <nav className="lookNav">
        <a className="crumb" href={person ? '?person=' + encodeURIComponent(person) : './'}>
          <Back />
          {person ? 'Rooms' : 'People'}
        </a>
        <a className="newRoom" href={person ? '?person=' + encodeURIComponent(person) + '&new=' : './?add=1'}>
          New room
        </a>
      </nav>
      {rooms.length > 1 && (
        <nav className="roomTabs" aria-label="Rooms">
          {rooms.map((r) => (
            <a key={r.project} href={roomLink(r.project)} aria-current={r.project === here ? 'page' : undefined}>
              {r.name}
            </a>
          ))}
        </nav>
      )}
      <h1>
        {room.all.length} {room.all.length === 1 ? 'look' : 'looks'} for your {roomName}
      </h1>
      {picked && (
        <button className="picked" onClick={() => show(picked)}>
          <Check />
          You picked {picked.name}
        </button>
      )}
      {!persistent && <p role="status">Storage is blocked. Choices last until you leave this page.</p>}
      <div className="filterBar">
        <CreatorSheet names={names} selected={state.creator} choose={(creator) => filterBy({ creator })} />
        <div className="chips">
          {useful.map((k) => (
            <button
              key={k}
              aria-pressed={state.filter === k}
              onClick={(e) => {
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' });
                filterBy({ filter: k });
              }}
            >
              {filters[k]}
            </button>
          ))}
        </div>
      </div>
      {!list.length && (
        <div className="empty">
          <p>{state.filter === 'saved' && !choices.saved.length ? 'Tap the heart on a look to keep it here.' : 'No looks match those filters.'}</p>
          <button className="quiet" onClick={() => filterBy({ filter: 'all', creator: '' })}>
            Show all looks
          </button>
        </div>
      )}
      {list.map((look, i) => (
        <LookCard
          key={look.id}
          look={look}
          eager={i === 0}
          top={room.best.includes(look)}
          saved={choices.saved.includes(look.id)}
          save={() => flip(look.id)}
          open={(view) => show(look, view)}
        />
      ))}
      {next && (
        <a className="tile" href={roomLink(next.project)}>
          <strong>Next: {next.name}</strong>
          <span>›</span>
        </a>
      )}
      <button className="quiet" onClick={() => open('guides')}>
        All setup guides
      </button>
    </main>
  );
}
