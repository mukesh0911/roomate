import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

interface LandingFooterProps {
  onListSpace: () => void;
}

export default function LandingFooter({ onListSpace }: LandingFooterProps) {
  const [openSection, setOpenSection] = useState<string | null>(null);

  const toggleSection = (section: string) => {
    setOpenSection((prev) => (prev === section ? null : section));
  };

  const scrollToSection = (id: string) => {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <footer className="bg-white border-t border-border/60 pt-10 sm:pt-20 pb-10 px-4 sm:px-6 lg:px-8 text-left">
      <div className="max-w-[1280px] mx-auto">
        {/* ─── MOBILE ACCORDION FOOTER (< md): Matches Reference Mockup ─── */}
        <div className="md:hidden flex flex-col pb-8 border-b border-gray-100">
          {/* Brand Info */}
          <Link to="/" className="inline-flex items-center gap-2 mb-3">
            <div className="w-7 h-7 rounded-xl bg-[#FF5A36] flex items-center justify-center text-white shadow-xs">
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 text-white"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 10.5L12 3l9 7.5" />
                <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
                <path d="M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6" />
              </svg>
            </div>
            <span className="text-lg font-bold tracking-tight text-[#1E2229]">NestMate</span>
          </Link>

          <p className="text-xs font-semibold text-[#1E2229] mb-1">
            People. Places. Possibilities.
          </p>
          <p className="text-xs text-slate-500 mb-4 leading-relaxed max-w-xs">
            Find your next home and connect with people across India.
          </p>

          {/* Social Icons */}
          <div className="flex items-center gap-2.5 mb-6">




          </div>

          {/* Collapsible Accordion Sections */}
          <div className="divide-y divide-gray-100 border-t border-gray-100">
            {/* Product Section */}
            <div>
              <button
                type="button"
                onClick={() => toggleSection('product')}
                className="w-full py-3.5 flex items-center justify-between text-[13px] font-bold text-[#1E2229] cursor-pointer"
              >
                <span>Product</span>
                <span className="text-gray-400 text-sm font-light">
                  {openSection === 'product' ? '−' : '+'}
                </span>
              </button>
              {openSection === 'product' && (
                <ul className="space-y-2.5 pb-3 text-xs text-slate-500 pl-1 font-medium">
                  <li>
                    <Link to="/explore?tab=rooms" className="hover:text-[#FF5A36] py-0.5 inline-block">Find a Room</Link>
                  </li>
                  <li>
                    <Link to="/explore?tab=roommates" className="hover:text-[#FF5A36] py-0.5 inline-block">Find Roommates</Link>
                  </li>
                  <li>
                    <button type="button" onClick={onListSpace} className="hover:text-[#FF5A36] cursor-pointer text-left py-0.5 inline-block">
                      List Your Space
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => scrollToSection('how-it-works')} className="hover:text-[#FF5A36] cursor-pointer text-left py-0.5 inline-block">
                      How It Works
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => scrollToSection('trust')} className="hover:text-[#FF5A36] cursor-pointer text-left py-0.5 inline-block">Safety</button>
                  </li>
                </ul>
              )}
            </div>

            {/* Company Section */}
            <div>
              <button
                type="button"
                onClick={() => toggleSection('company')}
                className="w-full py-3.5 flex items-center justify-between text-[13px] font-bold text-[#1E2229] cursor-pointer"
              >
                <span>Company</span>
                <span className="text-gray-400 text-sm font-light">
                  {openSection === 'company' ? '−' : '+'}
                </span>
              </button>
              {openSection === 'company' && (
                <ul className="space-y-2.5 pb-3 text-xs text-slate-500 pl-1 font-medium">
                  <li><Link to="/help#workflow-help" className="hover:text-[#FF5A36] py-0.5 inline-block">About NestMate</Link></li>



                  <li><Link to="/help" className="hover:text-[#FF5A36] py-0.5 inline-block">Contact</Link></li>
                </ul>
              )}
            </div>

            {/* Resources Section */}
            <div>
              <button
                type="button"
                onClick={() => toggleSection('resources')}
                className="w-full py-3.5 flex items-center justify-between text-[13px] font-bold text-[#1E2229] cursor-pointer"
              >
                <span>Resources</span>
                <span className="text-gray-400 text-sm font-light">
                  {openSection === 'resources' ? '−' : '+'}
                </span>
              </button>
              {openSection === 'resources' && (
                <ul className="space-y-2.5 pb-3 text-xs text-slate-500 pl-1 font-medium">
                  <li><Link to="/help" className="hover:text-[#FF5A36] py-0.5 inline-block">Help Center</Link></li>
                  <li><button type="button" onClick={() => scrollToSection('trust')} className="hover:text-[#FF5A36] cursor-pointer text-left py-0.5 inline-block">Trust & privacy</button></li>
                  <li><button type="button" onClick={() => scrollToSection('trust')} className="hover:text-[#FF5A36] cursor-pointer text-left py-0.5 inline-block">Help & safety</button></li>
                  <li><button type="button" onClick={() => scrollToSection('faq')} className="hover:text-[#FF5A36] cursor-pointer text-left py-0.5 inline-block">How NestMate works & FAQ</button></li>
                  <li><Link to="/explore" className="hover:text-[#FF5A36] py-0.5 inline-block">Explore NestMate</Link></li>
                </ul>
              )}
            </div>

            {/* Stay in the loop Section */}
            <div>
              <button
                type="button"
                onClick={() => toggleSection('loop')}
                className="w-full py-3.5 flex items-center justify-between text-[13px] font-bold text-[#1E2229] cursor-pointer"
              >
                <span>Stay in the loop</span>
                <span className="text-gray-400 text-sm font-light">
                  {openSection === 'loop' ? '−' : '+'}
                </span>
              </button>
              {openSection === 'loop' && (
                <div className="pb-4 pt-1">
                  <p className="text-xs text-slate-500 mb-2.5 leading-relaxed">
                    Get tips, new listings and community stories.
                  </p>
                  <div className="relative">
                    <input
                      type="email"
                      disabled aria-label="Newsletter unavailable"

                      placeholder="Newsletter unavailable"
                      className="w-full bg-[#F5F2EC] rounded-xl pl-3 pr-10 py-2.5 text-[13px] sm:text-xs text-[#1E2229] placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#FF5A36] min-h-[42px]"
                    />
                    <button
                      type="submit"
                      aria-label="Newsletter unavailable" disabled
                      className="absolute right-1 top-1 bottom-1 w-8 rounded-lg bg-[#1E2229] text-white flex items-center justify-center cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ─── DESKTOP FOOTER (>= md): Original 5-Column Layout Untouched ─── */}
        <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8 pb-16 border-b border-border/50">
          {/* Col 1: Brand & Tagline (4 cols) */}
          <div className="lg:col-span-4">
            <Link to="/" className="inline-flex items-center gap-2.5 mb-4 group">
              <div className="w-8 h-8 rounded-xl bg-[#FF5A36] flex items-center justify-center text-white shadow-xs">
                <svg
                  viewBox="0 0 24 24"
                  className="w-4.5 h-4.5 text-white"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 10.5L12 3l9 7.5" />
                  <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
                  <path d="M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6" />
                </svg>
              </div>
              <span className="text-xl font-bold tracking-tight text-[#1E2229]">NestMate</span>
            </Link>

            <p className="text-xs sm:text-sm font-semibold text-[#1E2229] mb-1">
              People. Places. Possibilities.
            </p>
            <p className="text-xs text-slate-500 max-w-sm mb-6 leading-relaxed">
              Find your next home and connect with people across
              India.
            </p>

            {/* Social Icons */}
            <div className="flex items-center gap-3">
              {/* X / Twitter */}


              {/* Instagram */}


              {/* LinkedIn */}


              {/* YouTube */}

            </div>
          </div>

          {/* Col 2: Product (2 cols) */}
          <div className="lg:col-span-2">
            <h4 className="text-xs font-bold tracking-wider uppercase text-[#1E2229] mb-4">
              Product
            </h4>
            <ul className="space-y-2.5 text-xs text-slate-500 font-medium">
              <li>
                <Link to="/explore?tab=rooms" className="hover:text-[#FF5A36] transition-colors">
                  Find a Room
                </Link>
              </li>
              <li>
                <Link to="/explore?tab=roommates" className="hover:text-[#FF5A36] transition-colors">
                  Find Roommates
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onListSpace}
                  className="hover:text-[#FF5A36] transition-colors cursor-pointer text-left"
                >
                  List Your Space
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToSection('how-it-works')}
                  className="hover:text-[#FF5A36] transition-colors cursor-pointer text-left"
                >
                  How It Works
                </button>
              </li>
              <li>
                <Link to="/help#workflow-help" className="hover:text-[#FF5A36] transition-colors">
                  Safety
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 3: Company (2 cols) */}
          <div className="lg:col-span-2">
            <h4 className="text-xs font-bold tracking-wider uppercase text-[#1E2229] mb-4">
              Company
            </h4>
            <ul className="space-y-2.5 text-xs text-slate-500 font-medium">
              <li>
                <Link to="/help#workflow-help" className="hover:text-[#FF5A36] transition-colors">About NestMate</Link>
              </li>
              <li>
                <Link to="/explore?tab=roommates" className="hover:text-[#FF5A36] transition-colors">Find roommates</Link>
              </li>
              <li>
                <Link to="/explore?tab=rooms" className="hover:text-[#FF5A36] transition-colors">Room search</Link>
              </li>
              <li>
                <Link to="/profile" className="hover:text-[#FF5A36] transition-colors">My account</Link>
              </li>
              <li>
                <Link to="/help" className="hover:text-[#FF5A36] transition-colors">
                  Contact
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Resources (2 cols) */}
          <div className="lg:col-span-2">
            <h4 className="text-xs font-bold tracking-wider uppercase text-[#1E2229] mb-4">
              Resources
            </h4>
            <ul className="space-y-2.5 text-xs text-slate-500 font-medium">
              <li>
                <Link to="/help" className="hover:text-[#FF5A36] transition-colors">
                  Help Center
                </Link>
              </li>
              <li>
                <Link to="/help#workflow-help" className="hover:text-[#FF5A36] transition-colors">
                  Trust & privacy
                </Link>
              </li>
              <li>
                <Link to="/help#workflow-help" className="hover:text-[#FF5A36] transition-colors">
                  Help & safety
                </Link>
              </li>
              <li>
                <Link to="/help#workflow-help" className="hover:text-[#FF5A36] transition-colors">
                  How NestMate works
                </Link>
              </li>
              <li>
                <Link to="/explore" className="hover:text-[#FF5A36] transition-colors">
                  Explore NestMate
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 5: Stay in the loop (2 cols) */}
          <div className="lg:col-span-2">
            <h4 className="text-xs font-bold tracking-wider uppercase text-[#1E2229] mb-4">
              Stay in the loop
            </h4>
            <p className="text-xs text-slate-500 mb-3 leading-relaxed">
              Get tips, new listings and community stories.
            </p>

            <div className="relative">
              <input
                type="email"
                disabled aria-label="Newsletter unavailable"

                placeholder="Newsletter unavailable"
                className="w-full bg-[#F5F2EC] rounded-xl pl-3 pr-10 py-2.5 text-xs text-[#1E2229] placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#FF5A36]"
              />
              <button
                type="submit"
                aria-label="Newsletter unavailable" disabled
                className="absolute right-1 top-1 bottom-1 w-8 rounded-lg bg-[#1E2229] hover:bg-black text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400 font-medium">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <span>© 2026 NestMate. All rights reserved.</span>
            <Link to="/help?topic=privacy" className="hover:text-slate-600 transition-colors">Privacy requests</Link>
            <Link to="/help#workflow-help" className="hover:text-slate-600 transition-colors">Help & safety</Link>
            <Link to="/profile?section=settings" className="hover:text-slate-600 transition-colors">Account settings</Link>
          </div>

          <div className="flex items-center gap-1 text-slate-500">
            <span>Made with</span>
            <span className="text-red-500">❤️</span>
            <span>for a brighter world</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
