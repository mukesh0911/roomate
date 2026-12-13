import { Link } from 'react-router-dom';
import { ArrowRight, Users } from 'lucide-react';
import { LANDING_ASSETS } from '@/lib/landingAssets';
import HeroSearchModule from './HeroSearchModule';

export default function HeroSection() {
  return (
    <section className="relative isolate lg:min-h-[720px] pt-20 sm:pt-28 lg:pt-32 pb-10 sm:pb-16 flex items-center overflow-x-clip">

      {/* ─── Premium Background System ────────────────────────────────── */}

      {/* Base: warm mesh gradient — ivory → champagne → soft blush */}
      <div
        className="absolute inset-0 -z-20"
        style={{
          background: `
            radial-gradient(ellipse 80% 60% at 15% 0%,   #F5EDE0 0%, transparent 60%),
            radial-gradient(ellipse 60% 80% at 90% 100%, #F2E8DF 0%, transparent 55%),
            radial-gradient(ellipse 50% 50% at 50% 50%,  #F8F4EE 0%, transparent 100%),
            #FBFBFC
          `,
        }}
      />

      {/* Fine dot-grid texture — adds premium tactility without pattern */}
      <div
        className="absolute inset-0 -z-10 opacity-[0.028] pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(circle, #1E2229 1px, transparent 1px)`,
          backgroundSize: '28px 28px',
        }}
      />

      {/* Warm coral glow — top right, very soft */}
      <div
        className="absolute -z-10 pointer-events-none"
        style={{
          top: '-10%',
          right: '8%',
          width: '480px',
          height: '480px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(229,80,26,0.07) 0%, transparent 70%)',
          filter: 'blur(40px)',
        }}
      />

      {/* Warm amber glow — bottom left, very soft */}
      <div
        className="absolute -z-10 pointer-events-none"
        style={{
          bottom: '0%',
          left: '-5%',
          width: '420px',
          height: '420px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,183,77,0.06) 0%, transparent 70%)',
          filter: 'blur(50px)',
        }}
      />

      {/* Decorative top-right arc line — architectural accent */}
      <svg
        className="absolute top-0 right-0 -z-10 pointer-events-none opacity-[0.06]"
        width="420"
        height="420"
        viewBox="0 0 420 420"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="420" cy="0" r="300" stroke="#1E2229" strokeWidth="1" />
        <circle cx="420" cy="0" r="220" stroke="#1E2229" strokeWidth="0.8" />
        <circle cx="420" cy="0" r="150" stroke="#FF5A36" strokeWidth="0.6" />
      </svg>

      {/* Decorative bottom-left arc line — mirror balance */}
      <svg
        className="absolute bottom-0 left-0 -z-10 pointer-events-none opacity-[0.04]"
        width="300"
        height="300"
        viewBox="0 0 300 300"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="0" cy="300" r="200" stroke="#1E2229" strokeWidth="1" />
        <circle cx="0" cy="300" r="130" stroke="#1E2229" strokeWidth="0.7" />
      </svg>

      <div className="mx-auto grid w-full max-w-[1280px] min-w-0 px-4 sm:px-6 lg:grid-cols-12 lg:gap-x-12 lg:px-8">
        <div className="min-w-0 lg:col-span-6 lg:self-end xl:col-span-7">
          <div className="relative mb-3 flex items-start justify-between gap-2 lg:mb-5">
            <h1 className="font-serif text-[29px] font-medium leading-[1.12] tracking-tight min-[375px]:text-[34px] sm:text-4xl lg:text-6xl xl:text-[70px]">
              <span className="block">Find your</span>{' '}
              <span className="block">people.</span>{' '}
              <span className="block font-normal italic text-[#FF5A36]">Find your place.</span>
            </h1>
            <span aria-hidden="true" className="shrink-0 -rotate-3 pt-1 text-right font-script text-[13px] leading-tight sm:text-lg lg:pt-6 lg:text-2xl">
              Same city<br />New stories<br />Better you &#9825;
            </span>
          </div>
          <p className="mb-4 max-w-lg text-[13px] leading-relaxed text-gray-600 sm:text-sm lg:mb-7 lg:text-base">
            Explore rooms, PGs and flatmates across India. Compare rent, location and living preferences before you connect.
          </p>
        </div>

        <div className="relative mb-4 aspect-[16/9] overflow-hidden rounded-2xl border border-white/60 shadow-md sm:aspect-[2/1] lg:col-span-6 lg:col-start-7 lg:row-span-2 lg:row-start-1 lg:mb-0 lg:aspect-[4/5] lg:self-center lg:rounded-[40px] lg:shadow-2xl xl:col-span-5 xl:col-start-8">
          <picture>
            <source media="(min-width: 1024px)" srcSet={LANDING_ASSETS.photos.heroWoman} />
            <img src={LANDING_ASSETS.photos.heroWomanMobile} alt="Woman working in a sunlit living room" className="h-full w-full object-cover" fetchPriority="high" width={600} height={412} />
          </picture>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent" />
          <div aria-hidden="true" className="absolute right-3 top-3 rotate-6 rounded-full border border-slate-700/30 bg-white/60 px-3 py-1 text-center font-script text-xs font-bold leading-tight backdrop-blur-sm lg:right-6 lg:top-6 lg:text-base">
            Good people<br />Better days &#9825;
          </div>
          <Link to="/explore?tab=roommates" className="absolute bottom-6 right-6 hidden items-center gap-3 rounded-2xl border border-white/80 bg-white/95 px-4 py-3 text-xs font-bold text-slate-700 shadow-xl hover:text-[#C94318] lg:flex">
            <Users className="h-5 w-5" aria-hidden="true" />Explore roommates<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="min-w-0 lg:col-span-6 lg:col-start-1 lg:row-start-2 lg:self-start xl:col-span-7">
          <HeroSearchModule />
        </div>
      </div>
    </section>
  );
}
