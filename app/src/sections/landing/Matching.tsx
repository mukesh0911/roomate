import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import Chai from '@/components/illustrations/Chai';
export default function Matching() {
  return (
    <section id="how" className="nm-warm">
      <div className="nm-split">
        <div>
          <small>Lifestyle matching</small>
          <h2>Same rent. Same rhythm?</h2>
          <p>
            Early bird or night owl? See how your routines line up before you
            connect. Compare your match score across six traits.
          </p>
          <ul>
            {[
              'Monthly budget',
              'Sleep schedule',
              'Cleanliness',
              'Food & smoking',
              'Guests',
              'House rules',
            ].map(t => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <Link className="nm-next" to="/explore?tab=roommates">
            Find flatmates <ArrowRight />
          </Link>
        </div>
        <Chai />
      </div>
    </section>
  );
}
