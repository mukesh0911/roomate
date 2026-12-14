import Steps from '@/sections/landing/Steps';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import Footer from '@/sections/landing/Footer';
import Closing from '@/sections/landing/Closing';
import Cities from '@/sections/landing/Cities';
import Trust from '@/sections/landing/Trust';
import Spaces, { LiveRooms } from '@/sections/landing/Spaces';
import Chat from '@/sections/landing/Chat';
import Matching from '@/sections/landing/Matching';
import { useAuth } from '@/hooks/useAuth';
import Welcome from '@/sections/landing/Welcome';
import '@/styles/landing-tokens.css';
export default function LandingPage() {
  const { user } = useAuth();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [hash]);
  const listingUrl = user?.uid
    ? '/explore?post=1'
    : '/login?returnTo=%2Fexplore%3Fpost%3D1';
  return (
    <div className="nm-home">
      <main id="main-content" tabIndex={-1}>
        <Welcome listingUrl={listingUrl} signedIn={!!user?.uid} />
        <Cities />
        <Spaces listingUrl={listingUrl} />
        <Trust />
        <Matching />
        <Steps />
        <Chat />
        <LiveRooms />
        <Closing />
      </main>
      <Footer listingUrl={listingUrl} />
    </div>
  );
}
