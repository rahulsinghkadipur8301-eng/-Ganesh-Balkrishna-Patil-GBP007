import React from 'react';
import {
  DESKTOP_NAV_INDICES,
  LANG_LABELS,
  SECTION_IDS,
  SECTION_NAMES,
  UI_LABELS,
  type LangIndex,
} from '../data/gbpContent';
import { gbpAssetUrl, translate } from '../utils/gbpHelpers';

interface HeaderProps {
  lang: LangIndex;
  activeIndex: number;
  progressRef: React.RefObject<HTMLDivElement | null>;
  onLangChange: (lang: LangIndex) => void;
  onOpenMenu: (trigger: HTMLElement | null) => void;
  onNavigate: (hash: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  lang,
  activeIndex,
  progressRef,
  onLangChange,
  onOpenMenu,
  onNavigate,
}) => {
  const lotusSrc = gbpAssetUrl('lotus.svg', import.meta.env.BASE_URL);
  const nextLang = ((lang + 1) % 3) as LangIndex;
  const currentLabel = LANG_LABELS[lang];
  const nextLabel = LANG_LABELS[nextLang];

  return (
    <header className="gbp-header">
      <a
        href="#home"
        className="brand"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('#home');
        }}
      >
        <img src={lotusSrc} alt="" />
        GBP<i>007</i>
      </a>

      <nav className="gbp-nav" aria-label={UI_LABELS.primaryNav}>
        {DESKTOP_NAV_INDICES.map((secIdx) => {
          const id = SECTION_IDS[secIdx];
          const isActive = activeIndex === secIdx;
          return (
            <a
              key={id}
              href={`#${id}`}
              className={isActive ? 'active' : undefined}
              aria-current={isActive ? 'location' : undefined}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(`#${id}`);
              }}
            >
              {translate(SECTION_NAMES[secIdx], lang)}
            </a>
          );
        })}
      </nav>

      <aside className="gbp-aside">
        <button
          type="button"
          className="lang-toggle"
          aria-label={`Switch language to ${nextLabel}`}
          title={`Click to switch to ${nextLabel}`}
          onClick={() => onLangChange(nextLang)}
        >
          <span className="lang-globe" aria-hidden="true">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9.5" />
              <path d="M2.5 12h19" />
              <path d="M12 2.5a14 14 0 0 1 0 19" />
              <path d="M12 2.5a14 14 0 0 0 0 19" />
            </svg>
          </span>
          <span className="lang-current">{currentLabel}</span>
        </button>

        <button
          id="menu"
          type="button"
          aria-label={UI_LABELS.menu}
          onClick={(e) => onOpenMenu(e.currentTarget)}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
      </aside>

      <div id="progress" ref={progressRef} aria-hidden="true" />
    </header>
  );
};
