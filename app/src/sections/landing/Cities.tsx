import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { destinations, discovery } from './destinations';
function photo(city: string) {
  const file =
    city === 'Bengaluru' ? 'Bangalore' : city === 'Delhi NCR' ? 'Delhi' : city;
  return '/landing/cities/' + file + '.webp';
}
export default function Cities() {
  return (
    <section className="nm-cities nm-wrap" id="cities">
      <small>Explore by destination</small>
      <div className="nm-title">
        <h2>Popular cities for flatmates &amp; shared rooms</h2>
        <Link to="/explore" className="nm-next">
          All cities <ArrowUpRight />
        </Link>
      </div>
      <div className="nm-grid">
        {destinations.map(city => (
          <Link key={city} to={discovery(false, city)}>
            <img
              src={photo(city)}
              width="480"
              height="480"
              alt=""
              loading="lazy"
            />
            <span>{city}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
