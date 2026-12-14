import { HeartHandshake, Moon } from 'lucide-react';
export default function Chai() {
  return (
    <figure className="nm-chai" aria-label="Example of a lifestyle match">
      <img
        src="/landing/chai.webp"
        alt="Flatmates sharing chai"
        loading="lazy"
        width="940"
        height="752"
      />
      <span>
        <HeartHandshake size={20} />
        92% match
      </span>
      <span>
        <Moon size={17} />
        Both night owls
      </span>
    </figure>
  );
}
