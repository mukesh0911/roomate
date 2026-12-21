import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowLeft, Expand, X } from 'lucide-react';
import { getListingDetailRoute } from '@/lib/roleNavigation';
import { listingRent } from '@/lib/listingTruth';
import type { RoomItem } from '@/lib/nestmateBackend';

export function LiveRooms() {
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const marker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let mounted = true;
    const load = () => import('@/lib/nestmateBackend')
      .then(({ fetchBoundedExploreListings }) =>
        fetchBoundedExploreListings({
          category: 'rooms',
          pageSize: 4,
          maxReadBudget: 12,
        })
      )
      .then(({ rooms }) => {
        if (mounted) setRooms(rooms.filter(r => r.raw.status === 'active'));
      })
      .catch(() => {
        /* Optional discovery section stays hidden while offline. */
      });
    // The preview sits below the landing sections. Avoid loading the full
    // discovery adapter and querying inventory for visitors who never reach it.
    let observer: IntersectionObserver | undefined;
    if (marker.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(entries => {
        if (!mounted || !entries.some(entry => entry.isIntersecting)) return;
        observer?.disconnect();
        void load();
      }, { rootMargin: '400px 0px' });
      observer.observe(marker.current);
    } else {
      void load();
    }
    return () => {
      observer?.disconnect();
      mounted = false;
    };
  }, []);
  if (!rooms.length) return <div aria-hidden="true" ref={marker} />;
  return (
    <div className="nm-live">
      <small>Available rooms</small>
      {rooms.map(room => {
        const rent = listingRent(room.raw);
        return (
          <Link key={room.id} to={getListingDetailRoute(room.id)}>
            <b>{room.title || room.locality}</b>
            {room.city}
            {rent !== null && ' · ₹' + rent.toLocaleString('en-IN') + '/mo'}
          </Link>
        );
      })}
    </div>
  );
}

const categories = [
  {
    name: 'Private rooms',
    note: 'Your own bedroom, with a kitchen and living areas you share.',
    alt: 'Single cot, desk and a window in a private room',
    query: 'rooms&type=Private+room',
  },
  {
    name: 'Shared rooms',
    note: 'Share a bedroom and split the rent. Each person has their own bed.',
    alt: 'Two beds with space between them in a shared room',
    query: 'rooms&type=Shared+room',
  },
  {
    name: 'Entire flats',
    note: 'Rent the whole flat for yourself or move in with friends.',
    alt: 'Living area opening onto a kitchen and bedroom',
    query: 'rooms&type=Entire+flat',
  },
  {
    name: 'PGs & coliving',
    note: 'A managed stay. Check the listing for meals, Wi-Fi and house rules.',
    alt: 'Bunk beds and individual lockers in a PG',
    query: 'pg',
  },
];
export default function Spaces({ listingUrl }: { listingUrl: string }) {
  const viewer = useRef<HTMLDialogElement>(null);
  const [{ current, direction }, setSlide] = useState({
    current: 0,
    direction: 1,
  });
  const room = categories[current];
  const start = useRef<number | null>(null);
  const dragged = useRef(false);
  const move = (delta: number) =>
    setSlide(({ current }) => ({
      current: (current + delta + categories.length) % categories.length,
      direction: Math.sign(delta),
    }));
  const selectRoom = (index: number) =>
    setSlide(previous =>
      previous.current === index
        ? previous
        : { current: index, direction: Math.sign(index - previous.current) }
    );
  const swipe = {
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      start.current = e.clientX;
      dragged.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerCancel() {
      start.current = null;
    },
    onPointerUp(e: React.PointerEvent<HTMLElement>) {
      if (start.current === null || !e.isPrimary) return;
      const distance = start.current - e.clientX;
      start.current = null;
      dragged.current = Math.abs(distance) > 10;
      if (Math.abs(distance) > 38) move(Math.sign(distance));
    },
  };
  return (
    <section
      id="spaces"
      className="nm-spaces nm-wrap"
      aria-labelledby="space-title"
      onKeyDown={e => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const delta = e.key === 'ArrowRight' ? 1 : -1;
          if (
            e.target instanceof HTMLButtonElement &&
            e.target.closest('.nm-strip')
          ) {
            const group = e.target.parentElement;
            const button =
              group?.querySelectorAll('button')[
                (current + delta + categories.length) % categories.length
              ];
            button?.focus();
          }
          move(delta);
        }
      }}
    >
      <div className="nm-gallery">
        <div className="nm-room-title">
          <small>Browse by room type</small>
          <h2 id="space-title">
            Choose your{' '}
            <span>
              space
              <svg aria-hidden="true" viewBox="0 0 144 15">
                <path d="M3 12Q65 -2 141 6Q88 5 45 13" />
              </svg>
            </span>
          </h2>
        </div>
        <div className="nm-stack">
          <svg className="nm-rays" viewBox="0 0 60 56" aria-hidden="true">
            <path d="M7 11Q18 20 24 30M37 3L39 22M3 42L18 45" />
          </svg>
          {[2, 1].map(offset => (
            <img
              key={offset}
              aria-hidden="true"
              alt=""
              loading="lazy"
              src={
                '/landing/home-' +
                ((current + offset) % categories.length) +
                '.webp'
              }
            />
          ))}
          <button
            {...swipe}
            className="nm-expand"
            aria-label={'Enlarge example of ' + room.name.toLowerCase()}
            aria-haspopup="dialog"
            onClick={e => {
              if (!e.detail || !dragged.current) viewer.current?.showModal();
            }}
          >
            {categories.map(({ alt }, i) => (
              <img
                key={i}
                data-active={i === current}
                data-direction={direction}
                src={'/landing/home-' + i + '.webp'}
                alt={i === current ? alt : ''}
                draggable={false}
                loading="lazy"
              />
            ))}
            <Expand size={18} />
          </button>
          <div className="nm-pager">
            <button aria-label="Previous photo" onClick={() => move(-1)}>
              <ArrowLeft size={19} />
            </button>
            <span>
              0{current + 1} <i /> 0{categories.length}
            </span>
            <button aria-label="Next photo" onClick={() => move(1)}>
              <ArrowRight size={19} />
            </button>
          </div>
        </div>
        <div className="nm-strip" role="group" aria-label="Room types">
          {categories.map(({ name }, i) => (
            <button
              key={name}
              aria-label={name}
              aria-pressed={i === current}
              onPointerUp={event => {
                // A browser may suppress the click immediately after a touch swipe.
                if (
                  event.pointerType === 'touch' &&
                  event.isPrimary &&
                  event.currentTarget.contains(
                    document.elementFromPoint(event.clientX, event.clientY)
                  )
                )
                  selectRoom(i);
              }}
              onClick={() => selectRoom(i)}
            >
              <img loading="lazy" src={'/landing/home-' + i + '.webp'} alt="" />
              {['Private', 'Shared', 'Entire flat', 'PGs'][i]}
            </button>
          ))}
        </div>
        <div className="nm-caption">
          <div aria-live="polite" aria-atomic="true">
            <h3>{room.name}</h3>
            <p>{room.note}</p>
          </div>
          <Link className="nm-action" to={'/explore?tab=' + room.query}>
            Explore {room.name.toLowerCase()} <ArrowRight size={17} />
          </Link>
        </div>
      </div>
      <p className="nm-examples">
        AI examples · See listings for actual room photos.
      </p>
      <dialog
        ref={viewer}
        className="nm-viewer"
        aria-labelledby="room-preview"
        onClick={e => {
          if (e.target === e.currentTarget) viewer.current?.close();
        }}
      >
        <div>
          <header>
            <h3 id="room-preview" aria-live="polite">
              {room.name}
            </h3>
            <button
              aria-label="Close preview"
              onClick={() => viewer.current?.close()}
            >
              <X />
            </button>
          </header>
          <img
            {...swipe}
            draggable={false}
            src={'/landing/home-' + current + '.webp'}
            width="716"
            height="535"
            alt={room.alt}
            loading="lazy"
          />
          <footer>
            <button aria-label="Previous room type" onClick={() => move(-1)}>
              <ArrowLeft />
            </button>
            <span>
              AI example · {current + 1} / {categories.length}
            </span>
            <button aria-label="Next room type" onClick={() => move(1)}>
              <ArrowRight />
            </button>
          </footer>
          <Link
            className="nm-action"
            to={'/explore?tab=' + room.query}
            onClick={() => viewer.current?.close()}
          >
            Explore {room.name}
            <ArrowRight size={16} />
          </Link>
        </div>
      </dialog>
      <div className="nm-host">
        <p>Have a spare bed? List your space in five steps.</p>
        <Link className="nm-next" to={listingUrl}>
          List your space <ArrowRight />
        </Link>
      </div>
    </section>
  );
}
