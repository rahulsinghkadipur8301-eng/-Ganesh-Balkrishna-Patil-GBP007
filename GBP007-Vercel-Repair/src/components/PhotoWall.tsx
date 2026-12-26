import React, { useEffect, useRef, useState } from 'react';
import { WALL_ROWS, WIDE_PHOTO_IDS } from '../data/gbpContent';
import { buildDuplicatedRow, photoUrl } from '../utils/gbpHelpers';

interface PhotoWallProps {
  wallRef: React.RefObject<HTMLDivElement | null>;
  paused: boolean;
}

export const PhotoWall: React.FC<PhotoWallProps> = ({ wallRef, paused }) => {
  const [loaded, setLoaded] = useState(false);
  const decodedOnceRef = useRef(false);

  useEffect(() => {
    if (decodedOnceRef.current) return;
    decodedOnceRef.current = true;
    const baseUrl = import.meta.env.BASE_URL;
    const promises: Promise<void>[] = [];
    for (const row of WALL_ROWS) {
      for (const id of buildDuplicatedRow(row.ids)) {
        const img = new Image();
        img.src = photoUrl(id, baseUrl);
        if (typeof img.decode === 'function') {
          promises.push(img.decode().catch(() => undefined));
        }
      }
    }
    Promise.allSettled(promises).then(() => {
      setLoaded(true);
    });
  }, []);

  const baseUrl = import.meta.env.BASE_URL;
  const className = [
    'gbp-wall',
    !loaded ? 'loading' : '',
    paused ? 'stop' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div id="wall" ref={wallRef} className={className} aria-hidden="true">
      {WALL_ROWS.map((row, rowIdx) => (
        <div
          key={rowIdx}
          className="row"
          style={
            {
              '--t': `${row.durationSec}s`,
              '--d': `${row.delaySec}s`,
            } as React.CSSProperties
          }
        >
          {buildDuplicatedRow(row.ids).map((photoId, tileIdx) => (
            <img
              key={`${rowIdx}-${tileIdx}-${photoId}`}
              src={photoUrl(photoId, baseUrl)}
              alt=""
              decoding="async"
              className={WIDE_PHOTO_IDS.includes(photoId) ? 'wide' : undefined}
            />
          ))}
        </div>
      ))}
    </div>
  );
};
