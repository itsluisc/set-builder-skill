import { useState } from 'react';

const VIEWS = ['Posted', 'Title and captions', 'As filmed'] as const;

/** The camera's own picture of a set, inside a phone, the way people will see it. */
export function Phone({ src, name, view = 'Posted' }: { src: string; name: string; view?: (typeof VIEWS)[number] }) {
  return (
    <span className="phone" data-view={view}>
      <img src={src} alt={name + ', as your phone records it'} />
      {view !== 'As filmed' && (
        <span className="feed" aria-hidden="true">
          {view === 'Title and captions' && (
            <>
              <b className="titleBox">Your title goes here</b>
              <b className="spoken">and your words</b>
            </>
          )}
          <span className="side">
            <svg viewBox="0 0 24 24"><path d="M12 20.5 3.8 12.6a5 5 0 0 1 7.1-7.1L12 6.6l1.1-1.1a5 5 0 0 1 7.1 7.1z" /></svg>
            <svg viewBox="0 0 24 24"><path d="M12 3.5a8.5 8.5 0 0 0-7.4 12.7L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5z" /></svg>
            <svg viewBox="0 0 24 24"><path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z" /></svg>
          </span>
          <span className="handle">
            <i />
            <b>your account</b>
          </span>
          <span className="line">{name}</span>
        </span>
      )}
    </span>
  );
}

/** The answer to "what will it look like when I film". */
export function OnCamera({ src, name }: { src: string; name: string }) {
  const [view, show] = useState<(typeof VIEWS)[number]>('Posted');
  return (
    <section className="onCamera">
      <h2>How it looks when you post it</h2>
      <p>This is what your phone records from that spot.</p>
      <Phone src={src} name={name} view={view} />
      <div className="views" role="group" aria-label="Show it">
        {VIEWS.map((v) => (
          <button key={v} aria-pressed={v === view} onClick={() => show(v)}>
            {v}
          </button>
        ))}
      </div>
    </section>
  );
}
