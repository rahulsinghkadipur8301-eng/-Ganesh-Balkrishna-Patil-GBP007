import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CHAPTERS,
  LANG_CODES,
  SECTION_IDS,
  type LangIndex,
} from './data/gbpContent';
import {
  computeDriftPx,
  computeScrollRatio,
  computeWallOpacity,
  parseStoredLang,
  resolveTargetHash,
  wrapPhotoIndex,
} from './utils/gbpHelpers';
import { PhotoWall } from './components/PhotoWall';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { ChapterSection } from './components/ChapterSection';
import { TeamFooter } from './components/TeamFooter';
import { MobileDock } from './components/MobileDock';
import { GbpDialog, type DialogState } from './components/GbpDialog';

export default function App() {
  const [lang, setLang] = useState<LangIndex>(() => {
    try {
      return parseStoredLang(localStorage.getItem('gbpLang'));
    } catch {
      return 0;
    }
  });
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [seenSections, setSeenSections] = useState<Record<string, boolean>>({});
  const [dialogState, setDialogState] = useState<DialogState>({ mode: 'closed' });
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  const [pageHidden, setPageHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );

  const wallRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const portraitRef = useRef<HTMLImageElement | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const driftRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const reducedMotionRef = useRef<boolean>(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const registerSectionRef = useCallback((id: string, el: HTMLElement | null) => {
    sectionRefs.current[id] = el;
  }, []);

  const registerDriftRef = useCallback((key: string, el: HTMLDivElement | null) => {
    driftRefs.current[key] = el;
  }, []);

  // Keep <html lang="..."> synced with selected language
  useEffect(() => {
    document.documentElement.lang = LANG_CODES[lang];
  }, [lang]);

  // Listen for reduced motion & page visibility changes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    const onVisibility = () => setPageHidden(document.hidden);

    mq.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mq.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Scroll-driven wall opacity, progress bar, active section tracking, portrait parallax & drift
  const runScrollUpdate = useCallback(() => {
    const y = window.scrollY;
    const h = window.innerHeight;
    const ratio = computeScrollRatio(y, h);

    if (wallRef.current) {
      wallRef.current.style.opacity = String(computeWallOpacity(y, h));
    }

    if (progressRef.current) {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - h);
      progressRef.current.style.transform = `scaleX(${Math.max(0, Math.min(1, y / maxScroll))})`;
    }

    let nextActive = 0;
    SECTION_IDS.forEach((id, i) => {
      const el = id === 'home' ? document.getElementById('home') : sectionRefs.current[id];
      if (el && el.getBoundingClientRect().top < h * 0.45) {
        nextActive = i;
      }
    });
    setActiveIndex((prev) => (prev === nextActive ? prev : nextActive));

    if (!reducedMotionRef.current) {
      if (portraitRef.current) {
        portraitRef.current.style.transform = `translate3d(-50%, ${ratio * 12}%, 0)`;
      }
      for (const el of Object.values(driftRefs.current)) {
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > h) continue;
        el.style.setProperty('--drift', `${computeDriftPx(r.top, r.height, h, 36)}px`);
      }
    } else {
      if (portraitRef.current) {
        portraitRef.current.style.transform = 'translate3d(-50%, 0, 0)';
      }
      for (const el of Object.values(driftRefs.current)) {
        el?.style.setProperty('--drift', '0px');
      }
    }
  }, []);

  useEffect(() => {
    let pending = false;
    const onScroll = () => {
      if (!pending) {
        pending = true;
        requestAnimationFrame(() => {
          pending = false;
          runScrollUpdate();
        });
      }
    };
    const onResize = () => runScrollUpdate();

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    runScrollUpdate();

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [runScrollUpdate]);

  // One-shot IntersectionObserver reveal at 7% intersection (fallback visible if unavailable)
  useEffect(() => {
    const targets = SECTION_IDS.slice(1)
      .map((id) => sectionRefs.current[id])
      .filter((el): el is HTMLElement => Boolean(el));

    if (typeof IntersectionObserver === 'undefined') {
      const all: Record<string, boolean> = {};
      SECTION_IDS.slice(1).forEach((id) => {
        all[id] = true;
      });
      setSeenSections(all);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            setSeenSections((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.07 },
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Hash navigation, initial #gallery redirect, and browser Back/Forward support
  useEffect(() => {
    const handleHash = (instant: boolean) => {
      const resolved = resolveTargetHash(window.location.hash);
      if (resolved.redirected) {
        window.history.replaceState(null, '', resolved.targetHash);
      }
      if (resolved.sectionId) {
        const el = document.getElementById(resolved.sectionId);
        if (el) {
          el.scrollIntoView({ behavior: instant ? 'instant' : 'smooth' });
        }
      }
    };

    handleHash(true);
    const onHashChange = () => handleHash(false);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Register adapted service worker only in top-level window
  useEffect(() => {
    if ('serviceWorker' in navigator && window.top === window.self) {
      const base = import.meta.env.BASE_URL.endsWith('/')
        ? import.meta.env.BASE_URL
        : `${import.meta.env.BASE_URL}/`;
      navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {});
    }
  }, []);

  const handleNavigate = useCallback((hash: string) => {
    const resolved = resolveTargetHash(hash);
    if (resolved.sectionId) {
      if (window.location.hash !== resolved.targetHash) {
        window.history.pushState(null, '', resolved.targetHash);
      }
      const el = document.getElementById(resolved.sectionId);
      if (el) {
        el.scrollIntoView({ behavior: reducedMotionRef.current ? 'auto' : 'smooth' });
      }
    }
  }, []);

  const handleLangChange = useCallback(
    (nextLang: LangIndex) => {
      setLang(nextLang);
      try {
        localStorage.setItem('gbpLang', String(nextLang));
      } catch {
        // Ignore storage errors in restricted browsing modes
      }
      const anchorId = SECTION_IDS[activeIndex] ?? 'home';
      requestAnimationFrame(() => {
        const el = document.getElementById(anchorId);
        if (el && activeIndex > 0) {
          el.scrollIntoView({ behavior: 'instant' });
        }
        runScrollUpdate();
      });
    },
    [activeIndex, runScrollUpdate],
  );

  const handleOpenMenu = useCallback((trigger: HTMLElement | null) => {
    lastTriggerRef.current = trigger;
    setDialogState({ mode: 'menu' });
  }, []);

  const handleOpenPhoto = useCallback((galleryIdx: number, trigger: HTMLElement | null) => {
    lastTriggerRef.current = trigger;
    setDialogState({ mode: 'photo', index: wrapPhotoIndex(galleryIdx) });
  }, []);

  const handleStepPhoto = useCallback((delta: number) => {
    setDialogState((prev) => {
      if (prev.mode !== 'photo') return prev;
      return { mode: 'photo', index: wrapPhotoIndex(prev.index + delta) };
    });
  }, []);

  const handleCloseDialog = useCallback(() => {
    setDialogState({ mode: 'closed' });
    const trigger = lastTriggerRef.current;
    if (trigger && typeof trigger.focus === 'function') {
      requestAnimationFrame(() => trigger.focus());
    }
  }, []);

  const dialogOpen = dialogState.mode !== 'closed';
  const wallPaused = reducedMotion || pageHidden || dialogOpen;

  return (
    <div className="gbp-site">
      <PhotoWall wallRef={wallRef} paused={wallPaused} />

      <Header
        lang={lang}
        activeIndex={activeIndex}
        progressRef={progressRef}
        onLangChange={handleLangChange}
        onOpenMenu={handleOpenMenu}
        onNavigate={handleNavigate}
      />

      <main>
        <HeroSection
          lang={lang}
          activeIndex={activeIndex}
          dialogOpen={dialogOpen}
          reducedMotion={reducedMotion}
          portraitRef={portraitRef}
          onNavigate={handleNavigate}
        />

        {CHAPTERS.map((chapter) => (
          <ChapterSection
            key={chapter.id}
            chapter={chapter}
            lang={lang}
            seen={Boolean(seenSections[chapter.id])}
            registerSectionRef={registerSectionRef}
            registerDriftRef={registerDriftRef}
            onNavigate={handleNavigate}
          />
        ))}
      </main>

      <TeamFooter
        lang={lang}
        seen={Boolean(seenSections.team)}
        registerSectionRef={registerSectionRef}
        registerDriftRef={registerDriftRef}
        onOpenPhoto={handleOpenPhoto}
        onNavigate={handleNavigate}
      />

      <MobileDock
        lang={lang}
        activeIndex={activeIndex}
        onNavigate={handleNavigate}
      />

      <GbpDialog
        dialogState={dialogState}
        lang={lang}
        onClose={handleCloseDialog}
        onStepPhoto={handleStepPhoto}
        onNavigate={handleNavigate}
      />
    </div>
  );
}
