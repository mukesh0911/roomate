import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { NotFoundSpot } from '@/components/illustrations/EmptyStateSpots';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#14171F] flex flex-col">
      <header className="border-b border-[#E7E2DA] bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex min-h-[44px] items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FF5A36] text-white shadow-xs">
              <svg
                viewBox="0 0 24 24"
                className="h-4.5 w-4.5 text-white"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 10.5L12 3l9 7.5" />
                <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
                <path d="M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6" />
              </svg>
            </div>
            <span className="text-xl font-bold tracking-tight text-[#14171F]">NestMate</span>
          </Link>
          <Link
            to="/explore?tab=rooms"
            className="inline-flex min-h-[40px] items-center rounded-full border border-[#D8CFC3] bg-white px-4 py-1.5 text-xs font-semibold text-[#14171F] hover:border-[#14171F] transition-colors"
          >
            Explore Spaces
          </Link>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6"
      >
        <div className="w-full max-w-lg rounded-[28px] border border-[#E7E2DA] bg-white p-8 text-center shadow-sm sm:p-10">
          <div className="mb-5">
            <NotFoundSpot className="mx-auto h-40 w-64" />
          </div>

          <span className="mb-2 inline-flex items-center rounded-full border border-[#E7DDD2] bg-[#FAF8F5] px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-[#C2410C]">
            Error 404
          </span>
          <h1 className="font-serif text-3xl font-medium tracking-tight text-[#14171F] sm:text-4xl">
            This door isn&apos;t on our map
          </h1>
          <p className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-[#525866]">
            The page you requested may have moved or the link has a typo. Head back home or jump
            straight into verified rooms and roommates.
          </p>

          <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#14171F] px-6 py-2.5 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-black"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
            <Link
              to="/explore?tab=rooms"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#FF5A36] px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#E54E2B]"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span>Explore Rooms</span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
