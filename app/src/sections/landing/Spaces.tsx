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
export default function Spaces({ listingUrl }: { listingUrl: string }) {
  return (
    <section className="nm-spaces">
      <div className="nm-split">
        <div>
          <small>Moderated listings</small>
          <h2>A space to call your own.</h2>
          <p>
            Choose a private room, an entire flat or a bed in a PG or coliving
            space. Compare rent and house rules, then talk directly to the
            person listing it.
          </p>
          <Link className="nm-next" to="/explore?tab=rooms">
            Explore rooms <ArrowRight />
          </Link>
          <p className="nm-host">
            Have a spare bed? <Link to={listingUrl}>List in five steps</Link>{' '}
            and manage availability from your listings.
          </p>
        </div>
        <div className="nm-collage">
          {['lounge', 'bedroom', 'flat'].map(name => (
            <img
              key={name}
              src={'/landing/' + name + '.webp'}
              alt=""
              loading="lazy"
            />
          ))}
        </div>
      </div>
      <LiveRooms />
    </section>
  );
}
