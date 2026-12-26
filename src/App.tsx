import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CHAPTERS,
  CITIZEN_LABELS,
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
  translate,
  wrapPhotoIndex,
} from './utils/gbpHelpers';
import {
  apiFetch,
  type DarbarSessionPublic,
  type PublicSettings,
  type ScheduleResponse,
} from './utils/officeApi';
import { PhotoWall } from './components/PhotoWall';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { ChapterSection } from './components/ChapterSection';
import { TeamFooter } from './components/TeamFooter';
import { MobileDock } from './components/MobileDock';
import { GbpDialog, type DialogState } from './components/GbpDialog';
import { GbpMenuDrawer } from './components/GbpMenuDrawer';
import { CitizenModals, type CitizenModalMode } from './components/CitizenModals';
import { TokenDisplayPage } from './pages/TokenDisplayPage';
import { VerifyTokenPage } from './pages/VerifyTokenPage';
import { AdminDashboard } from './pages/AdminDashboard';

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/',
  );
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
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [officeModal, setOfficeModal] = useState<CitizenModalMode>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [sessions, setSessions] = useState<DarbarSessionPublic[]>([]);
  const [scheduleError, setScheduleError] = useState<boolean>(false);
  const [registrationEnabled, setRegistrationEnabled] = useState<boolean>(true);
  const [otpConfigured, setOtpConfigured] = useState<boolean>(false);
  const [settings, setSettings] = useState<PublicSettings | null>(null);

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

  const isPublicHome =
    pathname === '/' ||
    pathname === '/index.html' ||
    (!pathname.startsWith('/admin') &&
      pathname !== '/darbar/display' &&
      pathname !== '/tokens' &&
      !pathname.startsWith('/verify/'));

  const navigateRoute = useCallback((nextPath: string) => {
    window.history.pushState(null, '', nextPath);
    setPathname(nextPath);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const fetchPublicData = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const [sched, pubSettings] = await Promise.all([
        apiFetch<ScheduleResponse>('/api/schedule'),
        apiFetch<PublicSettings>('/api/public/settings'),
      ]);
      setSessions(sched.sessions || []);
      setScheduleError(false);
      setRegistrationEnabled(sched.registrationEnabled !== false);
      setOtpConfigured(Boolean(sched.otpConfigured));
      setSettings(pubSettings);
    } catch {
      setScheduleError(true);
    }
  }, []);

  useEffect(() => {
    if (!isPublicHome) return;
    fetchPublicData();
    const id = window.setInterval(() => {
      if (!document.hidden) fetchPublicData();
    }, 45000);
    return () => window.clearInterval(id);
  }, [isPublicHome, fetchPublicData]);

  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      fetchPublicData();
    };
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [fetchPublicData]);

  const registerSectionRef = useCallback((id: string, el: HTMLElement | null) => {
    sectionRefs.current[id] = el;
  }, []);

  const registerDriftRef = useCallback((key: string, el: HTMLDivElement | null) => {
    driftRefs.current[key] = el;
  }, []);

  useEffect(() => {
    document.documentElement.lang = LANG_CODES[lang];
  }, [lang]);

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

  const runScrollUpdate = useCallback(() => {
    if (!isPublicHome) return;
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
  }, [isPublicHome]);

  useEffect(() => {
    if (!isPublicHome) return;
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
  }, [isPublicHome, runScrollUpdate]);

  useEffect(() => {
    if (!isPublicHome) return;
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
  }, [isPublicHome]);

  useEffect(() => {
    if (!isPublicHome) return;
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
  }, [isPublicHome]);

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
        // Ignore storage errors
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
    setDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false);
    const trigger = lastTriggerRef.current;
    if (trigger && typeof trigger.focus === 'function') {
      requestAnimationFrame(() => trigger.focus());
    }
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

  // Standalone public & protected routes
  if (pathname === '/darbar/display' || pathname === '/tokens') {
    return (
      <TokenDisplayPage
        onGoHome={() => navigateRoute('/')}
        onOpenRoute={navigateRoute}
      />
    );
  }

  if (pathname.startsWith('/verify/')) {
    const verifyToken = pathname.slice('/verify/'.length).split('/')[0] || '';
    return (
      <VerifyTokenPage
        token={verifyToken}
        onGoHome={() => navigateRoute('/')}
        onOpenRoute={navigateRoute}
      />
    );
  }

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const subPath = pathname.replace(/^\/admin\/?/, '');
    return <AdminDashboard initialSubPath={subPath} onGoHome={() => navigateRoute('/')} />;
  }

  const overlayOpen = dialogState.mode !== 'closed' || drawerOpen || Boolean(officeModal);
  const wallPaused = reducedMotion || pageHidden || overlayOpen;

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

      {!isOnline && (
        <div className="offline-banner" role="status">
          {translate(CITIZEN_LABELS.offlineBanner, lang)}
        </div>
      )}

      <main>
        <HeroSection
          lang={lang}
          activeIndex={activeIndex}
          dialogOpen={overlayOpen}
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
            sessions={sessions}
            scheduleError={scheduleError}
            registrationEnabled={registrationEnabled}
            settings={settings}
            registerSectionRef={registerSectionRef}
            registerDriftRef={registerDriftRef}
            onNavigate={handleNavigate}
            onOpenOfficeModal={(m) => setOfficeModal(m)}
            onOpenRoute={navigateRoute}
            onRetrySchedule={fetchPublicData}
          />
        ))}
      </main>

      <TeamFooter
        lang={lang}
        seen={Boolean(seenSections.team)}
        instagramUrl={settings?.instagramUrl}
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

      <GbpMenuDrawer
        open={drawerOpen}
        lang={lang}
        activeIndex={activeIndex}
        onClose={handleCloseDrawer}
        onLangChange={handleLangChange}
        onNavigate={handleNavigate}
        onOpenOfficeModal={(m) => setOfficeModal(m)}
        onOpenRoute={navigateRoute}
      />

      <CitizenModals
        mode={officeModal}
        lang={lang}
        sessions={sessions}
        registrationEnabled={registrationEnabled}
        otpConfigured={otpConfigured}
        settings={settings}
        onClose={() => setOfficeModal(null)}
        onRefreshSchedule={fetchPublicData}
        onOpenRoute={navigateRoute}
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
