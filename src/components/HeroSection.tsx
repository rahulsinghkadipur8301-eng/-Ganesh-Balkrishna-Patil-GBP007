import React, { useEffect, useRef, useState } from 'react';
import {
  HERO_COPY,
  ROTATING_LINES,
  SCHEDULE_LABEL,
  SECTION_NAMES,
  SOCIAL_INSTAGRAM_URL,
  UI_LABELS,
  type LangIndex,
} from '../data/gbpContent';
import { gbpAssetUrl, translate } from '../utils/gbpHelpers';

export const InstagramCameraIcon: React.FC = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4.2" />
    <circle cx="17.5" cy="6.7" r="1" fill="currentColor" stroke="none" />
  </svg>
);

interface HeroSectionProps {
  lang: LangIndex;
  activeIndex: number;
  dialogOpen: boolean;
  reducedMotion: boolean;
  portraitRef: React.RefObject<HTMLImageElement | null>;
  onNavigate: (hash: string) => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  lang,
  activeIndex,
  dialogOpen,
  reducedMotion,
  portraitRef,
  onNavigate,
}) => {
  const [lineIndex, setLineIndex] = useState(0);
  const taglineRef = useRef<HTMLDivElement | null>(null);

  // Store dynamic pause conditions in refs so only ONE interval timer is ever mounted
  const activeRef = useRef(activeIndex);
  const dialogOpenRef = useRef(dialogOpen);
  const reducedMotionRef = useRef(reducedMotion);
  activeRef.current = activeIndex;
  dialogOpenRef.current = dialogOpen;
  reducedMotionRef.current = reducedMotion;

  useEffect(() => {
    const id = window.setInterval(() => {
      if (
        reducedMotionRef.current ||
        activeRef.current !== 0 ||
        document.hidden ||
        dialogOpenRef.current
      ) {
        return;
      }
      setLineIndex((prev) => (prev + 1) % ROTATING_LINES.length);
      const el = taglineRef.current;
      if (el && typeof el.animate === 'function') {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(7px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 550, easing: 'ease-out' },
        );
      }
    }, 4000);
    return () => window.clearInterval(id);
  }, []);

  const portraitSrc = gbpAssetUrl('portrait.png', import.meta.env.BASE_URL);

  return (
    <section id="home">
      <img
        ref={portraitRef}
        className="portrait"
        src={portraitSrc}
        alt={translate(HERO_COPY.portraitAlt, lang)}
      />

      <div className="left">
        <small>{translate(HERO_COPY.role, lang)}</small>
        <h1>{translate(HERO_COPY.name, lang)}</h1>
        <p>{translate(HERO_COPY.location, lang)}</p>
        <div ref={taglineRef} className="tagline" aria-live="polite">
          {translate(ROTATING_LINES[lineIndex], lang)}
        </div>
      </div>

      <div className="right">
        <small>{translate(HERO_COPY.wardLabel, lang)}</small>
        <div className="hero-subrole">{translate(HERO_COPY.wardSubLabel, lang)}</div>
        <h2>{translate(SECTION_NAMES[1], lang)}</h2>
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
      </div>

      <a
        href={SOCIAL_INSTAGRAM_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="insta"
        aria-label="Instagram @gbp007_ganeshbalkrishnapatil"
      >
        <InstagramCameraIcon />
        <span className="insta-label">Instagram</span>
      </a>

      <a
        className="down"
        href="#darbar"
        aria-label={UI_LABELS.scrollDown}
        onClick={(e) => {
          e.preventDefault();
          onNavigate('#darbar');
        }}
      >
        ↓
      </a>
    </section>
  );
};
