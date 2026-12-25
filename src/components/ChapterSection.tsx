import React, { useState } from 'react';
import {
  ACTION_LABELS,
  CITIZEN_LABELS,
  OFFICE_MAP_URL,
  SCHEDULE_LABEL,
  SECTION_NAMES,
  SESSION_STATE_LABELS,
  VVMC_URL,
  type ChapterData,
  type LangIndex,
} from '../data/gbpContent';
import { photoUrl, translate } from '../utils/gbpHelpers';
import {
  formatIstDateTime,
  type DarbarSessionPublic,
  type PublicSettings,
} from '../utils/officeApi';
import { OfficeMapCard } from './OfficeMapCard';

interface ChapterSectionProps {
  chapter: ChapterData;
  lang: LangIndex;
  seen: boolean;
  sessions: DarbarSessionPublic[];
  scheduleError?: boolean;
  registrationEnabled: boolean;
  settings: PublicSettings | null;
  registerSectionRef: (id: string, el: HTMLElement | null) => void;
  registerDriftRef: (key: string, el: HTMLDivElement | null) => void;
  onNavigate: (hash: string) => void;
  onOpenOfficeModal: (mode: 'book' | 'complaint' | 'track' | 'privacy') => void;
  onOpenRoute: (route: string) => void;
  onRetrySchedule?: () => void;
}

export const ChapterSection: React.FC<ChapterSectionProps> = ({
  chapter,
  lang,
  seen,
  sessions,
  scheduleError = false,
  registrationEnabled,
  settings,
  registerSectionRef,
  registerDriftRef,
  onNavigate,
  onOpenOfficeModal,
  onOpenRoute,
  onRetrySchedule,
}) => {
  // First accordion open by default; only one expanded per group
  const [openAccordion, setOpenAccordion] = useState<number>(0);

  const sectionNum = `0${chapter.index + 1}`;
  const sectionLabel = translate(SECTION_NAMES[chapter.index], lang);
  const imgSrc = photoUrl(chapter.photoId, import.meta.env.BASE_URL);

  const nextSession =
    chapter.index === 1
      ? sessions.find((s) => s.state === 'Open') || sessions[0] || null
      : null;

  const renderDarbarLiveCard = () => {
    if (chapter.index !== 1) return null;
    if (scheduleError && sessions.length === 0) {
      return (
        <div className="darbar-live-box empty">
          <div className="darbar-live-tag">
            {translate('वेळापत्रक स्थिती|समयसारणी स्थिति|Schedule Status', lang)}
          </div>
          <p>
            {translate(
              'वेळापत्रक सध्या उपलब्ध नाही. कृपया काही वेळाने पुन्हा प्रयत्न करा.|समयसारणी अभी उपलब्ध नहीं है। कृपया थोड़ी देर बाद पुनः प्रयास करें।|The schedule is temporarily unavailable. Please try again shortly.',
              lang,
            )}
          </p>
          {onRetrySchedule && (
            <button
              type="button"
              className="office-outline-btn"
              onClick={onRetrySchedule}
              style={{ marginTop: 10 }}
            >
              {translate('पुन्हा प्रयत्न करा|पुनः प्रयास करें|Retry', lang)}
            </button>
          )}
        </div>
      );
    }
    if (!nextSession) {
      return (
        <div className="darbar-live-box empty">
          <div className="darbar-live-tag">
            {translate('सध्याची स्थिती|वर्तमान स्थिति|Live Schedule', lang)}
          </div>
          <p>{translate(chapter.lead, lang)}</p>
        </div>
      );
    }

    const stateKey = nextSession.state === 'Open' ? 'published' : nextSession.state.toLowerCase();
    const stateLabel = translate(SESSION_STATE_LABELS[stateKey] || nextSession.state, lang);
    const isFull = nextSession.available <= 0;

    return (
      <div className="darbar-live-box">
        <div className="darbar-live-top">
          <span className="darbar-live-tag">
            {translate('पुढील जनता दरबार|अगला जनता दरबार|Next Janata Darbar', lang)}
          </span>
          <span className={`darbar-state-chip${nextSession.state === 'Open' && !isFull ? ' open' : ''}`}>
            {isFull ? translate('क्षमता पूर्ण|सीटें भर गईं|Full', lang) : stateLabel}
          </span>
        </div>
        <h3>{nextSession.title}</h3>
        <div className="darbar-live-meta">
          <span>{formatIstDateTime(nextSession.at, lang)}</span>
          <span>{nextSession.venue}</span>
          <span>
            {translate('उपलब्ध जागा|उपलब्ध सीटें|Available seats', lang)}:{' '}
            <strong>
              {nextSession.available}/{nextSession.capacity}
            </strong>
          </span>
        </div>
        {nextSession.instructions && (
          <p className="darbar-live-note">{nextSession.instructions}</p>
        )}
      </div>
    );
  };

  const renderOfficeDetails = () => {
    if (chapter.index !== 6) return null;
    const hasConfigured =
      Boolean(settings?.officeAddress) ||
      Boolean(settings?.officePhone) ||
      Boolean(settings?.officeEmail) ||
      Boolean(settings?.officeHours);

    return (
      <div className="office-extras">
        {hasConfigured ? (
          <dl className="office-meta-card">
            {settings?.officeAddress && (
              <>
                <dt>{translate('पत्ता|पता|Address', lang)}</dt>
                <dd>{settings.officeAddress}</dd>
              </>
            )}
            {settings?.officeHours && (
              <>
                <dt>{translate('वेळ|समय|Hours', lang)}</dt>
                <dd>{settings.officeHours}</dd>
              </>
            )}
            {settings?.officePhone && (
              <>
                <dt>{translate('दूरध्वनी|फ़ोन|Phone', lang)}</dt>
                <dd>{settings.officePhone}</dd>
              </>
            )}
            {settings?.officeEmail && (
              <>
                <dt>{translate('ईमेल|ईमेल|Email', lang)}</dt>
                <dd>{settings.officeEmail}</dd>
              </>
            )}
          </dl>
        ) : null}

        {settings?.publicNotice ? (
          <div className="office-public-notice">{settings.publicNotice}</div>
        ) : null}

        <OfficeMapCard lang={lang} customMapUrl={settings?.mapUrl || OFFICE_MAP_URL} />
      </div>
    );
  };

  const renderActions = () => {
    switch (chapter.index) {
      case 1:
        return (
          <div className="darbar-action-group">
            <button
              type="button"
              className="cta"
              onClick={() => onOpenOfficeModal('book')}
              disabled={!registrationEnabled}
            >
              {translate(CITIZEN_LABELS.bookAppointment, lang)}
            </button>
            <button
              type="button"
              className="office-outline-btn"
              onClick={() => onOpenOfficeModal('complaint')}
            >
              {translate(CITIZEN_LABELS.registerComplaint, lang)}
            </button>
            <button
              type="button"
              className="office-outline-btn"
              onClick={() => onOpenOfficeModal('track')}
            >
              {translate(CITIZEN_LABELS.trackApplication, lang)}
            </button>
            <button
              type="button"
              className="office-link-btn"
              onClick={() => onOpenRoute('/darbar/display')}
            >
              {translate(CITIZEN_LABELS.liveTokenDisplay, lang)} ↗
            </button>
            <a
              href="#guide"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('#guide');
              }}
            >
              {translate(ACTION_LABELS.prepareVisit, lang)}
            </a>
          </div>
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
          <div className="darbar-action-group">
            <button
              type="button"
              className="cta"
              onClick={() => onOpenOfficeModal('complaint')}
            >
              {translate(CITIZEN_LABELS.registerComplaint, lang)}
            </button>
            <a
              href={VVMC_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              {translate(ACTION_LABELS.visitVvmc, lang)} ↗
            </a>
          </div>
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
              href={settings?.mapUrl || OFFICE_MAP_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              {translate('Google Maps वर पाहा|Google Maps में खोलें|Open in Google Maps', lang)}
            </a>
            <a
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

          {chapter.index === 1 ? (
            renderDarbarLiveCard()
          ) : (
            <p>{translate(chapter.lead, lang)}</p>
          )}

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

          {renderOfficeDetails()}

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
