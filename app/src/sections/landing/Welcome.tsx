import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Menu,
  X,
  ShieldCheck,
  BedDouble,
  Users,
  MapPin,
  IndianRupee,
  Search,
  ChevronDown,
  ArrowUpRight,
} from 'lucide-react';
import { cities } from '@/lib/staticData';
import { destinations, discovery } from './destinations';

export function Brand() {
  return (
    <Link className="nm-brand" to="/">
      <svg
        aria-hidden="true"
        width="38"
        height="38"
        viewBox="0 0 42 42"
        fill="none"
      >
        <path
          d="M5 34V17Q5 14 8 12L17 5Q21 2 25 5L35 13Q37 15 37 18V33Q37 37 33 37H31Q29 37 27 34L16 18Q14 15 14 19V37"
          stroke="currentColor"
          strokeWidth="5.8"
          strokeLinecap="round"
        />
      </svg>
      NestMate
    </Link>
  );
}

export default function Welcome({
  signedIn,
  listingUrl,
}: {
  signedIn: boolean;
  listingUrl: string;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState(false);
  const [city, setCity] = useState('');
  const [max, setMax] = useState('');
  return (
    <div className="nm-welcome">
      <header
        onKeyDown={e => {
          if (e.key === 'Escape') setOpen(false);
        }}
      >
        <Brand />
        <nav
          id="nm-nav"
          className={open ? 'shown' : ''}
          onClick={() => setOpen(false)}
        >
          <Link to="/explore?tab=rooms">Find Rooms</Link>
          <Link to={discovery(true)}>Find Flatmates</Link>
          <a href="#how">How It Works</a>
          <Link to="/safety">Safety</Link>
          <a href="#community">Lifestyle Matching</a>
        </nav>
        <Link to={signedIn ? '/profile' : '/login'}>
          {signedIn ? 'Profile' : 'Sign In'}
        </Link>
        <Link className="nm-action" to={listingUrl}>
          <span>
            List <span className="nm-your">Your </span>Space
          </span>{' '}
          <ArrowUpRight size={17} />
        </Link>
        <button
          className="nm-menu"
          aria-label="Navigation menu"
          aria-expanded={open}
          aria-controls="nm-nav"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </header>
      <section>
        <div className="nm-intro">
          <span className="nm-badge">
            <ShieldCheck size={16} /> Brokerage-free living
          </span>
          <h1>
            Find your people.
            <br />
            <span>Find your place.</span>
          </h1>
          <p>
            Explore rooms, PGs and flatmates across India. Compare rent and
            daily routines before you connect.
          </p>
          <form
            onSubmit={e => {
              e.preventDefault();
              navigate(discovery(people, city, max));
            }}
          >
            <div role="group" aria-label="Looking for">
              <button
                type="button"
                aria-pressed={!people}
                onClick={() => setPeople(false)}
              >
                <BedDouble />
                Rooms &amp; PGs
              </button>
              <button
                type="button"
                aria-pressed={people}
                onClick={() => setPeople(true)}
              >
                <Users />
                Flatmates
              </button>
            </div>
            <label>
              <MapPin />
              <select
                aria-label="City"
                value={city}
                onChange={e => setCity(e.target.value)}
              >
                <option value="">All cities</option>
                {[...new Set([...destinations, ...cities])].map(c => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <ChevronDown />
            </label>
            <label>
              <IndianRupee />
              <select
                aria-label="Maximum monthly budget"
                value={max}
                onChange={e => setMax(e.target.value)}
              >
                <option value="">Budget</option>
                {[5000, 10000, 15000, 20000, 30000, 50000].map(n => (
                  <option key={n} value={n}>
                    ≤ {n.toLocaleString('en-IN')}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
            <button className="nm-action">
              <Search />
              Search
            </button>
          </form>
          <div className="nm-quick">
            Top cities
            {destinations.slice(0, 4).map(c => (
              <Link key={c} to={discovery(people, c, max)}>
                {c}
              </Link>
            ))}
          </div>
        </div>
        <img
          className="nm-art"
          src="/landing/neighbours.webp"
          srcSet="/landing/neighbours-760.webp 760w, /landing/neighbours.webp 1220w"
          sizes="(max-width: 606px) 89vw, (max-width: 840px) 540px, (max-width: 1393px) 49vw, 678px"
          width="1220"
          height="976"
          fetchPriority="high"
          alt="A new flatmate arrives with a box of books and plants, welcomed by her roommate and a ginger cat"
        />
      </section>
    </div>
  );
}
