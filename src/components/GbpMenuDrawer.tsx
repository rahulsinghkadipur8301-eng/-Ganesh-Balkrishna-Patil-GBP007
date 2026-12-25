import React, { useEffect, useRef } from 'react';
import {
  LANG_LABELS,
  SECTION_IDS,
  SECTION_NAMES,
  SOCIAL_HANDLE,
  SOCIAL_INSTAGRAM_URL,
  type LangIndex,
} from '../data/gbpContent';
import { gbpAssetUrl, translate } from '../utils/gbpHelpers';
import { InstagramCameraIcon } from './HeroSection';

interface GbpMenuDrawerProps {
  open: boolean;
  lang: LangIndex;
  activeIndex: number;
  onClose: () => void;
  onLangChange: (lang: LangIndex) => void;
  onNavigate: (hash: string) => void;
  onOpenOfficeModal: (mode: 'book' | 'complaint' | 'track' | 'privacy') => void;
  onOpenRoute: (route: string) => void;
}

export const GbpMenuDrawer: React.FC<GbpMenuDrawerProps> = ({
  open,
  lang,
  activeIndex,
  onClose,
  onLangChange,
  onNavigate,
  onOpenOfficeModal,
  onOpenRoute,
}) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => closeBtnRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const lotusSrc = gbpAssetUrl('lotus.svg', import.meta.env.BASE_URL);

  return (
    <div
      className={`gbp-drawer-root${open ? ' open' : ''}`}
      aria-hidden={!open}
    >
      <div
        className="gbp-drawer-backdrop"
        onClick={onClose}
      />
      <aside
        className="gbp-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={translate('मेनू|मेनू|Navigation menu', lang)}
      >
        <div className="gbp-drawer-head">
          <a
            href="#home"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              onClose();
              onNavigate('#home');
            }}
          >
            <img src={lotusSrc} alt="" />
            GBP<i>007</i>
          </a>
          <button
            ref={closeBtnRef}
            type="button"
            className="gbp-drawer-close"
            aria-label={translate('बंद करा|बंद करें|Close menu', lang)}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {/* Clickable segmented language selector inside drawer */}
        <div className="gbp-drawer-lang" role="group" aria-label="Language">
          {LANG_LABELS.map((label, idx) => (
            <button
              key={label}
              type="button"
              className={lang === idx ? 'active' : undefined}
              aria-pressed={lang === idx}
              onClick={() => onLangChange(idx as LangIndex)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="gbp-drawer-scroll">
          {/* Primary Section Chapters */}
          <div className="gbp-drawer-group">
            <div className="gbp-drawer-label">
              {translate('विभाग|अनुभाग|Sections', lang)}
            </div>
            <nav className="gbp-drawer-nav" aria-label="Drawer sections">
              {SECTION_NAMES.map((name, i) => {
                const id = SECTION_IDS[i];
                const isActive = activeIndex === i;
                return (
                  <a
                    key={id}
                    href={`#${id}`}
                    className={`gbp-drawer-link${isActive ? ' active' : ''}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onClose();
                      onNavigate(`#${id}`);
                    }}
                  >
                    <span className="gbp-drawer-num">0{i + 1}</span>
                    <span className="gbp-drawer-text">{translate(name, lang)}</span>
                    <span className="gbp-drawer-arrow" aria-hidden="true">→</span>
                  </a>
                );
              })}
            </nav>
          </div>

          {/* Citizen Office Quick Actions */}
          <div className="gbp-drawer-group">
            <div className="gbp-drawer-label">
              {translate('जनता दरबार सेवा|जनता दरबार सेवाएँ|Citizen Services', lang)}
            </div>
            <div className="gbp-drawer-actions">
              <button
                type="button"
                className="gbp-drawer-action primary"
                onClick={() => {
                  onClose();
                  onOpenOfficeModal('book');
                }}
              >
                <span>{translate('भेटीची नोंदणी करा|भेंट बुक करें|Book Appointment', lang)}</span>
                <span aria-hidden="true">→</span>
              </button>
              <button
                type="button"
                className="gbp-drawer-action"
                onClick={() => {
                  onClose();
                  onOpenOfficeModal('complaint');
                }}
              >
                <span>{translate('तक्रार नोंदवा|शिकायत दर्ज करें|Register Complaint', lang)}</span>
                <span aria-hidden="true">→</span>
              </button>
              <button
                type="button"
                className="gbp-drawer-action"
                onClick={() => {
                  onClose();
                  onOpenOfficeModal('track');
                }}
              >
                <span>{translate('माझे अर्ज / स्थिती|मेरे आवेदन / स्थिति|Track / My Applications', lang)}</span>
                <span aria-hidden="true">→</span>
              </button>
              <button
                type="button"
                className="gbp-drawer-action"
                onClick={() => {
                  onClose();
                  onOpenRoute('/darbar/display');
                }}
              >
                <span>{translate('थेट टोकन स्क्रीन|लाइव टोकन डिस्प्ले|Live Token Display', lang)}</span>
                <span aria-hidden="true">↗</span>
              </button>
              <button
                type="button"
                className="gbp-drawer-action admin-entry"
                onClick={() => {
                  onClose();
                  onOpenRoute('/admin');
                }}
              >
                <span>{translate('प्रशासन प्रवेश|प्रशासन प्रवेश|Admin Entry', lang)}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        </div>

        <div className="gbp-drawer-foot">
          <a
            href={SOCIAL_INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="gbp-drawer-ig"
          >
            <InstagramCameraIcon />
            <span>{SOCIAL_HANDLE}</span>
          </a>
          <button
            type="button"
            className="gbp-drawer-privacy"
            onClick={() => {
              onClose();
              onOpenOfficeModal('privacy');
            }}
          >
            {translate('गोपनीयता सूचना|गोपनीयता सूचना|Privacy notice', lang)}
          </button>
        </div>
      </aside>
    </div>
  );
};
