import { Link } from 'react-router-dom';
import { Plus, ArrowRight } from 'lucide-react';
const faq = [
  [
    'Is NestMate brokerage free?',
    'Yes. You connect directly with hosts and flatmates. Rent, deposits and shared bills are separate.',
  ],
  [
    'How does lifestyle matching work?',
    'Add your budget and daily preferences to your profile. Use the compatibility score to compare routines and ask about anything that matters to you.',
  ],
  [
    'Who can see my phone number?',
    'Your number stays hidden until you and the other person both accept the connection.',
  ],
  [
    'Can I arrange a room visit?',
    'Yes. Propose a time in chat and wait for the other person to confirm before visiting.',
  ],
  [
    'Can I list just one bed?',
    'Yes. Use List Your Space to complete the five steps, submit your listing for review and manage available beds from your listings.',
  ],
];
export default function Closing() {
  return (
    <section className="nm-close nm-wrap" id="questions">
      <div>
        <div>
          <small>06 &nbsp; / &nbsp; FAQs</small>
          <h2>Before you move in</h2>
        </div>
        <div>
          {faq.map(([q, a]) => (
            <details name="faq" key={q}>
              <summary>
                {q}
                <Plus size={20} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
      <aside>
        <div>
          <h2>
            Find your next room &amp; flatmate — <span>brokerage free</span>
          </h2>
          <Link to="/explore" className="nm-action">
            Get started <ArrowRight size={19} />
          </Link>
        </div>
        <img
          loading="lazy"
          alt=""
          src="/landing/loft-night.webp"
          width="1360"
          height="1145"
        />
      </aside>
    </section>
  );
}
