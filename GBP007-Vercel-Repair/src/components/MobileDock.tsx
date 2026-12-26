import React from 'react';
import {
  DOCK_ITEMS,
  SECTION_IDS,
  UI_LABELS,
  type LangIndex,
} from '../data/gbpContent';
import { getDockActiveIndex, translate } from '../utils/gbpHelpers';

interface MobileDockProps {
  lang: LangIndex;
  activeIndex: number;
  onNavigate: (hash: string) => void;
}

export const MobileDock: React.FC<MobileDockProps> = ({
  lang,
  activeIndex,
  onNavigate,
}) => {
  const dockActiveIdx = getDockActiveIndex(activeIndex);

  return (
    <nav id="dock" aria-label={UI_LABELS.mobileNav}>
      {DOCK_ITEMS.map((item) => {
        const id = SECTION_IDS[item.index];
        const isActive = dockActiveIdx === item.index;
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
            <span>
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <path d={item.path} />
              </svg>
            </span>
            {translate(item.label, lang)}
          </a>
        );
      })}
    </nav>
  );
};
