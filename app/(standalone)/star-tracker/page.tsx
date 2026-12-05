'use client';

import StarTrackerView from '@/components/StarTrackerView';

// Reached at /star-tracker on any domain pointing at this deployment, and
// rewritten here transparently from `/` on startracker.pro.protolabsglobal.com
// via proxy.ts. No parent app shell wraps this — it's already a
// self-contained fixed-inset-0 overlay, so this renders correctly as a
// standalone page on its own.
//
// StarTrackerProBackground (the WebGL/R3F celestial sphere this used to
// layer behind StarTrackerView) removed on request: it's the same
// OrbitControls touch-capture bug already diagnosed and fixed for the
// in-hub route (app/page.tsx's `?tracker=open` overlay, see its own
// comment) — full-screen drag controls on a canvas sitting behind a
// mostly-opaque HUD meant most touches never reached it, and whatever did
// reach it fought the HUD's own touch handling on iPad/iPhone. Replaced
// with the exact same fix already proven there: the same static night-sky
// photo plus two CSS-only (non-canvas, pointer-events-none) motion layers
// — nothing left that can capture a touch event. Both routes now share
// one real background, not two different ones.
const STAR_TRACKER_SPARKLES = [
  { top: '8%', left: '14%', size: 2, dur: 7, delay: 0, peak: 0.9 },
  { top: '22%', left: '68%', size: 1.5, dur: 9, delay: 1.5, peak: 0.7 },
  { top: '15%', left: '42%', size: 1.5, dur: 8, delay: 3, peak: 0.8 },
  { top: '35%', left: '85%', size: 2, dur: 10, delay: 0.8, peak: 0.85 },
  { top: '48%', left: '6%', size: 1.5, dur: 7.5, delay: 4, peak: 0.75 },
  { top: '58%', left: '30%', size: 2, dur: 11, delay: 2, peak: 0.9 },
  { top: '65%', left: '78%', size: 1.5, dur: 8.5, delay: 5, peak: 0.7 },
  { top: '78%', left: '18%', size: 2, dur: 9.5, delay: 1, peak: 0.85 },
  { top: '82%', left: '55%', size: 1.5, dur: 7, delay: 3.5, peak: 0.8 },
  { top: '12%', left: '92%', size: 1.5, dur: 10.5, delay: 2.5, peak: 0.75 },
  { top: '40%', left: '58%', size: 1.5, dur: 8, delay: 6, peak: 0.7 },
  { top: '70%', left: '40%', size: 2, dur: 9, delay: 0.4, peak: 0.9 },
] as const;

export default function StandaloneStarTrackerPage() {
  return (
    <div
      className="fixed inset-0 z-50 w-full h-screen overflow-hidden bg-black bg-cover bg-center"
      style={{ backgroundImage: 'url(/star-tracker/night-sky-background.png)' }}
    >
      <div className="star-tracker-drift-layer" />
      <div className="star-tracker-sparkle-layer">
        {STAR_TRACKER_SPARKLES.map((s, i) => (
          <span
            key={i}
            className="star-tracker-sparkle"
            style={
              {
                top: s.top,
                left: s.left,
                '--size': `${s.size}px`,
                '--dur': `${s.dur}s`,
                '--delay': `${s.delay}s`,
                '--peak': s.peak,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <StarTrackerView
        onBack={() => {
          // Not "back" to anything within this page — this domain has
          // nothing else to navigate to. Sends the visitor to the real
          // Proto Labs Global root site (protolabsglobal-main-shell, a
          // separate repo/deployment), not this app's own origin — that
          // would just reload this same standalone page. Locally that
          // shell runs on its own static server at :5500 (see
          // protolabsglobal-main-shell-site's README), not whatever port
          // `next dev` happens to be bound to; production points at the
          // real separate domain. Mirrors TopHeader.tsx's own back button.
          window.location.href = process.env.NODE_ENV === 'production' ? 'https://www.protolabsglobal.com' : 'http://localhost:5500';
        }}
      />
    </div>
  );
}
