import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Brand } from './Welcome';
export default function Footer({ listingUrl }: { listingUrl: string }) {
  const groups = [
    {
      title: 'Discover',
      links: [
        ['Rooms', '/explore?tab=rooms'],
        ['PGs & coliving', '/explore?tab=pg'],
        ['Flatmates', '/explore?tab=roommates'],
        ['Popular cities', '#cities'],
      ],
    },
    {
      title: 'NestMate',
      links: [
        ['About us', '/about'],
        ['How it works', '/how-it-works'],
        ['List your space', listingUrl],
        ['Help centre', '/help'],
      ],
    },
    {
      title: 'Your safety',
      links: [
        ['Safety tips', '/safety'],
        ['Trust', '/trust'],
        ['Privacy', '/privacy'],
        ['Terms', '/terms'],
      ],
    },
  ];

  return (
    <footer className="nm-footer nm-wrap">
      <div>
        <Brand />
        <p>Find your people. Find your place.</p>
      </div>
      {groups.map(g => (
        <div key={g.title}>
          <b>{g.title}</b>
          {g.links.map(([name, url]) =>
            url.startsWith('#') ? (
              <a key={name} href={url}>
                {name}
              </a>
            ) : (
              <Link key={name} to={url}>
                {name}
              </Link>
            )
          )}
        </div>
      ))}
      <div>
        <b>Newsletter</b>
        <p>Get NestMate updates by email.</p>
        <Link className="nm-next" to="/newsletter">
          Sign up <ArrowUpRight />
        </Link>
      </div>
      <div>
        © {new Date().getFullYear()} NestMate
        <a href="/landing/credits.txt">Photo credits</a>
      </div>
    </footer>
  );
}
