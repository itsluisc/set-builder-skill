export const scores = {
  standsOut: 'Stands out',
  faces: 'Light on faces',
  fast: 'Quick setup',
  cheap: 'Low cost',
  fit: 'Fits the room',
};

export type Look = {
  id: string;
  project: string;
  room: string;
  people: 1 | 2;
  name: string;
  creator: string;
  theirs: { img: string; big?: string; url: string; at: string };
  ours: string;
  today: string;
  copy: string;
  free: string;
  buy: { text: string; usd: number };
  score: Record<keyof typeof scores, number>;
  total: number;
  why: string;
  group: 'window' | null;
  set: string | null;
};

type Catalog = { best: Record<string, string[]>; looks: Look[] };
export type Choices = { saved: string[]; picked: string };
export const thumb = (path: string) => path.replace(/\.jpg$/, '-s.jpg');

// Missing or mid-refresh catalog: leave the original set browser available.
export async function loadLooks(): Promise<Catalog> {
  try {
    const response = await fetch('./looks.json', { cache: 'no-cache' });
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data?.looks) && data.best) return data;
    }
  } catch {
    /* optional catalog */
  }
  return { looks: [], best: {} };
}

export function forRoom(data: Catalog, project: string) {
  const all = data.looks.filter((l) => l.project === project).sort((a, b) => b.total - a.total);
  const ranked = (data.best[project] ?? []).map((id) => all.find((l) => l.id === id)).filter((l): l is Look => !!l);
  const best = [...new Set([...ranked, ...all])].slice(0, 3);
  // One feed, best first. No separate row to swipe.
  return { all: [...new Set([...best, ...all])], best };
}
export type RoomLooks = ReturnType<typeof forRoom>;

export const filters = {
  all: 'All',
  saved: 'Saved',
  free: 'Free now',
  window: 'Window ideas',
  solo: 'One person',
  pair: 'Two people',
};
export type Filter = keyof typeof filters;
/** The three pictures of a look. Each one opens the look with that picture large. */
export const views = { ours: 'Your new look', today: 'Your room today', theirs: 'Inspiration' };
export type View = keyof typeof views;
export type Browse = { filter: Filter; creator: string; look: string; view: View };

export function readBrowse(search: string): Browse {
  const params = new URLSearchParams(search);
  const filter = params.get('filter') ?? '';
  const view = params.get('view') ?? '';
  return {
    filter: Object.hasOwn(filters, filter) ? (filter as Filter) : 'all',
    creator: params.get('creator') ?? '',
    look: params.get('look') ?? '',
    view: Object.hasOwn(views, view) ? (view as View) : 'ours',
  };
}

export function address(search: string, state: Browse) {
  const params = new URLSearchParams(search);
  for (const [key, value] of Object.entries(state)) {
    if (!value || (key === 'filter' && value === 'all') || (key === 'view' && value === 'ours')) params.delete(key);
    else params.set(key, value);
  }
  return '?' + params;
}

export function matching(room: RoomLooks, { filter, creator }: Browse, saved: string[]) {
  return room.all.filter((l) => {
    if (creator && l.creator !== creator) return false;
    switch (filter) {
      case 'free':
        return l.buy.usd === 0;
      case 'solo':
        return l.people === 1;
      case 'pair':
        return l.people === 2;
      case 'window':
        return l.group === 'window';
      case 'saved':
        return saved.includes(l.id);
      case 'all':
        return true;
    }
  });
}

export function loadChoices(project: string): Choices {
  try {
    const data = JSON.parse(localStorage.getItem('looks/' + project) ?? 'null');
    if (Array.isArray(data?.saved) && data.saved.every((id: unknown) => typeof id === 'string') && typeof data.picked === 'string') return data;
  } catch {
    /* Private browsing or unreadable data */
  }
  return { saved: [], picked: '' };
}

export function storeChoices(project: string, choices: Choices) {
  try {
    localStorage.setItem('looks/' + project, JSON.stringify(choices));
    return true;
  } catch {
    return false;
  }
}

export function steps(text: string) {
  return text
    .split(/(?:[.!?;]|,(?!\s*(?:then|and|but)\b))\s+|\s+then\s+/i)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s[0].toUpperCase() + s.slice(1).replace(/\.$/, ''));
}
