import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Moon,
  Users,
  Soup,
  Sparkles,
  IndianRupee,
  Volume2,
  Check,
  ChevronDown,
  MessagesSquare,
  Heart,
  RotateCcw,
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
    choices: ['Veg', 'Non-veg'],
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

const initial = [0, 1, 0, 0, 0, 0];

function MatchDial({ score }: { score: number }) {
  return (
    <div className="nm-dial">
      <svg
        viewBox="0 0 320 194"
        aria-hidden="true"
        fill="none"
        strokeLinecap="round"
      >
        {Array.from({ length: 51 }, (_, i) => (
          <path
            key={i}
            d="M160 11v21"
            transform={`rotate(${(i - 25) * 4} 160 160)`}
            strokeWidth="5"
            stroke={
              i * 2 <= score
                ? `hsl(${35 - i * 0.52} 100% ${57 + i * 0.04}%)`
                : '#e5dfd9'
            }
          />
        ))}
      </svg>
      <div>
        <Heart fill="currentColor" size={24} />
        <strong key={score}>
          {score}
          <span>%</span>
        </strong>
        match with Riya
      </div>
    </div>
  );
}

export default function Matching() {
  const [picks, setPicks] = useState(initial);
  const { score } = teamUpFit(sampleProfile(picks), riya);
  const differences = topics.filter((t, i) => picks[i] !== t.other);
  return (
    <section className="nm-fit" id="community" aria-labelledby="fit-title">
      <div className="nm-wrap">
        <header>
          <small>Lifestyle matching</small>
          <h2 id="fit-title">
            Would you <span>click?</span>
          </h2>
          <p>
            Try a match with Riya, a sample flatmate. Change your answers to see
            the score update.
          </p>
        </header>
        <div className="nm-result" role="status" aria-atomic="true">
          {score !== null && <MatchDial score={score} />}
          <p>
            {differences.length ? (
              <>
                Talk about{' '}
                <b>{differences.map(t => t.name.toLowerCase()).join(', ')}</b>
              </>
            ) : (
              <b>All six preferences match</b>
            )}
          </p>
        </div>
        <div className="nm-compare">
          <table aria-label="Compare your preferences with Riya">
            <thead>
              <tr>
                <th scope="col">Topic</th>
                <th scope="col">You</th>
                <th scope="col">Riya</th>
              </tr>
            </thead>
            <tbody>
              {topics.map(
                ({ key, name, icon: Icon, choices, other, question }, i) => {
                  const same = other === picks[i];
                  return (
                    <tr key={key}>
                      <th scope="row">
                        <Icon size={18} />
                        {name}
                      </th>
                      <td>
                        <label>
                          <select
                            aria-label={question}
                            value={picks[i]}
                            onChange={e => {
                              const chosen = Number(e.target.value);
                              setPicks(prev =>
                                prev.map((p, j) => (i === j ? chosen : p))
                              );
                            }}
                          >
                            {choices.map((choice, n) => (
                              <option key={choice} value={n}>
                                {choice}
                              </option>
                            ))}
                          </select>
                          <ChevronDown size={15} />
                        </label>
                      </td>
                      <td>
                        <span>
                          {choices[other]}
                          {same ? (
                            <Check aria-label="Same preference" size={16} />
                          ) : (
                            <MessagesSquare
                              aria-label="Different preference"
                              size={16}
                            />
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                }
              )}
            </tbody>
          </table>
          <div className="nm-scenario">
            <p>
              Private rooms · Adyar, Chennai. Your answers here aren’t saved.
            </p>
            <button
              disabled={picks.every((v, i) => initial[i] === v)}
              onClick={() => setPicks(initial)}
            >
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        </div>
        <Link to="/explore?tab=roommates" className="nm-action">
          Find flatmates <ArrowRight size={18} />
        </Link>
      </div>
    </section>
  );
}
