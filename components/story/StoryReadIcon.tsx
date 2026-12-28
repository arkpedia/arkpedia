/** The button announces the action and pressed state. Leave bookmarks to saved places. */
export default function StoryReadIcon({ read }: { read: boolean }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none">
    <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.8" fill={read ? 'currentColor' : 'none'} />
    {read && <path d="m5.7 10.1 2.9 2.9 5.8-6" stroke="var(--surface, var(--scrim-ground))"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
  </svg>;
}
