const steps = [
  ['Create your profile', 'Share your budget, city and routine.'],
  ['Explore your options', 'Compare rooms, PGs and flatmates.'],
  ['Meet your match', 'Chat privately and plan a visit.'],
  ['Move in', 'Agree on rent and house rules.'],
];
export default function Steps() {
  return (
    <section className="nm-wrap nm-steps" id="how">
      <small>From search to move-in</small>
      <h2>How it works</h2>
      <ol>
        {steps.map(([title, body], index) => (
          <li key={title}>
            <img
              loading="lazy"
              width="390"
              height="390"
              src={'/landing/stage-' + index + '.webp'}
              alt=""
            />
            <h3>
              {index + 1}. {title}
            </h3>
            <p>{body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
