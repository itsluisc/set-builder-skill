import './ui/app.css';
import { forRoom, loadLooks, thumb } from './looks';
import { lastPerson, rememberPerson } from './person';

export type RoomLink = { id?: string; name: string; project?: string };
export type Person = { id: string; name: string; note?: string; sharingNote?: string; rooms: RoomLink[] };
const root = document.getElementById('root')!;
const query = new URLSearchParams(location.search);

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', style = '') {
  const el = document.createElement(tag);
  el.className = style;
  el.textContent = text;
  return el;
}

function picture(tile: HTMLElement, src: string, eager: boolean) {
  const photo = node('img');
  photo.alt = '';
  photo.loading = eager ? 'eager' : 'lazy';
  photo.onerror = () => {
    photo.hidden = true;
  };
  photo.src = src.startsWith('projects/job-') ? src : thumb(src);
  tile.prepend(photo);
}

// Online, put this person's guest pass in the address, so sharing the page from any browser just works.
if (query.has('person') && !query.has('g'))
  void fetch('./share?person=' + encodeURIComponent(query.get('person')!))
    .then((r) => (r.ok ? r.json() : null))
    .then((pass) => {
      if (!pass?.g) return;
      const url = new URL(location.href);
      url.searchParams.set('g', pass.g);
      history.replaceState(history.state, '', url);
    })
    .catch(() => {
      /* The phone server has no guest passes. */
    });

// Keep React and the room renderer out of the first tap.
async function start() {
  if (query.has('project')) {
    const { mount } = await import('./ui/App');
    return mount(root);
  }
  const people: Person[] = await (await fetch('./people.json')).json();
  // A guest only has one person, so skip the list.
  const selected = people.length === 1 && !query.has('add') ? people[0] : people.find((p) => p.id === query.get('person'));
  const main = node('main', '', 'home picker');
  root.replaceChildren(main);
  const link = (href: string, name: string, subtitle = '') => {
    const a = node('a', '', 'tile');
    a.href = href;
    const title = node('span');
    title.append(node('strong', name));
    if (subtitle) title.append(node('small', subtitle));
    a.append(title, node('span', '›'));
    main.append(a);
    return a;
  };
  if (!selected) {
    if (query.has('add')) {
      const home = node('a', '‹ People', 'crumb');
      home.href = './';
      main.append(home, node('h1', 'Whose room?'));
      const form = node('form', '', 'newPerson');
      const name = node('input');
      Object.assign(name, { type: 'text', placeholder: 'Someone new', maxLength: 40, autocomplete: 'off' });
      name.setAttribute('aria-label', 'Name of someone new');
      const go = node('button', 'Start', 'done');
      const problem = node('p', '', 'small');
      problem.setAttribute('role', 'status');
      form.append(name, go, problem);
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (!name.value.trim()) return name.focus();
        go.disabled = true;
        const made = await fetch('./people', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Set-Builder': 'person' }, body: JSON.stringify({ name: name.value }) })
          .then((r) => r.json())
          .catch(() => ({ error: 'No connection. Try again.' }));
        if (made.id) return location.assign('?person=' + made.id + '&new=');
        go.disabled = false;
        problem.textContent = made.error ?? 'That did not work. Try again.';
      };
      main.append(form);
      for (const p of people) link('?person=' + p.id + '&new=', p.name);
      return;
    }
    const last = lastPerson();
    const heading = node('h1', 'Who’s filming?');
    main.append(node('p', 'Set Builder', 'kicker'), heading);
    // The thing you do at someone's place comes first.
    link('?add=1', 'New room', 'Snap a room, get three sets').classList.add('first');
    const feed = (p: Person) => p.rooms.find((r) => r.project)?.project;
    const tiles = people.map((p) => link((feed(p) ? '?project=' + feed(p) + '&person=' : '?person=') + p.id, p.name, [p.note, p.id === last && 'Last opened'].filter(Boolean).join(' · ')));
    const data = await loadLooks();
    people.forEach((p, i) => {
      for (const room of p.rooms) {
        if (!room.project) continue;
        const [look] = forRoom(data, room.project).best;
        if (!look) continue;
        tiles[i].classList.add('personTile');
        picture(tiles[i], look.ours, i === 0);
        break;
      }
    });
    return;
  }
  rememberPerson(selected.id);
  const home = node('a', '‹ People', 'crumb');
  home.href = './';
  if (people.length > 1) main.append(home);
  main.append(node('h1', selected.name));
  if (selected.sharingNote && people.length > 1) main.append(node('p', selected.sharingNote, 'small'));
  if (query.has('new')) {
    const { mount } = await import('./ui/NewRoom');
    return mount(
      main,
      selected,
      selected.rooms.find((r) => r.id === query.get('new')),
      query.get('job') ?? undefined,
    );
  }
  link('?person=' + selected.id + '&new=', 'New room', 'Snap a room, get three sets').classList.add('first');
  type Saved = { id: string; person: string; room: string; phase: string; name: string; message: string; plan?: number };
  const catalog = loadLooks();
  const saved: Saved[] = await fetch('./jobs', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);
  const mine = saved.filter((j) => j.person === selected.id);
  for (const j of mine) {
    const open = j.phase === 'ready' || !!j.plan;
    const url = '?person=' + selected.id + (open ? '&project=' + j.id : '&new=' + j.room + '&job=' + j.id);
    const tile = link(url, j.name, j.phase === 'ready' ? 'Three sets' : j.message);
    if (open) {
      tile.classList.add('roomTile');
      picture(tile, 'projects/' + j.id + '/preview-1.jpg', false);
    }
  }
  const data = await catalog;
  for (const [i, room] of selected.rooms.entries()) {
    if (!room.project && room.id && mine.some((j) => j.room === room.id && j.phase !== 'failed')) continue;
    const { all, best } = forRoom(data, room.project ?? '');
    const tile = link(
      room.project ? '?project=' + room.project + '&person=' + selected.id : '?person=' + selected.id + '&new=' + room.id,
      room.name,
      best.length ? all.length + (all.length === 1 ? ' look' : ' looks') : room.project ? 'See sets' : 'Add photos of this room',
    );
    if (best.length) {
      tile.classList.add('roomTile');
      picture(tile, best[0].ours, i === 0);
    }
  }
}
start().catch(() => (root.textContent = 'Could not open Set Builder. Try again.'));
