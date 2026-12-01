import { useEffect } from 'react';
import type { JSX } from 'react';
import { Link, NavLink, useLocation } from 'react-router';

import { dateInWords } from '../archive/format.ts';
import { useDemoClock } from '../lib/demo-clock.tsx';
import './AppHeader.css';

const NAV = [
  { to: '/', label: 'Drive' },
  { to: '/archive', label: 'Atlas' },
  { to: '/archive/heard', label: 'What the Keeper heard' },
] as const;

export function AppHeader(): JSX.Element {
  const { now } = useDemoClock();
  const { pathname, search } = useLocation();
  const page = pathname === '/leave'
    ? (new URLSearchParams(search).has('replyTo') ? 'Answer a voice' : 'Leave a voice')
    : NAV.find(({ to }) => to === pathname)?.label;
  useEffect(() => {
    document.title = page ? `${page} — Ghost Mile` : 'Ghost Mile';
  }, [page]);

  return (
    <header className="gm-header">
      <Link to="/" className="gm-header__wordmark">
        Ghost Mile
      </Link>
      <nav className="gm-header__nav" aria-label="Main">
        <ul className="gm-header__list">
          {NAV.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} end className="gm-header__link">
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <time className="gm-header__date" dateTime={now}>
        {dateInWords(now)}
      </time>
    </header>
  );
}
