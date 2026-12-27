/** Turns whatever the phone gives us, photos or video, into small JPEGs before anything is sent.
 *  Redrawing drops the location and the original format, so an iPhone HEIC works like any photo. */
export const LIMIT = 12;
const EDGE = 1920;

export type Shot = { blob: Blob; url: string };

/** Middle moments of equal slices, with a few spots in each to pick the sharpest from. */
export function moments(seconds: number, count: number, tries = 3) {
  const slice = seconds / count;
  return Array.from({ length: count }, (_, i) => Array.from({ length: tries }, (_, t) => Math.min(seconds - 0.05, slice * (i + (t + 1) / (tries + 1)))));
}

/** How many frames a video gives, so a short clip is not eight copies of one wall. */
export const framesFor = (seconds: number, space: number) => Math.max(1, Math.min(space, 6, Math.ceil(seconds / 1.5)));

function draw(source: CanvasImageSource, width: number, height: number, edge = EDGE) {
  const scale = Math.min(1, edge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const pen = canvas.getContext('2d', { willReadFrequently: edge < EDGE });
  if (!pen) throw new Error('No canvas');
  pen.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { canvas, pen };
}

const toShot = ({ canvas }: { canvas: HTMLCanvasElement }) =>
  new Promise<Shot>((ok, no) =>
    canvas.toBlob((blob) => (blob ? ok({ blob, url: URL.createObjectURL(blob) }) : no(new Error('No picture'))), 'image/jpeg', 0.86),
  );

/** A frame with next to no detail anywhere is the phone handing back nothing, not a wall. */
export const isBlank = (score: number, pixels: number) => score / pixels < 0.25;

/** Edges add up in a sharp frame and wash out in a blurred one. */
export function sharpness(pixels: Uint8ClampedArray, width: number) {
  let sum = 0;
  for (let i = 4; i < pixels.length; i += 4) if ((i / 4) % width) sum += Math.abs(pixels[i + 1] - pixels[i - 3]);
  return sum;
}

const once = (target: EventTarget, good: string, ms = 15000) =>
  new Promise<void>((ok, no) => {
    const timer = setTimeout(() => no(new Error('Too slow')), ms);
    target.addEventListener(good, () => (clearTimeout(timer), ok()), { once: true });
    target.addEventListener('error', () => (clearTimeout(timer), no(new Error('Could not read'))), { once: true });
  });

async function fromPhoto(file: File): Promise<Shot[]> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return [await toShot(draw(img, img.naturalWidth, img.naturalHeight))];
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function fromVideo(file: File, space: number): Promise<Shot[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    const ready = once(video, 'loadeddata');
    video.src = url;
    video.load();
    await ready;
    // iPhones hand back empty frames until the video has played once.
    await video.play().then(() => video.pause(), () => {});
    const seconds = Number.isFinite(video.duration) ? video.duration : 1;
    const shots: Shot[] = [];
    for (const spots of moments(seconds, framesFor(seconds, space))) {
      let best = { score: -1, frame: undefined as ReturnType<typeof draw> | undefined };
      for (const at of spots) {
        const moved = once(video, 'seeked');
        video.currentTime = at;
        await moved;
        const small = draw(video, video.videoWidth, video.videoHeight, 320);
        const { width, height } = small.canvas;
        const score = sharpness(small.pen.getImageData(0, 0, width, height).data, width);
        if (score > best.score && !isBlank(score, width * height)) best = { score, frame: draw(video, video.videoWidth, video.videoHeight) };
      }
      if (best.frame) shots.push(await toShot(best.frame));
    }
    if (!shots.length) throw new Error('Only blank frames');
    return shots;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function shotsFrom(files: File[], space: number) {
  const shots: Shot[] = [];
  let unread = 0;
  let left = 0;
  for (const file of files) {
    if (shots.length >= space) {
      left++;
      continue;
    }
    const video = file.type.startsWith('video/') || /\.(mov|mp4|m4v)$/i.test(file.name);
    try {
      shots.push(...(video ? await fromVideo(file, space - shots.length) : await fromPhoto(file)));
    } catch {
      unread++;
    }
  }
  return { shots, unread, left };
}
