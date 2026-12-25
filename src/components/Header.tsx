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
        <select
          aria-label={UI_LABELS.language}
          value={lang}
          onChange={(e) => onLangChange(Number(e.target.value) as LangIndex)}
        >
          {LANG_LABELS.map((label, idx) => (
            <option key={label} value={idx}>
              {label}
            </option>
          ))}
        </select>
        <button
          id="menu"
          type="button"
          aria-label={UI_LABELS.menu}
          onClick={(e) => onOpenMenu(e.currentTarget)}
        >
          ☰
        </button>
      </aside>

      <div id="progress" ref={progressRef} aria-hidden="true" />
    </header>
  );
};
