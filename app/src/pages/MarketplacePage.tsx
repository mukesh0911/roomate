import { Bell, Bookmark, ChevronDown, Compass, Home, ListChecks, MessageCircle, Plus, Search, ShieldQuestion, UserRound } from 'lucide-react';
import { Link, NavLink, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useStore } from '@/store/useStore';
import { Discovery, EntityDetail } from '@/features/marketplace/Discovery';
import Profile from '@/features/marketplace/Profile';
import Hosting from '@/features/marketplace/Hosting';
import Inbox from '@/features/marketplace/Inbox';
import Notifications from '@/features/marketplace/Notifications';
import { Status } from '@/features/marketplace/UI';
import { cities } from '@/lib/staticData';
import '@/features/marketplace/marketplace.css';

const nav = [['/explore', 'Explore', Compass], ['/saved', 'Saved', Bookmark], ['/messages', 'Inbox', MessageCircle], ['/listings', 'My listings', ListChecks], ['/profile', 'Profile', UserRound]] as const;
function Brand() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 2.5 11H5v9h5.5v-6h3v6H19v-9h2.5z"/></svg>; }
export default function MarketplacePage() {
  const { user, profile, isLoading, error } = useAuth(), { openAuthModal } = useStore(), location = useLocation(), [params] = useSearchParams(), navigate = useNavigate();
  const path = location.pathname, protectedPage = path !== '/explore', person = params.get('person'), room = params.get('room');
  const login = () => openAuthModal({ redirect: path + location.search, title: 'Continue with NestMate', subtitle: 'Sign in to save rooms, manage your account and connect with members.' });
  if (path === '/explore' && params.get('post') === '1') return <Navigate to="/listings?new=1" replace/>;
  const title = room ? 'Room details' : person ? 'Roommate profile' : nav.find(([to]) => to === path)?.[1] || 'Notifications';
  const search = (form: HTMLFormElement) => {
    const data = new FormData(form), next = new URLSearchParams(path === '/explore' ? window.location.search : undefined);
    next.delete('room'); next.delete('person'); next.delete('q');
    for (const key of ['city', 'locality']) { const value = String(data.get(key) || '').trim(); if (value) next.set(key, value); else next.delete(key); }
    navigate('/explore?' + next);
  };
  return <div className={`marketplace nm-explore-root${path !== '/explore' || room || person ? ' ns' : ''}${path === '/messages' ? ' chat' : ''}${path === '/messages' && params.get('chat') ? ' nm-chat-open' : ''}`}>
    <aside className="rail"><Link className="lg" to="/" aria-label="NestMate home"><Brand/></Link><nav aria-label="Main navigation">{nav.map(([to, label, Icon]) => <NavLink className="nv" key={to} to={to}><span className="ic"><Icon className="i"/></span><span className="nv-lbl">{label}</span></NavLink>)}</nav><div className="sp"/><Link className="nv" to="/help"><span className="ic"><ShieldQuestion className="i"/></span><span className="nv-lbl">Help & safety</span></Link>{!user && <button className="nv" onClick={login}><span className="ic"><UserRound className="i"/></span><span>Sign in</span></button>}</aside>
    <div className="app"><header className="top"><Link className="lgm" to="/" aria-label="NestMate home"><Brand/></Link><span className="mtt">{title}</span>
      <form className="search" role="search" key={path + ':' + (params.get('city') || '') + ':' + (params.get('locality') || '')} onSubmit={e => { e.preventDefault(); search(e.currentTarget); }}>
        <span className="nm-search-city"><select className="city" name="city" aria-label="Search city" defaultValue={params.get('city') || ''} onChange={e => { const form = e.currentTarget.form!; (form.elements.namedItem('locality') as HTMLInputElement).value = ''; search(form); }}><option value="">All Cities</option>{cities.map(city => <option key={city}>{city}</option>)}</select><ChevronDown size={15}/></span>
        <input name="locality" placeholder="Search locality" aria-label="Search locality" defaultValue={params.get('locality') || params.get('q') || ''}/><button className="go" aria-label="Search" title="Search"><Search className="i"/></button>
      </form><div className="tr2"><Link className="post" to="/listings?new=1">Post a room</Link><Link className="ib" aria-label="Notifications" title="Notifications" to="/notifications"><Bell className="i"/></Link>{!user && <button className="nm-header-signin" onClick={login}>Sign in</button>}</div>
    </header>
    <main id="main-content" tabIndex={-1} className="pg mp-main" key={user?.uid || 'guest'}>{protectedPage && isLoading ? <Status loading/> : protectedPage && !user ? <div className="mp-panel mp-welcome"><Home size={32}/><h1>Your next chapter starts here</h1><p>Sign in to keep your favourites, connect with people and manage your rooms. Your profile stays private until you choose to publish it.</p><button className="mp-button" onClick={login}>Sign in or create account</button><Link to="/explore?tab=rooms">Browse rooms first →</Link></div> : <>{error && <Status error={error}/>}<MarketplaceContent path={path} person={person} room={room} accountRevision={profile?.updatedAt?.seconds}/></>}</main>
    </div><nav className="bb" aria-label="Mobile navigation">{[nav[0], nav[1]].map(([to, label, Icon]) => <NavLink className="nv" to={to} key={to}><span className="ic"><Icon className="i"/></span><span>{label}</span></NavLink>)}<Link className="nm-post-nav" to="/listings?new=1" aria-label="Post a room"><span className="fab"><Plus className="i"/></span><span>Post</span></Link>{[nav[2], nav[4]].map(([to, label, Icon]) => <NavLink className="nv" to={to} key={to}><span className="ic"><Icon className="i"/></span><span>{label}</span></NavLink>)}</nav>
  </div>;
}
function MarketplaceContent({ path, person, room }: { path: string; person: string | null; room: string | null; accountRevision?: number }) {
  if (path === '/profile') return <Profile/>;
  if (path === '/listings') return <Hosting/>;
  if (path === '/messages') return <Inbox/>;
  if (path === '/notifications') return <Notifications/>;
  if (path === '/saved') return <Discovery savedOnly/>;
  if (room || person) return <EntityDetail key={`${room || person}:${!!person}`} id={(room || person)!} person={!!person && !room}/>;
  return <Discovery/>;
}
