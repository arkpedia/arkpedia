import type { ReactNode } from 'react';
import css from './StatePanel.module.css';

/** What a page or a tab says in place of its content: what is missing, what to do about it, and
 *  the way there at its side (under the words on a phone). One shape for waiting, failed and
 *  empty, so going from one to the next keeps the page's height. */
export default function StatePanel({ title, role, actions, children }: { title: string; role?: 'alert' | 'status'; actions?: ReactNode; children: ReactNode }) {
  return <section className={`panel ${css.state}`}>
    <div className={css.words}>
      <h2 className="section-title">{title}</h2>
      <p role={role}>{children}</p>
    </div>
    {actions && <div className={css.actions}>{actions}</div>}
  </section>;
}
