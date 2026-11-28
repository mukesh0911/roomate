import { useState } from 'react';
import { ChevronDown, HelpCircle, ShieldCheck } from 'lucide-react';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQS: FaqItem[] = [
  {
    "question": "Can I browse before completing my profile?",
    "answer": "Yes. Browse Rooms without signing in. People discovery requires sign-in. To send a request or application, add your name, city, at least one locality and an introduction. Lifestyle preferences are optional."
  },
  {
    "question": "What do identity and listing review mean?",
    "answer": "A publisher identity badge records an identity review. New listing content is reviewed separately. These checks do not certify property ownership, accommodation safety or a member’s behaviour. Use the report or block controls if you have a concern."
  },
  {
    "question": "Does accepting a chat share my phone number?",
    "answer": "No. Your private phone number and email are not automatically shared. Chat opens after both participants agree. You choose what to share in a conversation."
  },
  {
    "question": "Do I need to complete a lifestyle quiz?",
    "answer": "No. You can browse and add optional preferences at your own pace. Room fit and team-up fit use declared information. A percentage appears only when enough evidence is available; identity review is a separate trust signal."
  },
  {
    "question": "How do I publish a room listing?",
    "answer": "Choose Post a room, sign in and start a draft. Add the home details and photos when you are ready. Publication requires both publisher identity approval and listing content approval. Identity approval alone does not publish the listing; review time is not guaranteed."
  }
];

export default function RentalGuideFaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const toggle = (idx: number) => {
    setOpenIndex((prev) => (prev === idx ? null : idx));
  };

  return (
    <section id="faq" className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-[1000px] mx-auto text-left">
      <div className="text-center sm:text-left mb-8">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 border border-orange-100 text-[#FF5A36] text-[11px] font-bold tracking-wider uppercase mb-2">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>HELP & RENTAL GUIDE</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-serif font-medium text-[#1E2229] tracking-tight">
          Frequently Asked Questions
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Everything you need to know about finding flatmates, renting rooms, and staying safe.
        </p>
      </div>

      <div className="space-y-3">
        {FAQS.map((item, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div
              key={idx}
              className={`border rounded-2xl transition-all duration-200 overflow-hidden bg-white ${
                isOpen ? 'border-[#FF5A36]/40 shadow-xs' : 'border-gray-100 hover:border-gray-200'
              }`}
            >
              <button
                type="button"
                onClick={() => toggle(idx)}
                className="w-full py-4 px-5 flex items-center justify-between text-left gap-4 cursor-pointer"
                aria-expanded={isOpen}
              >
                <span className="text-sm sm:text-base font-semibold text-[#1E2229]">
                  {item.question}
                </span>
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-transform duration-200 ${
                    isOpen ? 'bg-[#FFF2EB] text-[#FF5A36] rotate-180' : 'bg-gray-50 text-gray-500'
                  }`}
                >
                  <ChevronDown className="w-4 h-4" />
                </span>
              </button>

              {isOpen && (
                <div className="px-5 pb-5 pt-0 text-xs sm:text-sm text-gray-600 leading-relaxed border-t border-gray-50 mt-1">
                  <div className="pt-3">{item.answer}</div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Trust Guarantee Micro-Banner */}
      <div className="mt-8 p-4 rounded-2xl bg-[#FFF2EB]/60 border border-orange-100/80 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#FF5A36] text-white flex items-center justify-center shrink-0 shadow-xs">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h4 className="text-xs font-bold text-[#1E2229]">Direct housing connections</h4>
          <p className="text-[11px] text-gray-600 mt-0.5">
            NestMate does not handle bookings or collect rent. Use the report action or Help if you have a concern.
          </p>
        </div>
      </div>
    </section>
  );
}
