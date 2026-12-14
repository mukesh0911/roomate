import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
const cards = [
  ['Manual ID verification', 'Look for the badge after an ID check.'],
  ['Your number stays private', 'Both people must accept first.'],
  ['₹0 brokerage', 'Connect directly with the person listing.'],
];
export default function Trust() {
  return (
    <section className="nm-split nm-trust">
      <div>
        <small>Trust &amp; safety</small>
        <h2>You decide who gets in touch.</h2>
        <p>
          Check verification badges before you connect. If something feels off,
          report a listing or block a person at any time.
        </p>
        <Link to="/trust" className="nm-next">
          How trust works <ArrowRight />
        </Link>
      </div>
      <ul>
        {cards.map(([title, copy], i) => (
          <li key={title}>
            <img
              alt=""
              loading="lazy"
              width="72"
              height="72"
              src={'/landing/spot-' + i + '.webp'}
            />
            <div>
              <b>{title}</b>
              {copy}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
