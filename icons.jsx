// Tiny inline icon set (24x24). Filled icons use currentColor, line icons use stroke.
const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };
const make = (children, filled = false) => ({ size = 20, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...(filled ? { fill: 'currentColor' } : S)} {...p}>{children}</svg>
);

export const Icon = {
  play: make(<path d="M8 5v14l11-7z" />, true),
  pause: make(<path d="M7 5h4v14H7zM13 5h4v14h-4z" />, true),
  next: make(<path d="M6 5l9 7-9 7zM17 5h2v14h-2z" />, true),
  prev: make(<path d="M18 5l-9 7 9 7zM5 5h2v14H5z" />, true),
  volume: make(<><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" /><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11" /></>),
  mute: make(<><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" /><path d="M17 9l5 6M22 9l-5 6" /></>),
  full: make(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />),
  copy: make(<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 012-2h9" /></>),
  lock: make(<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>),
  unlock: make(<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 017.5-2" /></>),
  crown: make(<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z" />, true),
  chat: make(<path d="M4 5h16v11H9l-5 4z" />),
  list: make(<path d="M4 6h16M4 12h16M4 18h10" />),
  users: make(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M18 14a6.5 6.5 0 013.5 6" /></>),
  trash: make(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />),
  up: make(<path d="M6 15l6-6 6 6" />),
  down: make(<path d="M6 9l6 6 6-6" />),
  send: make(<path d="M3 11l18-8-8 18-2-8z" />),
  plus: make(<path d="M12 5v14M5 12h14" />),
  x: make(<path d="M6 6l12 12M18 6L6 18" />),
  check: make(<path d="M5 12.5l4.5 4.5L19 7" />),
  arrow: make(<path d="M5 12h14M13 6l6 6-6 6" />),
  globe: make(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18" /></>),
  link: make(<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />),
  smile: make(<><circle cx="12" cy="12" r="9" /><path d="M8 14s1.5 2.5 4 2.5S16 14 16 14M9 9.5h.01M15 9.5h.01" /></>),
  film: make(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M8 4v16M16 4v16M3 9h5M3 15h5M16 9h5M16 15h5" /></>),
  sync: make(<path d="M20 7h-5V2M4 17h5v5M20 7a8 8 0 00-14-2M4 17a8 8 0 0014 2" />),
  shield: make(<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />),
  screen: make(<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>),
  mic: make(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></>),
  micoff: make(<><path d="M9 9v2a3 3 0 005 2M15 9V6a3 3 0 00-5.6-1.5M5 11a7 7 0 0011 5M12 18v3M4 4l16 16" /></>),
  gear: make(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>),
  pen: make(<path d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3" />),
  phone: make(<path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z" />),
  phoneOff: make(<path d="M10.68 13.31a16 16 0 003.41 2.6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7 2 2 0 011.72 2v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.42 19.42 0 01-3.33-2.67M1 1l22 22M2 2l1.6 1.6A19.85 19.85 0 001.3 6.18 2 2 0 003.11 8h3a2 2 0 002-1.72 12.84 12.84 0 01.7-2.81 2 2 0 00-.45-2.11L7.09 2.64" />),
};
