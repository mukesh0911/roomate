import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import Chai from '@/components/illustrations/Chai';
const topics = [
  ['Sleep', 'What time do you like the house to go quiet?'],
  ['Budget', 'How much can we each spend on rent and bills?'],
  ['Cleaning', 'Do you prefer a cleaning rota or a shared cleaner?'],
  ['Food & smoking', 'What are your kitchen and smoking boundaries?'],
  ['Guests', 'How often do you like having friends over?'],
  ['House rules', 'What’s one house rule you’d never compromise on?'],
];
export default function Matching() {
  const [active, setActive] = useState(0);
  return (
    <section className="nm-split" id="how">
      <Chai />
      <div>
        <small>01 &nbsp; / &nbsp; Lifestyle matching</small>
        <h2>Could you share a Sunday?</h2>
        <p>
          Your match score compares six parts of daily life. Pick a topic for a
          question to ask your next flatmate.
        </p>
        <div className="nm-topics">
          {topics.map(([topic], i) => (
            <button
              key={topic}
              aria-pressed={active === i}
              onClick={() => setActive(i)}
            >
              {topic}
            </button>
          ))}
        </div>
        <blockquote aria-live="polite">
          <span key={active}>“{topics[active][1]}”</span>
        </blockquote>
        <Link className="nm-next" to="/explore?tab=roommates">
          Find flatmates <ArrowRight />
        </Link>
      </div>
    </section>
  );
}
