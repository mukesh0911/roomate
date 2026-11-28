import { Link } from 'react-router-dom';
import { MessageCircle, MapPin, Users } from 'lucide-react';
import { LANDING_ASSETS } from '@/lib/landingAssets';

export default function CommunityTestimonialSection() {
  return (
    <section id="community" className="py-10 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto">
      <div className="relative w-full rounded-3xl sm:rounded-[36px] bg-[#F7EFE8]/70 border border-[#EADBCE] p-5 sm:p-10 lg:p-12 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-center">
          <div className="lg:col-span-5 text-left">
            <p className="text-xs font-semibold text-[#FF5A36] mb-2">LIVING TOGETHER</p>
            <h2 className="text-xl sm:text-3xl lg:text-[32px] font-serif font-medium text-[#1E2229] leading-snug tracking-tight mb-5">Find people you can feel at home with.</h2>
            <p className="text-sm text-gray-600 leading-relaxed mb-5">Start with the details that matter to you. Get to know each other before deciding where to live.</p>
            <ul className="space-y-4 text-sm text-[#1E2229] mb-6">
              <li className="flex gap-3"><MapPin aria-hidden="true" className="w-5 h-5 shrink-0 text-[#FF5A36]"/><span>Compare locations, rent and move-in dates from published listings.</span></li>
              <li className="flex gap-3"><Users aria-hidden="true" className="w-5 h-5 shrink-0 text-[#FF5A36]"/><span>Choose what to share on your profile and whether to appear in roommate discovery.</span></li>
              <li className="flex gap-3"><MessageCircle aria-hidden="true" className="w-5 h-5 shrink-0 text-[#FF5A36]"/><span>Send an introduction. Chat opens when your request is accepted.</span></li>
            </ul>
            <Link to="/explore?tab=roommates" className="inline-flex items-center justify-center rounded-full bg-[#FF5A36] text-white font-semibold text-sm px-5 py-3">Explore roommates</Link>
          </div>
          <div className="lg:col-span-7 relative min-h-[220px] sm:min-h-[340px] mt-4 lg:mt-0 flex items-center justify-center pb-8">
            <div className="relative rounded-2xl sm:rounded-3xl overflow-hidden shadow-lg aspect-[16/10] w-full max-w-[520px]">
              <img src={LANDING_ASSETS.photos.roommatesCouch} alt="" className="w-full h-full object-cover" loading="lazy" width={800} height={500}/>
            </div>
            <div aria-hidden="true" className="absolute bottom-0 right-1 sm:bottom-2 sm:right-6 bg-white p-2 pb-5 sm:p-2.5 sm:pb-6 rounded-xl shadow-2xl border border-gray-100 rotate-6 w-36 sm:w-56">
              <img src={LANDING_ASSETS.photos.rooftopFriends} alt="" className="w-full aspect-[4/3] object-cover rounded-lg" loading="lazy" width={400} height={300}/>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
