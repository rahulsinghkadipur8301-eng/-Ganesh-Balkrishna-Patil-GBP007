import React, { useState } from 'react';
import type { LangIndex } from '../data/gbpContent';
import { translate } from '../utils/gbpHelpers';

export const PINNED_OFFICE_MAP_URL = 'https://maps.app.goo.gl/V5y8kWTCHyaKK3Mb8';
export const PINNED_OFFICE_LAT = 19.4167048;
export const PINNED_OFFICE_LNG = 72.8460512;

interface OfficeMapCardProps {
  lang: LangIndex;
  customMapUrl?: string;
}

export const OfficeMapCard: React.FC<OfficeMapCardProps> = ({ lang, customMapUrl }) => {
  const [layer, setLayer] = useState<'k' | 'm'>('k'); // 'k' = satellite, 'm' = road map
  const mapHref = customMapUrl || PINNED_OFFICE_MAP_URL;
  const embedSrc = `https://maps.google.com/maps?q=${PINNED_OFFICE_LAT},${PINNED_OFFICE_LNG}&t=${layer}&z=18&ie=UTF8&iwloc=&output=embed`;

  return (
    <div className="office-map-card">
      <div className="office-map-head">
        <div>
          <div className="office-map-kicker">
            {translate(
              'सॅटेलाईट पिन केलेले ठिकाण|सैटेलाइट पिन किया गया स्थान|Satellite Pinned Location',
              lang,
            )}
          </div>
          <div className="office-map-title">
            GBP007 BJP जनसेवा कार्यालय · Nagarsevak Ganesh Balkrishna Patil
          </div>
        </div>
        <div className="office-map-toggle" role="group" aria-label="Map view">
          <button
            type="button"
            className={layer === 'k' ? 'active' : undefined}
            onClick={() => setLayer('k')}
          >
            {translate('सॅटेलाईट|सैटेलाइट|Satellite', lang)}
          </button>
          <button
            type="button"
            className={layer === 'm' ? 'active' : undefined}
            onClick={() => setLayer('m')}
          >
            {translate('नकाशा|नक्शा|Map', lang)}
          </button>
        </div>
      </div>

      <div className="office-map-frame">
        <iframe
          key={layer}
          title={translate(
            'GBP007 जनसेवा कार्यालय सॅटेलाईट नकाशा|GBP007 जनसेवा कार्यालय सैटेलाइट नक्शा|GBP007 Constituency Office Satellite Map',
            lang,
          )}
          src={embedSrc}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      </div>

      <div className="office-map-foot">
        <span className="office-map-coords">
          {PINNED_OFFICE_LAT.toFixed(6)}, {PINNED_OFFICE_LNG.toFixed(6)}
        </span>
        <div className="office-map-links">
          <a href={mapHref} target="_blank" rel="noopener noreferrer">
            {translate('Google Maps वर पाहा|Google Maps में खोलें|Open in Google Maps', lang)} ↗
          </a>
        </div>
      </div>
    </div>
  );
};
