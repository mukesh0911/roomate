import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  LockKeyhole,
  ArrowRight,
  CheckCheck,
  BadgeCheck,
} from 'lucide-react';
export default function Chat() {
  const [sent, setSent] = useState(false);
  return (
    <details className="nm-chat">
      <summary>Try the private chat demo</summary>
      <div className="nm-split">
        <div className="nm-phone">
          <div>
            <img
              alt=""
              src="/landing/stage-0.webp"
              loading="lazy"
              width="40"
              height="40"
            />
            Riya <BadgeCheck color="#087757" size={17} />
            <span>Chat demo</span>
          </div>
          <aside>
            <LockKeyhole size={15} /> +91 ••••• •••••
          </aside>
          <div>Is the room still available?</div>
          <div>Yes! Want to see it on Saturday?</div>
          <div className="nm-tour" data-sent={sent}>
            <CalendarDays color="#c5401d" />
            <strong>Room visit</strong>
            {sent
              ? 'Visit proposed for Saturday at 11 AM'
              : 'Saturday at 11 AM'}
            <button
              aria-live="polite"
              aria-label={sent ? 'Reset visit demo' : 'Propose a tour'}
              onClick={() => setSent(!sent)}
            >
              {sent ? (
                <>
                  <CheckCheck size={18} /> Reset demo
                </>
              ) : (
                'Propose a tour'
              )}
            </button>
          </div>
        </div>
        <div>
          <small>Private chat</small>
          <h2>
            Say hello. <br />
            Plan a visit.
          </h2>
          <p>
            Ask about rent, meet the flatmates and suggest a time to visit, all
            in one real-time chat.
          </p>
          <p>
            Your phone number stays hidden until you both accept the connection.
          </p>
          <Link className="nm-next" to="/how-it-works">
            See how it works <ArrowRight />
          </Link>
        </div>
      </div>
    </details>
  );
}
