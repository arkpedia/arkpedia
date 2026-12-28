const symbols = {
  map: 'M3 5 9 3l6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  squad: 'M14.5 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM4 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M18 4a4 4 0 0 1 0 7m1 3q3 1 3 5',
  rewards: 'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C2 9 4 1 8 3q3 1 4 5c10 1 8-7 4-5q-3 1-4 5',
  guide: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  capture: 'M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  energy: 'M14 2 4 14h7l-1 8 10-12h-7z',
  position: 'M12 2 3 21l9-5 9 5Z',
  reset: 'M4 4v6h6M4 10a8 8 0 1 1 1 7',
  bag: 'M4 7h16v14H4zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M4 13h16M10 13v2h4v-2',
  add: 'M6 12h12M12 6v12',
  done: 'm4 12 5 5 11-11',
};

export default function MapIcon({ name, size = 18 }: { name: keyof typeof symbols; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={symbols[name]} /></svg>;
}
