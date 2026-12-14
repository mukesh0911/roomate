import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  LockKeyhole,
  IndianRupee,
  MessageSquare,
  HeartHandshake,
  ShieldCheck,
} from 'lucide-react';
const safeguards = [
  [BadgeCheck, 'ID verification', 'Look for a badge after a manual ID check.'],
  [LockKeyhole, 'Phone privacy', 'Numbers stay hidden until both accept.'],
  [ShieldCheck, 'Listing reviews', 'Room submissions are moderated.'],
  [IndianRupee, 'Zero brokerage', 'Speak directly to the person listing.'],
  [HeartHandshake, 'Lifestyle matching', 'Compare six parts of daily life.'],
  [MessageSquare, 'Chat controls', 'Report or block someone at any time.'],
] as const;
export default function Trust() {
  return (
    <section className="nm-trust">
      <div className="nm-wrap">
        <div>
          <small>Why NestMate</small>
          <h2>
            A shared home starts with <span>trust.</span>
          </h2>
          <p>
            Get to know the people behind the listing before you share your
            details.
          </p>
          <Link className="nm-next" to="/trust">
            How we check profiles <ArrowRight />
          </Link>
        </div>
        <ul>
          {safeguards.map(([Icon, title, text]) => (
            <li key={title}>
              <Icon strokeWidth={1.6} />
              <div>
                <h3>{title}</h3>
                {text}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
