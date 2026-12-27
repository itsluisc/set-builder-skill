import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, expect, it, vi } from 'vitest';
import { problemsIn } from '../src/project';
import { snapped } from './snapped';

vi.stubGlobal('location', { search: '?project=' + snapped.id });
afterAll(() => vi.unstubAllGlobals());
const { Home, Overview } = await import('../src/ui/App');
const home = (project = snapped) => renderToStaticMarkup(<Home project={project} comparison={false} open={vi.fn()} />);
const idea = (set = snapped.sets[0], project = snapped) =>
  renderToStaticMarkup(<Overview project={project} set={set} fromLook={false} open={vi.fn()} leave={vi.fn()} />);

it('shows all three snapped ideas before one closed note, without waiting for the library', () => {
  expect(problemsIn(snapped)).toEqual([]);
  const html = home();
  expect(html.match(/class="lookCard"/g)).toHaveLength(3);
  expect(html.match(/<details/g)).toHaveLength(1);
  expect(html).toContain('preview-3.jpg');
  expect(html).toContain('<details><summary>What I could not see</summary><p>Window out of view</p><p class="small">Not a real room.</p></details></main>');
  expect(html.indexOf('Window out of view')).toBeGreaterThan(html.indexOf('Idea 3'));
  expect(html).not.toContain('shotStrip');
});

it('compares the chosen photo with the preview, including older jobs and absent photo numbers', () => {
  const html = idea();
  expect(html).toContain('role="slider"');
  expect(html).toContain('Your room today');
  expect(html).toContain('Your new look');
  expect(html).toContain('photo-2.jpg" alt="Room before setup"');
  expect(html).toContain('preview-1.jpg" alt="Idea 1 preview"');
  expect(idea(snapped.sets[1])).toContain('photo-1.jpg" alt="Room before setup"');
  expect(idea({ ...snapped.sets[0], roomPhoto: 9 })).toContain('photo-1.jpg" alt="Room before setup"');
});

it('labels a missing preview honestly and keeps the plan available', () => {
  const set = { ...snapped.sets[0], preview: undefined, previewNote: 'No picture yet' };
  const html = home({ ...snapped, sets: [set] });
  expect(html).toContain('Your room today');
  expect(html).toContain('No picture yet');
  expect(idea(set)).not.toContain('role="slider"');
  expect(idea(set)).toContain('Start building');
});

it('keeps the original guide list and single photo outside snapped rooms', () => {
  const original = { ...snapped, id: 'existing' };
  expect(home(original)).toContain('class="other wide"');
  expect(home(original)).not.toContain('<details');
  expect(idea(original.sets[0], original)).toContain('class="preview"');
});
