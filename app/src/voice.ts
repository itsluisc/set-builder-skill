/** Plays the recorded line for a step. With no recording, the phone's own voice reads it, which is free. */
const player = typeof Audio === 'undefined' ? null : new Audio();
let turn = 0;

export type Heard = 'playing' | 'needs-tap' | 'off';

/** Resolves to null when a newer line took over, so an old answer never replaces the current one. */
export async function say(file: string, words: string): Promise<Heard | null> {
  const mine = ++turn;
  hush(false);
  if (!player) return 'off';
  if (!file) {
    if (!('speechSynthesis' in window)) return 'off';
    speechSynthesis.speak(new SpeechSynthesisUtterance(words));
    return 'playing';
  }
  player.src = file;
  try {
    await player.play();
    return mine === turn ? 'playing' : null;
  } catch (e) {
    if (mine !== turn) return null;
    if ((e as Error).name === 'NotAllowedError') return 'needs-tap'; // Safari wants a tap first
    if (!('speechSynthesis' in window)) return 'off';
    speechSynthesis.speak(new SpeechSynthesisUtterance(words));
    return 'playing';
  }
}

export function hush(count = true) {
  if (count) turn++;
  player?.pause();
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}

/** Fetch the next line early so it starts the moment Done is tapped. */
export const warmUp = (file: string) => void fetch(file).catch(() => {});

export const onVoiceEnd = (fn: () => void) => {
  // The pause of the last line can arrive after the next one has started. Only a silent player means the end.
  const quiet = () => player?.paused && fn();
  player?.addEventListener('ended', fn);
  player?.addEventListener('pause', quiet);
  return () => {
    player?.removeEventListener('ended', fn);
    player?.removeEventListener('pause', quiet);
  };
};
