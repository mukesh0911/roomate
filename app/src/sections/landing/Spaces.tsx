import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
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
  ['Private rooms', '/landing/bedroom.webp', 'rooms&type=Private+room'],
  [
    'Shared rooms',
    '/assets/nestmate/photos/03-shared-room.webp',
    'rooms&type=Shared+room',
  ],
  ['Entire flats', '/landing/flat.webp', 'rooms&type=Entire+flat'],
  ['PGs & coliving', '/assets/nestmate/photos/05-coliving-space.webp', 'pg'],
];
export default function Spaces({ listingUrl }: { listingUrl: string }) {
  return (
    <section className="nm-spaces nm-wrap">
      <div className="nm-gallery">
        {categories.map(([name, src, query]) => (
          <Link key={name} to={'/explore?tab=' + query}>
            <img src={src} alt="" loading="lazy" />
            <span>
              {name}
              <ArrowRight size={18} />
            </span>
          </Link>
        ))}
      </div>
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
