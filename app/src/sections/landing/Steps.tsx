import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  MapPin,
  BedDouble,
  CalendarDays,
  KeyRound,
} from 'lucide-react';
import Chat from './Chat';

const steps = [
  {
    title: 'Create your profile',
    body: 'Choose your city, set a rent limit and share what a typical day at home looks like.',
    icon: MapPin,
    tag: 'Adyar, Chennai',
    action: 'Set up my profile',
    to: '/profile',
  },
  {
    title: 'Explore your options',
    body: 'Compare rooms and PGs by rent, or find a flatmate whose routine fits yours.',
    icon: BedDouble,
    tag: 'Private room',
    action: 'Explore rooms',
    to: '/explore?tab=rooms',
  },
  {
    title: 'Meet your match',
    body: 'Ask about the home in private chat. Suggest a time to visit and meet the people who live there.',
    icon: CalendarDays,
    tag: 'Saturday, 11 AM',
    action: 'Try a tour proposal',
    to: null,
  },
  {
    title: 'Move in',
    body: 'Visit first. Agree on rent, the deposit and house rules before you collect the keys.',
    icon: KeyRound,
    tag: 'Move-in day',
    action: 'Read safety tips',
    to: '/safety',
  },
];
export default function Steps() {
  const [active, setActive] = useState(0);
  const demo = useRef<HTMLDivElement>(null);
  const { icon: Icon, tag } = steps[active];
  function showChat() {
    const panel = demo.current?.querySelector('details');
    if (!panel) return;
    panel.open = true;
    panel.querySelector('summary')?.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'start' });
  }
  return (
    <>
      <section
        className="nm-wrap nm-steps"
        id="how"
        aria-labelledby="steps-heading"
      >
        <header>
          <small>From search to move-in</small>
          <h2 id="steps-heading">
            How it <span>works</span>
          </h2>
        </header>
        <figure data-step={active}>
          <svg viewBox="0 0 440 350" aria-hidden="true">
            <path d="M69 295 C-38 222 121 148 60 90 C19 48 2 138 110 112 S324 -19 393 47 C454 106 317 143 398 225 Q456 301 283 312" />
          </svg>
          <img
            key={active}
            loading="lazy"
            width="390"
            height="390"
            src={'/landing/stage-' + active + '.webp'}
            alt=""
          />
          <figcaption key={tag}>
            <Icon size={18} />
            {tag}
          </figcaption>
        </figure>
        <ol>
          {steps.map(({ title, body, action, to }, i) => (
            <li key={title}>
              <h3>
                <button
                  aria-expanded={active === i}
                  aria-controls={'nm-step-' + i}
                  aria-disabled={active === i}
                  onClick={() => setActive(i)}
                >
                  <span>0{i + 1}</span>
                  {title}
                  <ChevronDown size={20} />
                </button>
              </h3>
              <div id={'nm-step-' + i} hidden={active !== i}>
                <p>{body}</p>
                {to ? (
                  <Link to={to} className="nm-next">
                    {action}
                    <ArrowRight />
                  </Link>
                ) : (
                  <button onClick={showChat} className="nm-next">
                    {action}
                    <ArrowRight />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
      <div ref={demo}>
        <Chat />
      </div>
    </>
  );
}
