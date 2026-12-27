import type { SetPlan } from './project';

/** Saved on this phone only. Steps are saved by name, so editing a set later does not lose the place. */
const key = (project: string, set: string) => `set-builder/v1/${project}/${set}`;
export const FINISH = 'finish';

export function savedPlace(project: string, set: SetPlan): number {
  let id: string | null = null;
  try {
    id = localStorage.getItem(key(project, set.id));
  } catch {
    /* Private browsing can refuse storage. The build still works, it just starts at step 1. */
  }
  if (id === FINISH) return set.steps.length;
  return Math.max(0, set.steps.findIndex((s) => s.id === id));
}

export function savePlace(project: string, set: SetPlan, at: number): boolean {
  try {
    localStorage.setItem(key(project, set.id), set.steps[at]?.id ?? FINISH);
    return true;
  } catch {
    return false;
  }
}
