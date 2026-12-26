import React, { useEffect, useRef } from 'react';
import {
  ACTION_LABELS,
  GALLERY_ORDER,
  SECTION_IDS,
  SECTION_NAMES,
  UI_LABELS,
  type LangIndex,
} from '../data/gbpContent';
import { photoUrl, translate } from '../utils/gbpHelpers';

export type DialogState =
  | { mode: 'closed' }
  | { mode: 'menu' }
  | { mode: 'photo'; index: number };

interface GbpDialogProps {
  dialogState: DialogState;
  lang: LangIndex;
  onClose: () => void;
  onStepPhoto: (delta: number) => void;
  onNavigate: (hash: string) => void;
}

export const GbpDialog: React.FC<GbpDialogProps> = ({
  dialogState,
  lang,
  onClose,
  onStepPhoto,
  onNavigate,
}) => {
  const dlgRef = useRef<HTMLDialogElement | null>(null);
  const isOpen = dialogState.mode !== 'closed';

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;

    if (isOpen) {
      document.body.style.overflow = 'hidden';
      if (!dlg.open) {
        dlg.showModal();
      }
    } else {
      document.body.style.overflow = '';
      if (dlg.open) {
        dlg.close();
      }
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const photoIndex = dialogState.mode === 'photo' ? dialogState.index : 0;
  const currentPhotoId = GALLERY_ORDER[photoIndex] ?? GALLERY_ORDER[0];
  const photoLabel = translate(ACTION_LABELS.photoLabel, lang);

  return (
    <dialog
      ref={dlgRef}
      className={dialogState.mode === 'photo' ? 'gbp-dialog photo' : 'gbp-dialog'}
      aria-label={
        dialogState.mode === 'photo'
          ? `${photoLabel} ${photoIndex + 1} / ${GALLERY_ORDER.length}`
          : UI_LABELS.menu
      }
      onClose={() => {
        document.body.style.overflow = '';
        if (isOpen) onClose();
      }}
      onClick={(e) => {
        if (e.target === dlgRef.current) {
          onClose();
        }
      }}
      onKeyDown={(e) => {
        if (dialogState.mode === 'photo') {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onStepPhoto(-1);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            onStepPhoto(1);
          }
        }
      }}
    >
      <button
        type="button"
        className="close"
        aria-label={UI_LABELS.close}
        onClick={onClose}
      >
        ×
      </button>

      <div id="panel">
        {dialogState.mode === 'menu' ? (
          SECTION_NAMES.map((name, i) => {
            const id = SECTION_IDS[i];
            return (
              <a
                key={id}
                href={`#${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onClose();
                  onNavigate(`#${id}`);
                }}
              >
                {translate(name, lang)}
              </a>
            );
          })
        ) : dialogState.mode === 'photo' ? (
          <>
            <img
              src={photoUrl(currentPhotoId, import.meta.env.BASE_URL)}
              alt={`${photoLabel} ${photoIndex + 1}`}
            />
            <div className="arrows">
              <button
                type="button"
                aria-label={UI_LABELS.previous}
                onClick={() => onStepPhoto(-1)}
              >
                ←
              </button>
              <span>
                {photoIndex + 1} / {GALLERY_ORDER.length}
              </span>
              <button
                type="button"
                aria-label={UI_LABELS.next}
                onClick={() => onStepPhoto(1)}
              >
                →
              </button>
            </div>
          </>
        ) : null}
      </div>
    </dialog>
  );
};
