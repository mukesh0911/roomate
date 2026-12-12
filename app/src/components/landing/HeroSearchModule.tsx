import { useState, useId } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Calendar,
  IndianRupee,
  Users,
  Home,
  ChevronDown
} from 'lucide-react';
import { useStore } from '@/store/useStore';
import { cities, localitiesByCity } from '@/lib/staticData';
import { areSameCityAlias } from '@/lib/cityNormalization';

export default function HeroSearchModule() {
  const navigate = useNavigate();
  const searchInputId = useId();
  const updateFilters = useStore(state => state.updateFilters);

  const [activeTab, setActiveTab] = useState<'rooms' | 'flatmates'>('rooms');
  const [cityAreaQuery, setCityAreaQuery] = useState('');
  const [moveInDate, setMoveInDate] = useState('Any date');
  const [budgetRange, setBudgetRange] = useState('Any budget');
  const budgetOptions = [
    { label: 'Any budget', min: 0, max: 100000 },
    { label: 'Under ₹10k', min: 0, max: 10000 },
    { label: '₹10k–20k', min: 10000, max: 20000 },
    { label: '₹20k–35k', min: 20000, max: 35000 },
    { label: '₹35k+', min: 35000, max: 100000 },
  ];

  const dateOptions = [
    'Any date',
    'Immediately',
    'Within 15 days',
    'Within 30 days',
  ];

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const selectedBudget = budgetOptions.find((b) => b.label === budgetRange) || budgetOptions[0];
    const flatTypeForTab: string[] = [];

    const rawQuery = cityAreaQuery.trim();
    const queryLower = rawQuery.toLowerCase();
    let detectedCity = '';
    let detectedLocality = '';

    if (queryLower) {
      // 1. Check exact match or known alias to canonical cities (including NCR sub-cities)
      const ncrSubcities = ['delhi', 'new delhi', 'noida', 'greater noida', 'gurgaon', 'gurugram', 'faridabad', 'ghaziabad'];
      const matchedCity = cities.find(
        (c) => c.toLowerCase() === queryLower || areSameCityAlias(c.toLowerCase(), queryLower)
      );
      if (matchedCity) {
        detectedCity = matchedCity;
      } else if (ncrSubcities.includes(queryLower)) {
        detectedCity = 'Delhi NCR';
        if (queryLower !== 'delhi' && queryLower !== 'new delhi') {
          detectedLocality = rawQuery;
        }
      } else {
        // 2. Check if query is an exact known locality in any city, or an unambiguous substring match (>= 3 chars)
        for (const [cityKey, locs] of Object.entries(localitiesByCity)) {
          const exactLoc = (locs || []).find((l) => l.toLowerCase() === queryLower);
          if (exactLoc) {
            detectedCity = cityKey;
            detectedLocality = rawQuery;
            break;
          }
        }
        if (!detectedCity && queryLower.length >= 3) {
          const matchingCities = new Set<string>();
          for (const [cityKey, locs] of Object.entries(localitiesByCity)) {
            if ((locs || []).some((l) => l.toLowerCase().includes(queryLower))) {
              matchingCities.add(cityKey);
            }
          }
          if (matchingCities.size === 1) {
            detectedCity = [...matchingCities][0];
            detectedLocality = rawQuery;
          }
        }
        // 3. Check if a city name is embedded in query (e.g., "Koramangala, Bengaluru")
        if (!detectedCity) {
          const cityInQuery = cities.find((c) => queryLower.includes(c.toLowerCase()));
          if (cityInQuery) {
            detectedCity = cityInQuery;
            const cleanedLoc = rawQuery
              .replace(new RegExp(cityInQuery, 'gi'), '')
              .replace(/[,·-]/g, '')
              .trim();
            if (cleanedLoc) detectedLocality = cleanedLoc;
          } else {
            detectedLocality = rawQuery;
          }
        }
      }
    }

    updateFilters({
      city: detectedCity,
      localities: detectedLocality ? [detectedLocality] : [],
      budgetMin: selectedBudget.min,
      budgetMax: selectedBudget.max,
      flatType: flatTypeForTab,
    });

    const params = new URLSearchParams({
      tab: activeTab === 'flatmates' ? 'roommates' : 'all',
      q: detectedLocality || (detectedCity ? '' : cityAreaQuery.trim()),
      min: String(selectedBudget.min),
      max: String(selectedBudget.max),
      move: moveInDate,
    });
    if (detectedCity) {
      params.set('city', detectedCity);
    }
    if (!detectedLocality && detectedCity) {
      params.delete('q');
    }

    navigate('/explore?' + params.toString());
  };

  return (
    <div className="w-full max-w-xl lg:max-w-2xl">
      {/* 2 Tabs on top */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2 mb-3">
        <button
          type="button"
          aria-pressed={activeTab === 'rooms'}
          onClick={() => setActiveTab('rooms')}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            activeTab === 'rooms'
              ? 'bg-[#FFF2EB] text-[#FF5A36] border border-[#FF5A36]/30 shadow-xs'
              : 'bg-white/90 text-gray-600 hover:text-gray-900 border border-gray-200/80'
          }`}
        >
          <Home className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'rooms' ? 'text-[#FF5A36]' : 'text-slate-600'}`} />
          <span className="truncate">Rooms &amp; PGs</span>
        </button>

        <button
          type="button"
          aria-pressed={activeTab === 'flatmates'}
          onClick={() => setActiveTab('flatmates')}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            activeTab === 'flatmates'
              ? 'bg-[#FFF2EB] text-[#FF5A36] border border-[#FF5A36]/30 shadow-xs'
              : 'bg-white/90 text-gray-600 hover:text-gray-900 border border-gray-200/80'
          }`}
        >
          <Users className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'flatmates' ? 'text-[#FF5A36]' : 'text-slate-600'}`} />
          <span className="truncate">Roommates</span>
        </button>
      </div>

      {/* Main Search Input Bar Card */}
      <div className="bg-white rounded-2xl sm:rounded-full p-2.5 sm:p-2 shadow-[0_8px_30px_rgb(0,0,0,0.06)] border border-gray-100/90 transition-all">
        <form onSubmit={handleSearch} className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-0">
          {/* City / Area / Landmark */}
          <div className="col-span-2 flex-1 min-w-0 flex items-center gap-2.5 px-3.5 py-2.5 sm:py-1 bg-gray-50/80 sm:bg-transparent rounded-xl sm:rounded-none min-h-[40px]">
            <Search className="w-4 h-4 text-slate-600 shrink-0" />
            <input
              id={searchInputId}
              aria-label="City, locality or landmark"
              type="text"
              value={cityAreaQuery}
              onChange={(e) => setCityAreaQuery(e.target.value)}
              placeholder="City or area"
              className="w-full min-w-0 bg-transparent text-base sm:text-sm font-medium text-[#1E2229] placeholder:text-gray-500 focus:outline-none"
            />
          </div>

          <div className="hidden sm:block h-7 w-px bg-gray-200 shrink-0" />

          {[
            { label: 'Move-in date', Icon: Calendar, value: moveInDate, setValue: setMoveInDate, options: dateOptions },
            { label: 'Monthly budget', Icon: IndianRupee, value: budgetRange, setValue: setBudgetRange, options: budgetOptions.map(option => option.label) },
          ].map(({ label, Icon, value, setValue, options }) => (
            <label key={label} className="relative flex min-h-11 min-w-0 items-center rounded-xl bg-gray-50/80 sm:w-32 sm:shrink-0 sm:rounded-none sm:bg-transparent">
              <Icon aria-hidden="true" className="pointer-events-none absolute left-1.5 sm:left-2 h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-600" />
              <select aria-label={label} value={value} onChange={event => setValue(event.target.value)} className="min-h-11 w-full cursor-pointer appearance-none rounded-xl bg-transparent pl-6 sm:pl-7 pr-4 sm:pr-5 text-sm min-[360px]:text-base font-medium text-[#1E2229] sm:text-xs">
                {options.map(option => <option key={option} value={option}>{option.replace('Within ', '≤ ')}</option>)}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-1 h-3.5 w-3.5 text-slate-600" />
            </label>
          ))}

          {/* Search CTA Button */}
          <button
            type="submit"
            aria-label="Search"
            className="col-span-2 w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 sm:py-3 rounded-xl sm:rounded-full bg-[#FF5A36] hover:bg-[#E54E2B] text-white font-semibold text-xs sm:text-sm shadow-xs transition-all active:scale-[0.98] cursor-pointer shrink-0 mt-0.5 sm:mt-0 min-h-[40px]"
          >
            <Search className="w-4 h-4" />
            <span>Search</span>
          </button>
        </form>
      </div>

      {/* Trust Micro-Bar */}
      {/* Mobile view: 4 items in a clean row matching the reference screenshot */}
      <div className="grid grid-cols-4 gap-1 mt-4 sm:hidden px-1">
        <div className="flex flex-col items-center text-center">
          <div className="w-6 h-6 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center text-xs mb-1">
            ✓
          </div>
          <span className="text-[10px] text-gray-600 font-medium leading-tight">
            Reviewed<br />listings
          </span>
        </div>
        <div className="flex flex-col items-center text-center">
          <div className="w-6 h-6 rounded-full bg-orange-50 text-[#FF5A36] flex items-center justify-center text-xs mb-1">
            👥
          </div>
          <span className="text-[10px] text-gray-600 font-medium leading-tight">
            Lifestyle<br />matching
          </span>
        </div>
        <div className="flex flex-col items-center text-center">
          <div className="w-6 h-6 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center text-xs mb-1">
            ✕
          </div>
          <span className="text-[10px] text-gray-600 font-medium leading-tight">
            No<br />brokerage
          </span>
        </div>
        <div className="flex flex-col items-center text-center">
          <div className="w-6 h-6 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center text-xs mb-1">
            🔒
          </div>
          <span className="text-[10px] text-gray-600 font-medium leading-tight">
            Safe &amp;<br />private chat
          </span>
        </div>
      </div>

      {/* Desktop view: inline badges untouched */}
      <div className="hidden sm:flex sm:flex-wrap sm:items-center sm:gap-x-5 sm:gap-y-2 sm:mt-4 px-1 text-xs font-medium text-gray-600">
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-[10px] shrink-0">
            ✓
          </div>
          <span className="truncate">Reviewed listings</span>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-4 h-4 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center text-[10px] shrink-0">
            ✓
          </div>
          <span className="truncate">Lifestyle matching</span>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-4 h-4 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-[10px] shrink-0">
            ✓
          </div>
          <span className="truncate">No brokerage</span>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-4 h-4 rounded-full bg-teal-100 text-teal-600 flex items-center justify-center text-[10px] shrink-0">
            🛡
          </div>
          <span className="truncate">Safe &amp; private chat</span>
        </div>
      </div>

      {/* Top Cities Quick Links (Matching FlatMate Reference Screenshot 1 & 2) */}
      <div className="mt-3.5 pt-3 border-t border-gray-100/80 flex items-center gap-1.5 flex-wrap">
        <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider mr-1">
          Top Cities:
        </span>
        {['Delhi', 'Mumbai', 'Bengaluru', 'Pune', 'Noida', 'Gurgaon', 'Hyderabad'].map((c) => {
          const isNcr = c === 'Delhi' || c === 'Noida' || c === 'Gurgaon';
          const targetCity = isNcr ? 'Delhi NCR' : c;
          const targetLoc = c === 'Noida' || c === 'Gurgaon' ? c : '';
          return (
          <button
            key={c}
            type="button"
            onClick={() => {
              updateFilters({ city: targetCity, ...(targetLoc ? { localities: [targetLoc] } : {}) });
              const qs = new URLSearchParams({
                tab: activeTab === 'flatmates' ? 'roommates' : 'all',
                city: targetCity,
              });
              if (targetLoc) qs.set('q', targetLoc);
              navigate('/explore?' + qs.toString());
            }}
            className="px-3 py-1.5 min-h-[36px] inline-flex items-center rounded-full text-xs font-semibold bg-white hover:bg-orange-50 hover:text-[#FF5A36] text-slate-700 border border-gray-200/80 shadow-2xs transition-colors cursor-pointer"
          >
            {c}
          </button>
          );
        })}
      </div>
    </div>
  );
}
