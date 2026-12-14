import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  HouseHeart,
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
      <HouseHeart size={34} strokeWidth={2.5} />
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
        </nav>
        <Link to={signedIn ? '/profile' : '/login'}>
          {signedIn ? 'Profile' : 'Sign In'}
        </Link>
        <Link className="nm-action" to={listingUrl}>
          List Your Space <ArrowUpRight size={17} />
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
        <span className="nm-badge">
          <ShieldCheck size={16} /> Verified profiles · Zero brokerage
        </span>
        <h1>
          Find your place. <span>Meet your people.</span>
        </h1>
        <p>Discover rooms, PGs and flatmates who fit your lifestyle.</p>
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
          {destinations.slice(0, 5).map(c => (
            <Link key={c} to={discovery(people, c, max)}>
              {c}
            </Link>
          ))}
        </div>
        <img
          src="/landing/welcome.webp"
          srcSet="/landing/welcome-small.webp 770w, /landing/welcome.webp 1540w"
          sizes="(max-width: 860px) 100vw, 860px"
          alt="Three flatmates settling in with moving boxes, keys and a sleepy cat"
          width="1540"
          height="780"
          fetchPriority="high"
        />
      </section>
    </div>
  );
}
