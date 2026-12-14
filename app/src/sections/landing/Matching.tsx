import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Moon,
  Sun,
  Users,
  Soup,
  Sparkles,
  IndianRupee,
  Volume2,
  Check,
} from 'lucide-react';
import { teamUpFit } from '@/lib/compatibilityV3';

const topics = [
  {
    name: 'Sleep',
    icon: Moon,
    key: 'sleep',
    question: 'What’s your sleep routine?',
    choices: ['Early bird', 'Night owl'],
    values: ['early', 'late'],
    other: 0,
  },
  {
    name: 'Rent',
    icon: IndianRupee,
    key: 'budget',
    question: 'Your monthly rent limit?',
    choices: ['₹12,000', '₹15,000'],
    values: ['12000', '15000'],
    other: 1,
  },
  {
    name: 'Chores',
    icon: Sparkles,
    key: 'cleanliness',
    question: 'How tidy are you?',
    choices: ['Very tidy', 'Relaxed'],
    values: ['high', 'relaxed'],
    other: 0,
  },
  {
    name: 'Food',
    icon: Soup,
    key: 'diet',
    question: 'What’s on your plate?',
    choices: ['Vegetarian', 'Non-veg'],
    values: ['veg', 'non_veg'],
    other: 0,
  },
  {
    name: 'Guests',
    icon: Users,
    key: 'guests',
    question: 'Friends over at home?',
    choices: ['Rarely', 'Often'],
    values: ['rarely', 'often'],
    other: 1,
  },
  {
    name: 'Noise',
    icon: Volume2,
    key: 'noise',
    question: 'How much noise is okay?',
    choices: ['Very little', 'Some noise'],
    values: ['low', 'moderate'],
    other: 0,
  },
];

function sampleProfile(picks: number[]) {
  const answers: Record<string, string> = {};
  let budget = 0;
  topics.forEach(({ key, values }, i) => {
    if (key === 'budget') budget = Number(values[picks[i]]);
    else answers[key] = values[picks[i]];
  });
  return {
    city: 'Chennai',
    localities: ['Adyar'],
    budget,
    preferredRoomTypes: ['Private room'],
    occupancyPreference: 'single',
    personalLifestyle: { version: 1, answers },
  };
}
const riya = sampleProfile(topics.map(t => t.other));

export default function Matching() {
  const [active, setActive] = useState(0);
  const [picks, setPicks] = useState([0, 1, 0, 0, 0, 0]);
  const { score } = teamUpFit(sampleProfile(picks), riya);
  const topic = topics[active];
  const night = picks[0] === 1;
  const Badge = active === 0 && !night ? Sun : topic.icon;
  return (
    <section
      className="nm-fit"
      id="community"
      aria-labelledby="fit-title"
      data-night={night}
    >
      <div className="nm-wrap">
        <div className="nm-fit-title">
          <small>Lifestyle matching</small>
          <h2 id="fit-title">
            Same home. <span>Same rhythm?</span>
          </h2>
          <p>
            Try a match with Riya, a sample flatmate. Change a preference to see
            how it affects your score.
          </p>
        </div>
        <figure>
          <img
            loading="lazy"
            width="1374"
            height="1145"
            src="/landing/loft-day.webp"
            alt="A shared loft with a reading nook and a sleeping cat"
          />
          <img
            loading="lazy"
            width="1374"
            height="1145"
            src="/landing/loft-night.webp"
            alt=""
          />
          <span key={topic.name + picks[active]}>
            <Badge size={17} />
            {topic.choices[picks[active]]}
          </span>
          <figcaption aria-live="polite" aria-atomic="true">
            <strong key={score}>{score}%</strong> match with Riya
          </figcaption>
        </figure>
        <div className="nm-fit-demo">
          <div
            className="nm-traits"
            role="group"
            aria-label="Compare preferences"
          >
            {topics.map(({ name, icon: Icon }, i) => (
              <button
                key={name}
                aria-pressed={active === i}
                onClick={() => setActive(i)}
              >
                <Icon size={19} />
                {name}
              </button>
            ))}
          </div>
          <div className="nm-choice" key={active}>
            <h3 id="fit-question">{topic.question}</h3>
            <div role="group" aria-labelledby="fit-question">
              {topic.choices.map((label, i) => (
                <button
                  key={label}
                  aria-pressed={picks[active] === i}
                  onClick={() =>
                    setPicks(picks.map((p, j) => (j === active ? i : p)))
                  }
                >
                  {picks[active] === i && <Check size={16} />}
                  {label}
                </button>
              ))}
            </div>
            <p>
              Riya’s pick · <b>{topic.choices[topic.other]}</b>
            </p>
          </div>
          <p className="nm-scenario">
            Both profiles want a private room in Adyar, Chennai. Demo choices
            aren’t saved.
          </p>
          <Link to="/explore?tab=roommates" className="nm-next">
            Find flatmates <ArrowRight />
          </Link>
        </div>
      </div>
    </section>
  );
}
