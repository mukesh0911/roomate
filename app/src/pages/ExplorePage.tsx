// v2.4-owner-listings-placesloaded-sync-20261123
import { useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useStore } from '@/store/useStore';
import { mountExploreEngine } from '@/lib/exploreEngine';
import '../nestmate-explore.css';
import '../styles/explore-mobile-overhaul.css';
import '../styles/member.css';
import '../styles/premium-ui.css';

export type CategoryTab = 'all' | 'rooms' | 'roommates' | 'pg' | 'saved' | 'connections';

interface ExplorePageProps {
  initialNav?: string;
}

export default function ExplorePage({ initialNav = 'explore' }: ExplorePageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, profile, logout, refreshProfile, isLoading: authLoading } = useAuth();
  const openAuthModal = useStore(state => state.openAuthModal);
  const controlsRef = useRef<{
    syncAuth: (next: { user: typeof user; profile: typeof profile }) => void;
    syncRoute: (pathname: string, search: URLSearchParams) => void;
  } | null>(null);
  const authSnapshotRef = useRef({ user, profile });

  const currentNav = location.pathname.replace(/^\//, '') || initialNav;
  const isPublicRoute = ['explore', 'rooms', 'roommates', 'pg'].includes(currentNav) || !currentNav;
  const requiresSession = !isPublicRoute || ['post', 'action', 'openPrefs', 'onboarding', 'person', 'autoApply', 'autoConnect']
    .some(key => searchParams.has(key));
  const waitForInitialAuth = requiresSession || ['room', 'pg', 'place'].some(key => searchParams.has(key));
  const isPrivateAuthBlocked = authLoading && waitForInitialAuth;
  const authUid = user?.uid || '';

  useEffect(() => {
    authSnapshotRef.current = { user, profile };
    controlsRef.current?.syncAuth({ user, profile });
  }, [user, profile]);

  useEffect(() => {
    if (!rootRef.current || isPrivateAuthBlocked) return;
    controlsRef.current = null;

    let cancelled = false;
    let cleanup: (() => void) | undefined;
    // React can clean up a mount before the first paint. Avoid starting
    // duplicate subscriptions and rendering a discarded route in that case.
    queueMicrotask(() => {
      if (cancelled || !rootRef.current) return;
      // The imperative renderer also writes native history. Re-read the current
      // URL when auth UID transitions remount it, rather than a stale route snapshot.
      cleanup = mountExploreEngine({
        initialNav,
        location: { pathname: window.location.pathname },
        searchParams: new URLSearchParams(window.location.search),
        user: authSnapshotRef.current.user,
        profile: authSnapshotRef.current.profile,
        openAuthModal,
        refreshProfile,
        logout,
        navigate,
        onReady: (controls) => {
          controlsRef.current = controls;
        },
      });
    });

    return () => {
      cancelled = true;
      controlsRef.current = null;
      if (typeof cleanup === 'function') cleanup();
    };
  }, [initialNav, authUid, isPrivateAuthBlocked, navigate, openAuthModal, refreshProfile, logout]);

  useEffect(() => {
    controlsRef.current?.syncRoute(window.location.pathname, new URLSearchParams(window.location.search));
  }, [location, searchParams]);

  if (isPrivateAuthBlocked) {
    return <main id="main-content" tabIndex={-1} role="status" aria-live="polite" style={{ padding: '2rem' }}>Loading your account...</main>;
  }

  return (
    <div id="nm-explore-root" className="nm-explore-root" ref={rootRef}>
      <nav className="rail" id="rail" aria-label="Main"></nav>
      <div className="app">
        <header className="top">
          <Link to="/" className="lgm" aria-label="NestMate home">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500 2.500 11H5v9h5.500v-6h3v6H19v-9h2.500z" /></svg>
          </Link>
          <div className="mtt" id="mtt"></div>
          <div className="search" role="search">
            <button className="city" data-pop="c" aria-label="Change city" aria-expanded="false" aria-controls="ppc">
              {(profile?.city) || 'All Cities'} <svg className="i" style={{ width: '16px', height: '16px' }} viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
            </button>
            <input id="q" enterKeyHint="search" placeholder="Search" aria-label="Search by locality or landmark" />
            <button className="ib" id="sqc" data-sqc="1" style={{ display: 'none', minWidth: '40px', minHeight: '40px' }} aria-label="Clear search" title="Clear search">×</button>
            <button type="button" className="go" data-submit-search="1" aria-label="Submit search" title="Search">
              <svg className="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.500" /><path d="m16 16 4.500 4.500" /></svg>
            </button>
            <div className="pp" id="ppc"></div>
            <div className="pp" id="ppq"></div>
          </div>
          <div className="tr2" style={{ position: 'relative' }}>
            <button className="post" data-n="post" data-post-choice="1">+ Post</button>
            <button className="ib" data-pop="b" aria-label="Notifications" title="Notifications" aria-expanded="false" aria-controls="ppb">
              <svg className="i" viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.500 2h-15zM10 21h4" /></svg>
              <span className="dot" style={{ display: 'none' }}></span>
            </button>
            <div className="pp" id="ppb"></div>
          </div>
        </header>
        <main className="pg" id="main-content" tabIndex={-1}>
          <span className="vh" id="pgt" role="status" aria-live="polite"></span>
          <div className="hero" id="hero">
            <svg className="art" viewBox="0 0 380 170" aria-hidden="true">
              <circle cx="300" cy="46" r="74" fill="#fff" opacity=".09" />
              <circle cx="352" cy="140" r="54" fill="#fff" opacity=".08" />
              <g fill="#fff" opacity=".17">
                <rect x="120" y="82" width="38" height="88" rx="7" />
                <rect x="166" y="46" width="46" height="124" rx="7" />
                <rect x="220" y="96" width="36" height="74" rx="7" />
              </g>
              <g fill="#fff" opacity=".55">
                <rect x="130" y="96" width="7" height="9" rx="2" />
                <rect x="141" y="96" width="7" height="9" rx="2" />
                <rect x="130" y="112" width="7" height="9" rx="2" />
                <rect x="177" y="60" width="8" height="10" rx="2" />
                <rect x="191" y="60" width="8" height="10" rx="2" />
                <rect x="177" y="78" width="8" height="10" rx="2" />
                <rect x="191" y="96" width="8" height="10" rx="2" />
                <rect x="230" y="110" width="7" height="9" rx="2" />
              </g>
              <path d="M268 170v-66l36-30 36 30v66z" fill="#fff" />
              <rect x="293" y="132" width="22" height="38" rx="5" fill="#f0541e" />
              <rect x="276" y="108" width="12" height="12" rx="3" fill="#ffd0b5" />
              <rect x="320" y="108" width="12" height="12" rx="3" fill="#ffd0b5" />
              <path d="M226 40a15 15 0 1 1 30 0c0 12-15 28-15 28s-15-16-15-28z" fill="#fff" />
              <circle cx="241" cy="40" r="5.500" fill="#f0541e" />
              <path d="M196 16l3.500 9 9 3.500-9 3.500-3.500 9-3.500-9-9-3.500 9-3.500z" fill="#fff" />
              <path d="M350 70c0-6 9-8 12-2 3-6 12-4 12 2 0 7-12 14-12 14s-12-7-12-14z" fill="#fff" opacity=".85" />
            </svg>
            <h2 id="nm-hero-title" style={{ color: '#ffffff' }}>Find a room that fits your life</h2>
            <p id="nm-hero-sub" style={{ display: 'none' }}></p>
            <div className="cats" id="cats">
              <button className="chip" data-c="0" aria-pressed="true">All listings</button>
              <button className="chip" data-c="1" aria-pressed="false">Rooms &amp; flats</button>
              <button className="chip" data-c="2" aria-pressed="false">Roommates</button>
              <button className="chip" data-c="3" aria-pressed="false">PG &amp; coliving</button>
            </div>
          </div>
          <div className="hd">
            <h1 id="h1">All listings</h1>
            <div className="nm-rm-desktop-roles" id="nm-rm-desktop-roles" role="group" aria-label="Roommate type">
              <button type="button" data-rm-role="all" aria-pressed="true">All</button>
              <button type="button" data-rm-role="team_up" aria-pressed="false">Seekers</button>
              <button type="button" data-rm-role="hosts" aria-pressed="false">Hosts</button>
            </div>
            <p id="n"></p>
            <div className="ctl" id="ctl">
              <div className="nm-rm-role-dd-wrap" id="nm-rm-role-dd-wrap">
                <button
                  type="button"
                  className="pill nm-rm-role-btn"
                  id="btn-rm-role-dd"
                  aria-haspopup="menu"
                  aria-controls="rm-role-dd-menu"
                  aria-expanded="false"
                >
                  <span id="rm-role-dd-label">All</span>
                  <span className="nm-rm-caret" aria-hidden="true">&#9662;</span>
                </button>
                <div className="nm-rm-role-menu" id="rm-role-dd-menu" role="menu" aria-labelledby="btn-rm-role-dd">
                  <button type="button" className="nm-rm-role-opt sel" role="menuitemradio" aria-checked="true" data-rm-role="all">
                    <span>All</span>
                    <span className="nm-rm-chk" aria-hidden="true">&#10003;</span>
                  </button>
                  <button type="button" className="nm-rm-role-opt" role="menuitemradio" aria-checked="false" data-rm-role="team_up">
                    <span>Seekers</span>
                    <span className="nm-rm-chk" aria-hidden="true">&#10003;</span>
                  </button>
                  <button type="button" className="nm-rm-role-opt" role="menuitemradio" aria-checked="false" data-rm-role="hosts">
                    <span>Hosts</span>
                    <span className="nm-rm-chk" aria-hidden="true">&#10003;</span>
                  </button>
                </div>
              </div>
              <select className="pill" id="sort" aria-label="Sort">
                <option value="m">Best match</option>
                <option value="recent">Newest</option>
                <option value="a">Price: low to high</option>
                <option value="d">Price: high to low</option>
              </select>
              <button className="pill" id="fb" aria-label="Filters" title="Filters">
                <svg className="i" style={{ width: '18px', height: '18px' }} viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
                Filters<span className="cnt" id="cnt">0</span>
              </button>
              <button
                type="button"
                className="pill nm-teamup-icon-btn"
                id="btn-teamup-sheet"
                aria-label="Your Roommates profile & privacy"
                title="Preview card, visibility & privacy"
                aria-haspopup="dialog"
              >
                <span className="nm-teamup-dot" id="teamup-live-dot" style={{ display: 'none' }} aria-hidden="true"></span>
                <svg
                  className="i nm-teamup-ico"
                  style={{ width: '16px', height: '16px' }}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
                <span className="nm-teamup-lbl" id="teamup-lbl">Profile</span>
              </button>
              <div className="vt">
                <button aria-pressed="true" data-v="grid" aria-label="Grid view" title="Grid view">
                  <svg className="i" viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></svg>
                </button>
                <button aria-pressed="false" data-v="list" aria-label="List view" title="List view">
                  <svg className="i" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
                </button>
              </div>
            </div>
          </div>
          <section className="grid" id="g"></section>
        </main>
      </div>
      <nav className="bb" id="bb"></nav>
      <div className="ov" id="ov">
        <div className="sh" role="dialog" aria-modal="true" aria-label="Filters">
          <header>Filters<button className="ib" id="x" aria-label="Close"><svg className="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg></button></header>
          <div className="sb">
            <div className="sec nm-sort-sec" id="sec-sort">
              <h3>Sort by</h3>
              <div className="sg" id="sort-opts">
                <button type="button" data-sort-v="m" aria-pressed="true">Best match</button>
                <button type="button" data-sort-v="recent" aria-pressed="false">Newest</button>
                <button type="button" data-sort-v="a" aria-pressed="false">Price: low to high</button>
                <button type="button" data-sort-v="d" aria-pressed="false">Price: high to low</button>
              </div>
            </div>
            <div className="sec"><h3>Monthly budget <span id="bv"></span></h3><input type="range" id="bud" min="0" max="100000" step="1000" defaultValue="100000" aria-label="Maximum monthly budget" /></div>
            <div className="sec"><h3>Move-in</h3><div className="sg" data-g="move"><button type="button" data-v="999" aria-pressed="true">Any time</button><button type="button" data-v="7" aria-pressed="false">Within 7 days</button><button type="button" data-v="15" aria-pressed="false">Within 15 days</button><button type="button" data-v="30" aria-pressed="false">Within 30 days</button></div></div>
            <div className="sec nm-room-type-filter" id="sec-place"><h3>Place</h3><div className="sg" id="types"><button type="button" data-v="Private room" aria-pressed="false">Private room</button><button type="button" data-v="Shared room" aria-pressed="false">Shared room</button><button type="button" data-v="Full flat" aria-pressed="false">Full flat</button></div></div>
            <div className="sec"><h3>Roommate gender</h3><div className="sg" data-g="gender"><button type="button" data-v="Any" aria-pressed="true">Any</button><button type="button" data-v="Female" aria-pressed="false">Female</button><button type="button" data-v="Male" aria-pressed="false">Male</button></div></div>
            <div className="sec nm-pg-opts-sec" id="sec-pg-opts"><h3>Stay type &amp; meals</h3><div className="sg" id="pg-opts"><button type="button" data-pg-k="coliving" aria-pressed="false">Coliving only</button><button type="button" data-pg-k="meals" aria-pressed="false">Meals included</button><button type="button" data-pg-k="single" aria-pressed="false">Single sharing</button><button type="button" data-pg-k="shared" aria-pressed="false">Shared room</button></div></div>
            <div className="sec" id="sec-match-score"><h3>Compatibility</h3><div className="sg" id="match-opts"><button type="button" id="hm" data-k="himatch" aria-pressed="false">High match (70%+)</button></div></div>
            <div className="sec" id="sec-good-to-have"><h3>Good to have</h3><div className="sg" id="opts"><button type="button" data-k="furn" id="opt-furn" aria-pressed="false">Fully furnished</button><button type="button" data-k="ver" aria-pressed="false">Verified only</button></div></div>
          </div>
          <footer><button type="button" className="ln" id="rs">Reset all</button><button type="button" className="apply" id="ap">Show results</button></footer>
        </div>
      </div>
      <div className="ov" id="nm-teamup-ov">
        <div className="sh nm-teamup-sh" role="dialog" aria-modal="true" aria-label="Your Roommates profile">
          <header>
            Your Roommates profile
            <button className="ib" id="nm-teamup-x" aria-label="Close">
              <svg className="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </header>
          <div className="sb nm-teamup-sb">
            <button type="button" className="nm-teamup-row" id="nm-teamup-preview-row">
              <span className="nm-teamup-row-text">
                <b>Preview my card</b>
                <small>See how your card appears to roommates</small>
              </span>
              <span className="nm-teamup-chev" aria-hidden="true">&#8250;</span>
            </button>
            <button type="button" className="nm-teamup-row" id="nm-teamup-prefs-row" data-go-prefs="1">
              <span className="nm-teamup-row-text">
                <b>Edit preferences</b>
                <small>Update budget, city, areas &amp; living habits</small>
              </span>
              <span className="nm-teamup-chev" aria-hidden="true">&#8250;</span>
            </button>
            <div className="nm-teamup-row">
              <span className="nm-teamup-row-text">
                <b>Visible to others</b>
                <small id="nm-teamup-vis-sub">Show your profile in Roommates discovery</small>
              </span>
              <button
                type="button"
                className="sw"
                id="nm-teamup-vis-toggle"
                role="switch"
                aria-checked="false"
                aria-label="Visible to others"
              ></button>
            </div>
            <div id="nm-teamup-vis-note" className="nm-teamup-vis-note" style={{ display: 'none' }}>
              <div id="nm-teamup-vis-note-text"></div>
              <button type="button" id="nm-teamup-fix-btn" className="msgb" style={{ marginTop: '10px', height: '38px', minHeight: '38px', padding: '0 14px', borderRadius: '999px', fontSize: '12.5px', width: 'auto' }}>Complete profile</button>
            </div>
          </div>
        </div>
      </div>
      <div className="ov" id="cfo"><div className="cfm" role="dialog" aria-modal="true" aria-label="Dialog"><div id="cfb"></div></div></div>
      <div className="toast" id="tst" role="status" aria-live="polite"></div>
      <div className="gone" id="gone">
        <div>
          <svg viewBox="0 0 160 120" width="150" height="112" aria-hidden="true"><circle cx="80" cy="62" r="46" fill="var(--bs)" /><path d="M52 90V60l28-22 28 22v30z" fill="#f0541e" /><rect x="72" y="68" width="16" height="22" rx="4" fill="#fff" /></svg>
          <h2>Your account has been deleted</h2>
          <p>Your account and private data have been removed. Shared messages remain available to other participants without your profile identity.</p>
          <button className="post" data-gone="1" style={{ display: 'inline-block' }}>Back to the start</button>
        </div>
      </div>
      <div className="pps" id="pps"></div>
      <div className="gv" id="gv" role="dialog" aria-modal="true" aria-label="Photos"></div>
      <div className="pf" id="pf" role="dialog" aria-modal="true" aria-label="Post a room">
        <div className="pft">
          <div className="lgm"><svg viewBox="0 0 24 24"><path d="M12 2.500 2.500 11H5v9h5.500v-6h3v6H19v-9h2.500z" /></svg></div>
          <div className="pseg" id="pseg"></div>
          <div className="pstr" id="pstr"></div>
          <button type="button" className="ghb" data-p="exit" aria-label="Close listing form">Close</button>
        </div>
        <div className="pfb" id="pfb">
          <div className="pfm" id="pfm"></div>
          <aside className="pfp" id="pfp"></aside>
        </div>
        <div className="pfbar" id="pfbar"></div>
      </div>
      {/* 5-Factor Match Breakdown Modal ("Why this %?") */}
      <div className="ov" id="nm-breakdown-ov" role="dialog" aria-modal="true" aria-label="Match Compatibility Breakdown">
        <div className="nm-breakdown-card">
          <div className="nm-breakdown-header">
            <div className="nm-breakdown-score-badge">
              <span className="nm-breakdown-score-num" id="nm-modal-score">—</span>
              <span id="nm-modal-score-label">Match</span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3 id="nm-modal-title">Compatibility Breakdown</h3>
              <p id="nm-modal-subtitle">How your preferences align with this room</p>
            </div>
            <button type="button" className="nm-chooser-close" data-close-breakdown="1" aria-label="Close dialog" title="Close dialog">&times;</button>
          </div>
          <div className="nm-breakdown-body">
            <div className="nm-factor-row">
              <div className="nm-factor-info">
                <b>Budget Fit</b>
                <span id="nm-score-budget-text">0 / 25 pts</span>
              </div>
              <div className="nm-bar-track"><div className="nm-bar-fill" id="nm-bar-budget" style={{ width: '0%' }}></div></div>
            </div>
            <div className="nm-factor-row">
              <div className="nm-factor-info">
                <b>Location &amp; Locality</b>
                <span id="nm-score-location-text">0 / 20 pts</span>
              </div>
              <div className="nm-bar-track"><div className="nm-bar-fill" id="nm-bar-location" style={{ width: '0%' }}></div></div>
            </div>
            <div className="nm-factor-row">
              <div className="nm-factor-info">
                <b id="nm-label-gender">Gender Requirement</b>
                <span id="nm-score-gender-text">0 / 20 pts</span>
              </div>
              <div className="nm-bar-track"><div className="nm-bar-fill" id="nm-bar-gender" style={{ width: '0%' }}></div></div>
            </div>
            <div className="nm-factor-row">
              <div className="nm-factor-info">
                <b id="nm-label-rules">House Rules &amp; Lifestyle Habits</b>
                <span id="nm-score-rules-text">0 / 20 pts</span>
              </div>
              <div className="nm-bar-track"><div className="nm-bar-fill" id="nm-bar-rules" style={{ width: '0%' }}></div></div>
            </div>
            <div className="nm-factor-row">
              <div className="nm-factor-info">
                <b id="nm-label-pref">Room &amp; Occupancy Preferences</b>
                <span id="nm-score-pref-text">0 / 15 pts</span>
              </div>
              <div className="nm-bar-track"><div className="nm-bar-fill" id="nm-bar-pref" style={{ width: '0%' }}></div></div>
            </div>
            <div className="nm-reasons-box" id="nm-reasons-box" style={{ display: 'none' }}>
              <h4>What shaped your match</h4>
              <ul id="nm-reasons-list"></ul>
            </div>
            <div className="nm-caveats-box" id="nm-caveats-box" style={{ display: 'none' }}>
              <h4>Things to Keep in Mind</h4>
              <ul id="nm-caveats-list"></ul>
            </div>
          </div>
          <div className="nm-breakdown-footer">
            <button type="button" className="ghb" data-action="fast-prefs">Refine my preferences</button>
            <button type="button" className="msgb" data-close-breakdown="1" style={{ width: 'auto', padding: '0 24px' }}>Done</button>
          </div>
        </div>
      </div>
      {/* Interactive Tour & Visit Scheduler Modal */}
      <div className="ov" id="nm-tour-scheduler-ov" role="dialog" aria-modal="true" aria-label="Schedule a Room Visit">
        <div className="nm-breakdown-card nm-tour-modal-card">
          <div className="nm-breakdown-header">
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3 style={{ margin: '0 0 4px', fontSize: '19px', fontWeight: 700 }}>Schedule a Visit</h3>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink2)' }}>Propose an in-person or live video tour directly in chat</p>
            </div>
            <button type="button" className="nm-chooser-close" data-close-tour-scheduler="1" aria-label="Close dialog" title="Close dialog">&times;</button>
          </div>
          <div className="nm-tour-modal-body">
            <label className="nm-tour-label">Tour Type</label>
            <div className="nm-tour-type-chips">
              <button type="button" className="chip active" data-tour-type="in_person">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" /></svg>
                <span>In-Person Visit</span>
              </button>
              <button type="button" className="chip" data-tour-type="video_tour">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="6" width="14" height="12" rx="2" /><polygon points="22 8 16 12 22 16 22 8" /></svg>
                <span>Live Video Tour</span>
              </button>
            </div>

            <label className="nm-tour-label" htmlFor="nm-tour-date-input">Preferred Date</label>
            <input type="date" id="nm-tour-date-input" className="nm-tour-input" />

            <label className="nm-tour-label" htmlFor="nm-tour-slot-select">Preferred Time Window</label>
            <select id="nm-tour-slot-select" className="nm-tour-input" defaultValue="Afternoon (2:00 PM - 4:00 PM)">
              <option value="Morning (10:00 AM - 12:00 PM)">Morning (10:00 AM - 12:00 PM)</option>
              <option value="Afternoon (2:00 PM - 4:00 PM)">Afternoon (2:00 PM - 4:00 PM)</option>
              <option value="Evening (5:00 PM - 7:00 PM)">Evening (5:00 PM - 7:00 PM)</option>
              <option value="Night (7:00 PM - 8:30 PM)">Night (7:00 PM - 8:30 PM)</option>
            </select>

            <label className="nm-tour-label" htmlFor="nm-tour-note-input">Note for Host (Optional)</label>
            <input type="text" id="nm-tour-note-input" className="nm-tour-input" placeholder="e.g. Checking proximity to metro / move-in timeline" maxLength={150} />
          </div>
          <div className="nm-breakdown-footer">
            <button type="button" className="ghb" data-close-tour-scheduler="1">Cancel</button>
            <button type="button" className="msgb" data-submit-tour="1" style={{ width: 'auto', padding: '0 24px' }}>Propose Visit</button>
          </div>
        </div>
      </div>
    </div>
  );
}
