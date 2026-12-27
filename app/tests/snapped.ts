import type { Project } from '../src/project';
import tiny from './tiny-room.json' with { type: 'json' };

const room = tiny as unknown as Project;
export const snapped: Project = {
  ...room,
  id: 'job-example',
  title: 'Kitchen',
  problems: ['Window out of view'],
  fallback: 'preview',
  photos: {
    1: { file: 'photo-1.jpg', source: 'Photo 1' },
    2: { file: 'photo-2.jpg', source: 'Photo 2' },
  },
  objects: room.objects.map((o) => ({ ...o, photo: '1' })),
  sets: [1, 2, 3].map((n) => ({
    ...room.sets[0],
    id: 'idea-' + n,
    name: 'Idea ' + n,
    preview: 'preview-' + n + '.jpg',
    ...(n === 1 ? { roomPhoto: 2 } : {}),
  })),
};
