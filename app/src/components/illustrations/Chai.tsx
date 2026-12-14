import { HeartHandshake } from 'lucide-react';
export default function Chai() {
  return (
    <figure className="nm-chai" aria-label="Example of a lifestyle match">
      <img
        src="/landing/ritual.webp"
        alt="Flatmates sharing chai"
        loading="lazy"
        width="970"
        height="970"
      />
      <span>
        <HeartHandshake size={20} />
        92% match
      </span>
    </figure>
  );
}
