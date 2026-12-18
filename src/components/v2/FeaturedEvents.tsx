import React, { useEffect, useRef, useState } from 'react';
import { format, parseISO, isToday } from 'date-fns';
import { MapPin, Clock } from 'lucide-react';
import { Event } from '@/types/event';
import { ResilientImage } from '@/components/v2/ResilientImage';
import { cn } from '@/lib/utils';

interface FeaturedEventsProps {
  events: Event[];
  onViewDetails: (event: Event) => void;
}

const categoryColours: Record<string, string> = {
  Meditation: '#7C3AED',
  'Sound Bath': '#0EA5E9',
  Workshop: '#F59E0B',
  'Community Gathering': '#10B981',
  Foraging: '#65A30D',
  Music: '#EC4899',
  'Open Mic': '#9333EA',
  Other: '#B34629',
};

/** Pinned border colours for partner events (eyedrop is a fallback for others). */
const partnerBorderColour = (name: string): string | undefined => {
  if (/heart\s?-?\s?beats/i.test(name)) return 'rgb(137,80,168)';
  if (/cosmic\s+mass/i.test(name)) return 'rgb(201,162,84)';
  return undefined;
};

const FeaturedEvents: React.FC<FeaturedEventsProps> = ({
  events,
  onViewDetails,
}) => {
  // The caller picks and orders the events (see EventsListV2); featured
  // events (HeartBeats, Cosmic Mass, Piano by Heart) are all shown, with
  // Talks on Tuesdays capped to the next five.
  const featured = events;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  // Eyedrop each card image's dominant colour for its border line
  // (Cosmic Mass reads gold, HeartBeats purple). Border only - no glow.
  // Falls back to the default primary ring when sampling fails.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    let cancelled = false;
    root.querySelectorAll<HTMLElement>('[data-featured-card]').forEach((card) => {
      if (partnerBorderColour(card.getAttribute('aria-label') ?? '')) return; // pinned colours win
      const url = card.dataset.imageUrl;
      if (!url) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        try {
          const c = document.createElement('canvas');
          c.width = 48; c.height = 48;
          const ctx = c.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, 48, 48);
          const { data } = ctx.getImageData(0, 0, 48, 48);
          const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i + 1], b = data[i + 2];
            const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
            if (mx < 100 || mn > 215 || mx - mn < 35) continue; // saturated pixels only, so poster colours beat greys/blacks
            const k = `${r >> 5},${g >> 5},${b >> 5}`;
            const cur = buckets.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
            cur.n++; cur.r += r; cur.g += g; cur.b += b;
            buckets.set(k, cur);
          }
          let best: { n: number; r: number; g: number; b: number } | null = null;
          buckets.forEach((v) => { if (!best || v.n > best.n) best = v; });
          if (!best) return;
          const { n, r, g, b } = best as { n: number; r: number; g: number; b: number };
          const rgb = `${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)}`;
          card.style.boxShadow = `0 0 0 2px rgb(${rgb})`;
        } catch { /* tainted canvas: keep default ring */ }
      };
      img.src = url;
    });
    return () => { cancelled = true; };
  }, [featured]);

  // Auto-advance to the next card every few seconds, looping back to the
  // start at the end. Pauses while hovered or touched so swiping wins.
  useEffect(() => {
    if (featured.length < 2 || paused) return;
    const timer = setInterval(() => {
      const el = scrollRef.current;
      if (!el) return;
      const card = el.querySelector<HTMLElement>('[data-featured-card]');
      const row = el.querySelector<HTMLElement>('[data-scroll-container]');
      const gap = row ? parseFloat(getComputedStyle(row).gap) || 0 : 0;
      const step = card ? card.offsetWidth + gap : el.clientWidth;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + step, behavior: 'smooth' });
    }, 7000);
    return () => clearInterval(timer);
  }, [featured.length, paused]);

  if (featured.length === 0) return null;

  return (
    <section className="mb-6 animate-in fade-in slide-in-from-bottom-4 duration-700" aria-label="Featured events">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-2 h-8 rounded-full bg-primary" />
          <h2 className="text-2xl sm:text-3xl font-heading font-semibold text-foreground tracking-tight">
            Featured
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <a
            href="https://buymeacoffee.com/danielebuatti"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#FCE8A6] text-[#2B2118] px-3 py-1 text-xs font-bold hover:brightness-95 transition"
          >
            ☕ Get featured
          </a>
          {featured.length > 1 && <span className="text-xs text-muted-foreground">Swipe for more</span>}
        </div>
      </div>

      {/* Swipeable horizontal carousel with scroll snap */}
      {/* Cards are DIRECT children of the scroller so scroll-snap engages:
          mandatory snap locks the next card in once swiped past halfway,
          and native momentum carries flicks. */}
      <div
        ref={scrollRef}
        data-scroll-container
        className="group relative flex gap-4 sm:gap-6 overflow-x-auto snap-x snap-mandatory p-3 scroll-p-3 no-scrollbar touch-scroll"
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
      >
          {featured.map((event) => {
            const eventDate = parseISO(event.event_date);
            const badgeColor = categoryColours[event.event_type || 'Other'] ?? categoryColours.Other;
            const isEventToday = isToday(eventDate);

            return (
              <article
                key={event.id}
                data-featured-card
                data-image-url={event.image_url || undefined}
                style={partnerBorderColour(event.event_name) ? { boxShadow: `0 0 0 2px ${partnerBorderColour(event.event_name)}` } : undefined}
                className={cn(
                  'relative flex-shrink-0 basis-full w-full rounded-[1.25rem] overflow-hidden group snap-start cursor-pointer ring-2 ring-primary/80',
                  isEventToday && 'ring-3 ring-primary/20'
                )}
                onClick={() => onViewDetails(event)}
                role="button"
                tabIndex={0}
                aria-label={`View details: ${event.event_name}`}
              >
                <div className="relative w-full h-[160px] sm:h-[200px] overflow-hidden bg-secondary">
                  <ResilientImage
                    src={event.image_url || undefined}
                    alt={event.event_name}
                    className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                    sizes="(max-width: 1280px) 100vw, 1280px"
                  />

                  <div className="absolute inset-0 bg-gradient-to-t from-foreground/25 via-transparent to-transparent" />

                  <div className="absolute top-3 left-3 z-20 flex flex-col items-center justify-center w-12 rounded-lg bg-background/90 backdrop-blur shadow-sm py-1 leading-none">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">{format(eventDate, 'EEE')}</span>
                    <span className="font-heading text-2xl font-semibold text-foreground mt-0.5">{format(eventDate, 'd')}</span>
                  </div>

                  <span
                    className="absolute bottom-3 left-3 z-20 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide text-white drop-shadow"
                    style={{ backgroundColor: badgeColor }}
                  >
                    {event.event_type}
                  </span>

                  {isEventToday && (
                    <span className="absolute bottom-3 right-3 z-20 inline-flex items-center rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary-foreground shadow">
                      Today
                    </span>
                  )}
                </div>

                <div className="p-4 sm:p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium uppercase tracking-wider">
                    <MapPin className="h-3 w-3" />
                    <span className="truncate">
                      {event.place_name || 'Location TBC'}
                      {event.geographical_state && ` · ${event.geographical_state}`}
                    </span>
                  </div>

                  <h3 className="text-lg sm:text-xl font-semibold font-heading text-foreground leading-tight line-clamp-2 group-hover:text-primary transition-colors">
                    {event.event_name}
                  </h3>

                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" />
                    <span>{event.event_time || 'Time TBC'}</span>
                  </div>

                </div>
              </article>
            );
          })}

          {/* Final slide: always last in the carousel */}
          <div className="relative flex-shrink-0 basis-full w-full snap-start rounded-[1.25rem] overflow-hidden bg-[#FCE8A6] ring-2 ring-[#2B2118]/40">
            <div className="h-full flex flex-col items-center justify-center text-center gap-3 p-6 sm:p-8 py-10 font-sans">
              <span className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#2B2118]" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="w-8 h-8" fill="none" stroke="#FCE8A6" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Z" />
                  <path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17" />
                  <path d="M8 2.5c0 1-1 1.2-1 2.2M12 2.5c0 1-1 1.2-1 2.2" stroke="#FCE8A6" />
                </svg>
              </span>
              <h3 className="font-sans text-2xl sm:text-3xl font-extrabold tracking-tight text-[#2B2118] leading-tight">
                Want your event featured?
              </h3>
              <p className="text-sm sm:text-base font-medium text-[#2B2118]/70 max-w-md">
                SoulFlow is a little community project. Buy me a coffee to support it,
                then DM <a href="https://www.instagram.com/soulflowau" target="_blank" rel="noreferrer" className="font-bold text-[#2B2118] underline decoration-2 underline-offset-2">@soulflowau</a> with
                your event link and we&rsquo;ll pop it up here.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
                <a
                  href="https://buymeacoffee.com/danielebuatti"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex hover:scale-[1.03] active:scale-[0.98] transition-transform"
                  aria-label="Buy me a coffee"
                >
                  <img src="/bmc-button.png" alt="Buy me a coffee" className="h-11 w-auto" />
                </a>
                <a
                  href="https://www.instagram.com/soulflowau"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/85 text-[#2B2118] px-5 h-11 text-sm font-bold ring-2 ring-[#2B2118]/25 hover:scale-[1.03] active:scale-[0.98] transition-transform"
                >
                  DM @soulflowau
                </a>
              </div>
            </div>
          </div>
      </div>
    </section>
  );
};

export default FeaturedEvents;
