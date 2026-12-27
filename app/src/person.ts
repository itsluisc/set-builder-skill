/** Remembers who you looked at last, on this phone. */
export function lastPerson() {
  try {
    return localStorage.getItem('lastPerson');
  } catch {
    return null;
  }
}

export function rememberPerson(id: string) {
  try {
    localStorage.setItem('lastPerson', id);
  } catch {
    // Private browsing: the current choice still works.
  }
}
