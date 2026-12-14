import { Link } from 'react-router-dom';
import { destinations, discovery } from './destinations';
export default function Cities() {
  return (
    <section className="nm-cities nm-warm" id="cities">
      <div className="nm-wrap">
        <small>Popular cities</small>
        <h2>Where are you moving?</h2>
        <div>
          {destinations.map(city => {
            const file =
              city === 'Bengaluru'
                ? 'Bangalore'
                : city === 'Delhi NCR'
                  ? 'Delhi'
                  : city;
            return (
              <Link key={city} to={discovery(false, city)}>
                <img
                  src={'/landing/cities/' + file + '.webp'}
                  loading="lazy"
                  width="480"
                  height="480"
                  alt=""
                />
                <span>{city}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
