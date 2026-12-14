import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, LockKeyhole, IndianRupee } from 'lucide-react';
const safeguards = [
  [BadgeCheck, 'Manual ID checks', 'Look for the verification badge.'],
  [LockKeyhole, 'Private phone numbers', 'Both people must accept first.'],
  [IndianRupee, 'Zero brokerage', 'Connect directly with the host.'],
] as const;
export default function Trust() {
  return (
    <section className="nm-trust">
      <div className="nm-wrap">
        <div>
          <small>04 &nbsp; / &nbsp; Trust &amp; safety</small>
          <h2>You hold the keys.</h2>
          <p>
            Choose who you connect with. Report a listing or block someone at
            any time.
          </p>
          <Link className="nm-next" to="/trust">
            How trust works <ArrowRight />
          </Link>
        </div>
        <img
          alt=""
          loading="lazy"
          src="/landing/keys.webp"
          width="660"
          height="660"
        />
        <ul>
          {safeguards.map(([Icon, title, text]) => (
            <li key={title}>
              <Icon strokeWidth={1.5} />
              <div>
                <b>{title}</b>
                {text}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
