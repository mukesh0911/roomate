import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowLeft, Expand, X } from 'lucide-react';
import { getListingDetailRoute } from '@/lib/roleNavigation';
import { listingRent } from '@/lib/listingTruth';
import type { RoomItem } from '@/lib/nestmateBackend';

export function LiveRooms() {
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  useEffect(() => {
    let mounted = true;
    import('@/lib/nestmateBackend')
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
    return () => {
      mounted = false;
    };
  }, []);
  if (!rooms.length) return null;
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
    note: 'Your own bedroom',
    alt: 'Single cot, desk and a window in a private room',
    query: 'rooms&type=Private+room',
  },
  {
    name: 'Shared rooms',
    note: 'Separate beds',
    alt: 'Two beds with space between them in a shared room',
    query: 'rooms&type=Shared+room',
  },
  {
    name: 'Entire flats',
    note: 'A whole home',
    alt: 'Living area opening onto a kitchen and bedroom',
    query: 'rooms&type=Entire+flat',
  },
  {
    name: 'PGs & coliving',
    note: 'Managed stays',
    alt: 'Bunk beds and individual lockers in a PG',
    query: 'pg',
  },
];
export default function Spaces({ listingUrl }: { listingUrl: string }) {
  const viewer = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState(0);
  const room = categories[current];
  const move = (delta: number) =>
    setCurrent(i => (i + delta + categories.length) % categories.length);
  return (
    <section
      id="spaces"
      className="nm-spaces nm-wrap"
      aria-labelledby="space-title"
    >
      <small>Browse by room type</small>
      <h2 id="space-title">Choose your space</h2>
      <div className="nm-gallery">
        {categories.map(({ name, note, query }, index) => (
          <article key={name}>
            <Link to={'/explore?tab=' + query}>
              <img
                src={'/landing/home-' + index + '.webp'}
                alt=""
                width="716"
                height="535"
                loading="lazy"
                decoding="async"
              />
              <div>
                <h3>
                  {name}
                  <ArrowRight size={17} />
                </h3>
                <p>{note}</p>
              </div>
            </Link>
            <button
              className="nm-expand"
              aria-label={'Enlarge example of ' + name.toLowerCase()}
              aria-haspopup="dialog"
              onClick={() => {
                setCurrent(index);
                viewer.current?.showModal();
              }}
            >
              <Expand size={16} />
            </button>
          </article>
        ))}
      </div>
      <p className="nm-examples">
        AI-generated examples. See listings for actual room photos.
      </p>
      <dialog
        ref={viewer}
        className="nm-viewer"
        aria-labelledby="room-preview"
        onClick={e => {
          if (e.target === e.currentTarget) viewer.current?.close();
        }}
        onKeyDown={e => {
          if (e.key === 'ArrowRight') move(1);
          if (e.key === 'ArrowLeft') move(-1);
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
        <p>
          Have a spare bed? List in five steps and manage availability from your
          account.
        </p>
        <Link className="nm-next" to={listingUrl}>
          List your space <ArrowRight />
        </Link>
      </div>
    </section>
  );
}
