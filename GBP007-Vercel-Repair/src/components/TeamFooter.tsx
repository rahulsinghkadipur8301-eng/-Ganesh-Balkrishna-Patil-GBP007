import React from 'react';
import {
  ACTION_LABELS,
  FOOTER_FAN_PHOTO_IDS,
  GALLERY_ORDER,
  SOCIAL_HANDLE,
  SOCIAL_INSTAGRAM_URL,
  UI_LABELS,
  type LangIndex,
} from '../data/gbpContent';
import { gbpAssetUrl, photoUrl, translate } from '../utils/gbpHelpers';
import { InstagramCameraIcon } from './HeroSection';

interface TeamFooterProps {
  lang: LangIndex;
  seen: boolean;
  instagramUrl?: string;
  registerSectionRef: (id: string, el: HTMLElement | null) => void;
  registerDriftRef: (key: string, el: HTMLDivElement | null) => void;
  onOpenPhoto: (galleryIdx: number, trigger: HTMLElement | null) => void;
  onNavigate: (hash: string) => void;
}

export const TeamFooter: React.FC<TeamFooterProps> = ({
  lang,
  seen,
  instagramUrl,
  registerSectionRef,
  registerDriftRef,
  onOpenPhoto,
  onNavigate,
}) => {
  const baseUrl = import.meta.env.BASE_URL;
  const lotusSrc = gbpAssetUrl('lotus.svg', baseUrl);
  const photoLabel = translate(ACTION_LABELS.photoLabel, lang);
  const igHref = instagramUrl || SOCIAL_INSTAGRAM_URL;

  return (
    <footer
      id="team"
      ref={(el) => registerSectionRef('team', el)}
      className={seen ? 'seen' : undefined}
    >
      <div className="join">
        <div
          className="fan"
          ref={(el) => registerDriftRef('fan-team', el)}
        >
          {FOOTER_FAN_PHOTO_IDS.map((photoId, j) => {
            const galleryIdx = GALLERY_ORDER.indexOf(photoId);
            const k = j - 2;
            const zIndex = 5 - Math.abs(k);
            return (
              <button
                key={photoId}
                type="button"
                aria-label={`${photoLabel} ${j + 1}`}
                style={
                  {
                    '--k': k,
                    zIndex,
                  } as React.CSSProperties
                }
                onClick={(e) => onOpenPhoto(galleryIdx, e.currentTarget)}
              >
                <img
                  src={photoUrl(photoId, baseUrl)}
                  alt={`${photoLabel} ${j + 1}`}
                />
              </button>
            );
          })}
        </div>

        <div className="motto">
          {translate(ACTION_LABELS.teamMotto, lang)}
        </div>
        <h2>
          JOIN <span>#TEAMGBP007</span>
        </h2>
        <p>{translate(ACTION_LABELS.teamBody, lang)}</p>

        <a
          href={igHref}
          target="_blank"
          rel="noopener noreferrer"
          className="follow"
          aria-label={`Instagram ${SOCIAL_HANDLE}`}
        >
          <InstagramCameraIcon />
          <span>{translate(ACTION_LABELS.followInstagram, lang)}</span> ↗
        </a>

        <a
          className="handle"
          href={igHref}
          target="_blank"
          rel="noopener noreferrer"
        >
          {SOCIAL_HANDLE}
        </a>
      </div>

      {/* Matches requested screenshot: only GBP007 logo left and ↑ button right (no text links) */}
      <div className="base base-minimal">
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

        <a
          href="#home"
          className="up"
          aria-label={UI_LABELS.backToTop}
          onClick={(e) => {
            e.preventDefault();
            onNavigate('#home');
          }}
        >
          ↑
        </a>
      </div>
    </footer>
  );
};
