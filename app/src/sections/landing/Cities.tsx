import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { destinations, discovery } from './destinations';
function photo(city: string) {
  const file =
    city === 'Bengaluru' ? 'Bangalore' : city === 'Delhi NCR' ? 'Delhi' : city;
  return '/landing/cities/' + file + '.webp';
}
export default function Cities() {
  const [active, setActive] = useState(destinations[0]);
  return (
    <section id="cities" className="nm-cities nm-wrap">
      <div>
        <small>05 &nbsp; / &nbsp; Across India</small>
        <h2>Pick your city.</h2>
      </div>
      <div className="nm-atlas">
        <Link className="nm-feature" to={discovery(false, active)}>
          <img key={active} src={photo(active)} loading="lazy" alt="" />
          <span>
            {active}
            <ArrowUpRight />
          </span>
        </Link>
        <div className="nm-grid">
          {destinations.map(city => (
            <Link
              key={city}
              to={discovery(false, city)}
              onMouseEnter={() => setActive(city)}
              onFocus={() => setActive(city)}
            >
              <img
                src={photo(city)}
                alt=""
                loading="lazy"
                width="480"
                height="480"
              />
              <span>{city}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
