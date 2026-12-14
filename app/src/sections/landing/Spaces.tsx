import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { getListingDetailRoute } from '@/lib/roleNavigation';
import { listingRent } from '@/lib/listingTruth';
import type { RoomItem } from '@/lib/nestmateBackend';

function LiveRooms() {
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
  ['Private room', '/landing/bedroom.webp', 'rooms&type=Private+room'],
  ['Entire flat', '/landing/flat.webp', 'rooms&type=Entire+flat'],
  ['PG & coliving', '/assets/nestmate/photos/05-coliving-space.webp', 'pg'],
];
export default function Spaces({ listingUrl }: { listingUrl: string }) {
  return (
    <section className="nm-spaces">
      <div className="nm-wrap">
        <small>03 &nbsp; / &nbsp; Moderated listings</small>
        <div className="nm-gallery-head">
          <h2>
            How much space
            <br />
            feels like home?
          </h2>
          <p>
            From a bed in a shared home to a flat of your own. Compare rents and
            house rules, then speak directly to the host.
          </p>
        </div>
        <div className="nm-gallery">
          {categories.map(([name, photo, query]) => (
            <Link key={name} to={'/explore?tab=' + query}>
              <img loading="lazy" alt="" src={photo} />
              <span>
                {name}
                <ArrowRight />
              </span>
            </Link>
          ))}
        </div>
        <div className="nm-host">
          <p>
            <b>Have a spare bed?</b> List in five steps and manage availability
            in one place.
          </p>
          <Link className="nm-next" to={listingUrl}>
            List your space <ArrowRight />
          </Link>
        </div>
      </div>
      <LiveRooms />
    </section>
  );
}
