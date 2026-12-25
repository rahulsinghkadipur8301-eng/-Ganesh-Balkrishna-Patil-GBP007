import React, { useState } from 'react';
import {
  ACTION_LABELS,
  SCHEDULE_LABEL,
  SECTION_NAMES,
  VVMC_URL,
  type ChapterData,
  type LangIndex,
} from '../data/gbpContent';
import { photoUrl, translate } from '../utils/gbpHelpers';

interface ChapterSectionProps {
  chapter: ChapterData;
  lang: LangIndex;
  seen: boolean;
  registerSectionRef: (id: string, el: HTMLElement | null) => void;
  registerDriftRef: (key: string, el: HTMLDivElement | null) => void;
  onNavigate: (hash: string) => void;
}

export const ChapterSection: React.FC<ChapterSectionProps> = ({
  chapter,
  lang,
  seen,
  registerSectionRef,
  registerDriftRef,
  onNavigate,
}) => {
  // First accordion open by default; only one expanded per group
  const [openAccordion, setOpenAccordion] = useState<number>(0);

  const sectionNum = `0${chapter.index + 1}`;
  const sectionLabel = translate(SECTION_NAMES[chapter.index], lang);
  const imgSrc = photoUrl(chapter.photoId, import.meta.env.BASE_URL);

  const renderActions = () => {
    switch (chapter.index) {
      case 1:
        return (
          <a
            className="cta"
            href="#guide"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('#guide');
            }}
          >
            {translate(ACTION_LABELS.prepareVisit, lang)}
          </a>
        );
      case 2:
        return (
          <a
            className="cta"
            href="#darbar"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('#darbar');
            }}
          >
            {translate(SCHEDULE_LABEL, lang)}
          </a>
        );
      case 3:
        return (
          <a
            className="cta"
            href={VVMC_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            {translate(ACTION_LABELS.visitVvmc, lang)}
          </a>
        );
      case 4:
        return (
          <a
            href="#about"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('#about');
            }}
          >
            {translate(SECTION_NAMES[5], lang)}
          </a>
        );
      case 5:
        return (
          <a
            className="cta"
            href="#team"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('#team');
            }}
          >
            {SECTION_NAMES[7]}
          </a>
        );
      case 6:
        return (
          <>
            <a
              className="cta"
              href={VVMC_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              {translate(ACTION_LABELS.visitVvmc, lang)}
            </a>
            <a
              href="#home"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('#home');
              }}
            >
              {translate(SECTION_NAMES[0], lang)}
            </a>
          </>
        );
      default:
        return null;
    }
  };

  return (
    <section
      id={chapter.id}
      ref={(el) => registerSectionRef(chapter.id, el)}
      className={`chapter${chapter.flip ? ' flip' : ''}${seen ? ' seen' : ''}`}
    >
      <div className="layout">
        <div className="copy">
          <div className="counter">
            {sectionNum}
            {'\u3000/\u3000'}
            {sectionLabel}
          </div>
          <h2>{translate(chapter.heading, lang)}</h2>
          <p>{translate(chapter.lead, lang)}</p>
          {chapter.body ? (
            <>
              <br />
              <p>{translate(chapter.body, lang)}</p>
            </>
          ) : null}

          {chapter.items ? (
            <div className="items">
              {chapter.items.map((item, j) => {
                const isOpen = openAccordion === j;
                return (
                  <details
                    key={`${chapter.id}-item-${j}`}
                    open={isOpen}
                    onClick={(e) => {
                      const target = e.target as HTMLElement;
                      if (target.closest('summary')) {
                        e.preventDefault();
                        setOpenAccordion((prev) => (prev === j ? -1 : j));
                      }
                    }}
                  >
                    <summary>
                      <span className="num">0{j + 1}</span>
                      <span>{translate(item.title, lang)}</span>
                    </summary>
                    <p>{translate(item.body, lang)}</p>
                  </details>
                );
              })}
            </div>
          ) : null}

          <div className="actions">{renderActions()}</div>
        </div>

        <div
          className="visual"
          ref={(el) => registerDriftRef(`visual-${chapter.id}`, el)}
        >
          <img src={imgSrc} alt={sectionLabel} />
        </div>
      </div>
    </section>
  );
};
