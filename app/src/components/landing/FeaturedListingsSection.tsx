import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Heart, ChevronLeft, ChevronRight, ShieldCheck, ArrowRight, Home } from 'lucide-react';
import { getListingPhotos } from '@/lib/displayTruth';
import { listingRent } from '@/lib/listingTruth';
import { useAuth } from '@/hooks/useAuth';
import { useStore } from '@/store/useStore';
import { saveUserBookmarkBackend, fetchBoundedExploreListings } from '@/lib/nestmateBackend';
import { toUserFriendlyError } from '@/lib/errorMessage';
import { toast } from 'sonner';

function ListingPhoto({ image, title, imageClassName = '' }: { image?: string; title: string; imageClassName?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (image && failedSrc !== image) {
    return (
      <img
        src={image}
        alt={title}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(image)}
        className={`w-full h-full object-cover ${imageClassName}`}
      />
    );
  }

  return (
    <div role="img" aria-label={`No photo provided for ${title}`} className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-orange-50 to-stone-100 text-slate-500">
      <Home aria-hidden="true" className="w-8 h-8 text-orange-400" />
      <span className="text-xs font-medium">Photos not provided</span>
    </div>
  );
}

export default function FeaturedListingsSection() {
  const navigate = useNavigate();
  const { search } = useLocation();
  const carouselRef = useRef<HTMLDivElement>(null);
  const { user, profile, refreshProfile } = useAuth();
  const openAuthModal = useStore(state => state.openAuthModal);
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [optimisticFavorites, setOptimisticFavorites] = useState<Record<string, boolean>>({});
  const savesInFlight = useRef(new Set<string>());
  const persistedFavorites = Object.fromEntries((profile?.savedRoomIds || []).map(id => [id, true]));
  const favorites = {
    ...persistedFavorites,
    ...optimisticFavorites,
  };
  const [realListings, setRealListings] = useState<{
    id: string;
    title: string;
    price: string;
    period: string;
    image?: string;
    tags: string[];
    verified: boolean;
    distance: string;
  }[]>([]);
  const [fetchState, setFetchState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });

  useEffect(() => {
    if (!user?.uid || typeof window === 'undefined') return;
    const requestedId = new URLSearchParams(search).get('savePlace');
    if (!requestedId) return;
    let listingId = '';
    try {
      listingId = window.sessionStorage.getItem('nm_pending_featured_save') || '';
      if (listingId !== requestedId) return;
      window.sessionStorage.removeItem('nm_pending_featured_save');
    } catch { return; }
    if (!listingId || savesInFlight.current.has(listingId)) return;

    const destination = new URL(window.location.href);
    destination.searchParams.delete('savePlace');
    navigate(destination.pathname + destination.search + destination.hash, { replace: true });
    savesInFlight.current.add(listingId);
    setSaving(previous => ({ ...previous, [listingId]: true }));
    saveUserBookmarkBackend(listingId, true, true)
      .then(() => { void refreshProfile(); })
      .catch(error => toast.error(toUserFriendlyError(error, 'Could not save this place. Try again.', 'featured:pendingSave')))
      .finally(() => {
        savesInFlight.current.delete(listingId);
        setSaving(previous => ({ ...previous, [listingId]: false }));
      });
  }, [user?.uid, refreshProfile, search, navigate]);

  useEffect(() => {
    let mounted = true;
    setFetchState('loading');
    async function loadFeatured() {
      try {
        const result = await fetchBoundedExploreListings({ pageSize: 8, maxReadBudget: 32 });
        if (!mounted) return;
        const items = result.all.map((d) => {
          const data = d.raw;
          const { photos, hasRealPhotos } = getListingPhotos(data.images);
          const rent = listingRent(data);
          const tags = [data.flatType, data.furnishing, data.locality].filter(Boolean);
          return {
            id: d.id,
            title: data.title || 'Untitled listing',
            price: rent != null ? `₹ ${rent.toLocaleString()}` : 'Rent not provided',
            period: rent != null ? '/ month' : '',
            image: hasRealPhotos && photos[0] ? photos[0] : undefined,
            tags,
            verified: data.ownerVerified === true,
            distance: [data.locality, data.city].filter(Boolean).join(', '),
          };
        });
        setRealListings(items);
        setFetchState('ready');
      } catch (e) {
        if (!mounted) return;
        setFetchState('error');
        console.warn('Could not load featured places:', e);
      }
    }
    void loadFeatured();
    return () => { mounted = false; };
  }, [user?.uid, retry]);

  useEffect(() => {
    const carousel = carouselRef.current;
    if (!carousel) return;
    const updateControls = () => {
      const left = carousel.scrollLeft > 1;
      const right = carousel.scrollLeft + carousel.clientWidth < carousel.scrollWidth - 1;
      setCanScroll(previous => previous.left === left && previous.right === right ? previous : { left, right });
    };
    const observer = new ResizeObserver(updateControls);
    observer.observe(carousel);
    carousel.addEventListener('scroll', updateControls, { passive: true });
    updateControls();
    return () => {
      observer.disconnect();
      carousel.removeEventListener('scroll', updateControls);
    };
  }, [realListings]);

  const toggleFavorite = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!user) {
      try { window.sessionStorage.setItem('nm_pending_featured_save', id); } catch { }
      const destination = new URL(window.location.href);
      destination.searchParams.set('savePlace', id);
      openAuthModal({
        title: 'Sign in to save this listing',
        subtitle: 'We’ll save this place and return you to the page after sign-in.',
        redirect: destination.pathname + destination.search + destination.hash,
      });
      return;
    }
    if (savesInFlight.current.has(id)) return;
    const prevSaved = !!favorites[id];
    const nextSaved = !prevSaved;
    savesInFlight.current.add(id);
    setOptimisticFavorites(previous => ({ ...previous, [id]: nextSaved }));
    setSaving(previous => ({ ...previous, [id]: true }));
    try {
      await saveUserBookmarkBackend(id, true, nextSaved);
      void refreshProfile().finally(() => {
        setOptimisticFavorites(previous => {
          const next = { ...previous };
          delete next[id];
          return next;
        });
      });
    } catch (error) {
      setOptimisticFavorites(previous => ({ ...previous, [id]: prevSaved }));
      toast.error(toUserFriendlyError(error, 'Could not update Saved. Try again.', 'featured:save'));
    }
    finally { savesInFlight.current.delete(id); setSaving(previous => ({ ...previous, [id]: false })); }
  };

  const scroll = (direction: 'left' | 'right') => {
    if (carouselRef.current) {
      const scrollAmount = carouselRef.current.clientWidth;
      carouselRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    }
  };

  return (
    <section className="py-10 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto">
      {fetchState === 'loading' && !realListings.length && <p role="status" className="mb-4 text-slate-600">Loading featured places...</p>}
      {fetchState === 'error' && <div role="alert" className="mb-4 rounded-xl border p-4 text-slate-700">Featured places could not refresh. <button type="button" className="underline font-semibold ml-1 inline-flex items-center min-h-[44px] px-1 cursor-pointer" onClick={() => setRetry(value => value + 1)}>Try again</button></div>}
      {fetchState === 'ready' && !realListings.length && <p role="status" className="mb-4 text-slate-600">No featured places are available right now. <Link className="underline" to="/explore">Explore places</Link></p>}
      {/* ─── MOBILE VIEW (< md): Matches Reference Mockup Exactly ─── */}
      <div className="md:hidden text-left mb-6">
        <span className="text-[10px] sm:text-[11px] font-bold tracking-[0.2em] text-[#FF5A36] uppercase mb-1.5 block">
          FEATURED LISTINGS
        </span>
        <h2 className="text-[28px] sm:text-3xl lg:text-4xl font-serif font-medium text-[#1E2229] tracking-tight mb-1">
          Find your next space
        </h2>
        <p className="text-[13px] text-slate-600 mb-5 leading-relaxed">
          Discover places across cities.
        </p>

        {/* 2 Mobile Cards Stacked/Presented cleanly matching reference */}
        <div className="flex flex-col gap-4">
          {realListings.slice(0, 2).map((item) => {
            const isFav = !!favorites[item.id];
            const isCommittedFav = saving[item.id] ? !!persistedFavorites[item.id] : isFav;
            return (
              <div
                key={item.id}
                className="relative bg-white rounded-2xl overflow-hidden border border-gray-100 shadow-xs cursor-pointer flex flex-col"
              >
                {/* Photo container */}
                <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
                  <ListingPhoto image={item.image} title={item.title} />

                  {/* Favorite Heart Button */}
                  <button
                    type="button"
                    onClick={(e) => toggleFavorite(e, item.id)}
                    aria-label={(isCommittedFav ? 'Unsave ' : 'Save ') + item.title}
                    aria-pressed={isFav}
                    disabled={saving[item.id]}
                    className="absolute z-10 top-2.5 right-2.5 w-11 h-11 rounded-full bg-white/90 backdrop-blur-md flex items-center justify-center text-slate-700 shadow-xs cursor-pointer"
                  >
                    <Heart
                      className={`w-4 h-4 ${isFav ? 'fill-red-500 text-red-500' : 'text-slate-600'
                        }`}
                    />
                  </button>

                  {/* Verified Badge */}
                  {item.verified && (
                    <div className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/95 backdrop-blur-md text-[10px] font-bold text-emerald-700 shadow-xs">
                      <ShieldCheck className="w-3 h-3 text-emerald-600" />
                      <span>Verified</span>
                    </div>
                  )}
                </div>

                {/* Details Section */}
                <div className="p-3.5 flex flex-col text-left">
                  {/* Title & Arrow button row */}
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h3 className="text-sm font-bold text-[#1E2229] leading-snug line-clamp-2 min-h-[1.25rem]">
                      <Link to={'/explore?room=' + encodeURIComponent(item.id)} className="after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-[#FF5A36]">{item.title}</Link>
                    </h3>
                    <div className="w-6 h-6 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center text-gray-600 shrink-0">
                      <ArrowRight className="w-3 h-3" />
                    </div>
                  </div>

                  {/* Price */}
                  <div className="flex items-baseline gap-1 mb-2">
                    <span className="text-sm font-extrabold text-[#1E2229]">
                      {item.price}
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium">
                      {item.period}
                    </span>
                  </div>

                  {/* Tags */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100 text-[10px] text-slate-500">
                    {item.tags.map((tag: string, tIdx: number) => (
                      <span key={tIdx} className="flex items-center gap-1">
                        <span>{tag}</span>
                        {tIdx < item.tags.length - 1 && (
                          <span className="text-slate-300">•</span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* View all listings centered pill button */}
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => navigate('/explore?tab=rooms')}
            className="w-full max-w-[280px] py-2.5 px-5 rounded-full border border-gray-200 bg-white text-xs font-semibold text-[#1E2229] hover:bg-gray-50 shadow-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <span>View all listings</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ─── DESKTOP VIEW (>= md): Original Carousel Untouched ─── */}
      <div className="hidden md:block">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between mb-10 sm:mb-12 gap-4">
          <div className="text-left">
            <span className="text-[11px] font-bold tracking-[0.2em] text-[#FF5A36] uppercase mb-2 block">
              FEATURED LISTINGS
            </span>
            <h2 className="text-3xl sm:text-4xl font-serif font-medium text-[#1E2229] tracking-tight mb-2">
              Find your next space
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Discover places across cities.
            </p>
          </div>

          <Link
            to="/explore?tab=rooms"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#FF5A36] hover:text-[#C4410F] transition-colors group"
          >
            <span>View all listings</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>

        {/* Carousel Container */}
        <div className="relative group w-full min-w-0 max-w-full overflow-hidden md:overflow-visible">
          {/* Navigation Arrows */}
          <button
            type="button"
            onClick={() => scroll('left')}
            disabled={!canScroll.left}
            className="hidden md:flex disabled:invisible absolute -left-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white shadow-lg border border-border/80 items-center justify-center text-slate-700 hover:text-[#FF5A36] hover:scale-105 transition-all cursor-pointer"
            aria-label="Previous listings"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => scroll('right')}
            disabled={!canScroll.right}
            className="hidden md:flex disabled:invisible absolute -right-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white shadow-lg border border-border/80 items-center justify-center text-slate-700 hover:text-[#FF5A36] hover:scale-105 transition-all cursor-pointer"
            aria-label="Next listings"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          {/* Listings Grid / Carousel */}
          <div
            ref={carouselRef}
            className="grid grid-flow-col auto-cols-[calc((100%-3rem)/3)] lg:auto-cols-[calc((100%-4.5rem)/4)] gap-6 overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          >
            {realListings.map((item) => {
              const isFav = !!favorites[item.id];
              const isCommittedFav = saving[item.id] ? !!persistedFavorites[item.id] : isFav;
              return (
                <div
                  key={item.id}
                  className="relative group/card min-w-0 bg-white rounded-2xl sm:rounded-3xl overflow-hidden border border-border/60 shadow-xs hover:shadow-xl transition-all duration-300 cursor-pointer flex flex-col snap-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A36]"
                >
                  {/* Image Container (4:3 aspect ratio) */}
                  <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
                    <ListingPhoto image={item.image} title={item.title} imageClassName="group-hover/card:scale-105 transition-transform duration-500" />

                    {/* Favorite Heart Button */}
                    <button
                      type="button"
                      onClick={(e) => toggleFavorite(e, item.id)}
                      aria-label={(isCommittedFav ? 'Unsave ' : 'Save ') + item.title}
                      aria-pressed={isFav}
                      disabled={saving[item.id]}
                      className="absolute z-10 top-3 right-3 w-11 h-11 rounded-full bg-white/80 backdrop-blur-md flex items-center justify-center text-slate-700 hover:bg-white hover:scale-110 transition-all shadow-xs cursor-pointer"
                    >
                      <Heart
                        className={`w-4.5 h-4.5 ${isFav ? 'fill-red-500 text-red-500' : 'text-slate-600'
                          }`}
                      />
                    </button>

                    {/* Verified Badge */}
                    {item.verified && (
                      <div className="absolute bottom-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-md text-[10px] font-bold text-emerald-700 shadow-xs">
                        <ShieldCheck className="w-3 h-3 text-emerald-600" />
                        <span>Verified</span>
                      </div>
                    )}
                  </div>

                  {/* Details Section */}
                  <div className="p-4 sm:p-5 flex flex-col flex-1 text-left justify-between">
                    <div>
                      <h3 className="text-base font-bold text-[#1E2229] mb-1 group-hover/card:text-[#FF5A36] transition-colors line-clamp-2 break-words">
                        <Link to={'/explore?room=' + encodeURIComponent(item.id)} className="after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-[#FF5A36]">{item.title}</Link>
                      </h3>

                      <div className="flex flex-wrap items-baseline gap-1 mb-3">
                        <span className="text-base sm:text-lg font-extrabold text-[#1E2229]">
                          {item.price}
                        </span>
                        <span className="text-xs text-slate-500 font-medium">
                          {item.period}
                        </span>
                      </div>
                    </div>

                    {/* Metadata Tags */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-border/40 text-[11px] text-slate-500">
                      {item.tags.map((tag: string, tIdx: number) => (
                        <span key={tIdx} className="flex items-center">
                          {tag}
                          {tIdx < item.tags.length - 1 && (
                            <span className="mx-1 text-slate-300">•</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
