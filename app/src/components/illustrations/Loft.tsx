import { Sun, Moon, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
export default function Loft({
  night,
  onSwitch,
}: {
  night: boolean;
  onSwitch: () => void;
}) {
  return (
    <figure className="loft">
      <img
        fetchPriority="high"
        src="/landing/loft-day.webp"
        width="1360"
        height="1145"
        alt="An open loft with arched windows, a sleeping cat and a reading nook"
      />
      <img loading="lazy" src="/landing/loft-night.webp" alt="" />
      <Link className="loft-pin" to="/explore?tab=rooms">
        <i />
        Private rooms <ArrowUpRight size={15} />
      </Link>
      <Link className="loft-pin" to="/explore?tab=roommates">
        <i />
        Flatmates <ArrowUpRight size={15} />
      </Link>
      <button
        className="loft-switch"
        onClick={onSwitch}
        aria-pressed={night}
        aria-label="Night lighting"
      >
        <Sun size={18} />
        <Moon size={18} />
      </button>
    </figure>
  );
}
