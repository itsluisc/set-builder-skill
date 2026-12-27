const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
export const Close = () => <Icon d="M6 6l12 12M18 6L6 18" />;
export const Back = () => <Icon d="M15 5l-7 7 7 7" />;
export const Check = () => <Icon d="M5 12.5l4.5 4.5L19 7.5" />;
export const SoundOn = () => <Icon d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4zM15.5 9a4.2 4.2 0 010 6M18.2 6.5a8 8 0 010 11" />;
export const SoundOff = () => <Icon d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4zM16 9.5l5 5M21 9.5l-5 5" />;
export const Replay = () => <Icon d="M4.5 12a7.5 7.5 0 107.5-7.5H8M11 1.5l-3 3 3 3" />;
export const Missing = () => <Icon d="M12 8v5M12 16.5v.1M12 3a9 9 0 100 18 9 9 0 000-18z" />;
export const Heart = () => <Icon d="M12 21 3.7 12.4A5.6 5.6 0 0 1 12 4.9a5.6 5.6 0 0 1 8.3 7.5Z" />;
