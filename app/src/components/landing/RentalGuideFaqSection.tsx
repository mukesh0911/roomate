import { useState } from 'react';
import { ChevronDown, HelpCircle, ShieldCheck } from 'lucide-react';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQS: FaqItem[] = [
  { question: 'How do I find a flatmate?', answer: 'Open Roommates in Explore. Choose a city and compare profiles, living preferences and available verification badges.' },
  { question: 'How do I control who can contact me?', answer: 'Review communication requests in your Inbox. You choose which requests to accept and can block a member from contacting you.' },
  { question: 'Will chatting reveal my phone number?', answer: 'You can message inside NestMate without sharing your number. Sharing contact details is a separate choice.' },
  { question: 'What goes into a compatibility score?', answer: 'Add your housing preferences to compare them with a room or flatmate. Open the match breakdown to see which preferences contributed to the score.' },
  { question: 'When will my listing appear?', answer: 'Sign in, choose List your space, and submit your listing for review. Track its status and any requested changes in My listings. Approved, active listings appear in Explore.' },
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
                <div className="px-5 pb-5 pt-0 text-sm text-gray-600 leading-relaxed border-t border-gray-50 mt-1">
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
          <h4 className="text-xs font-bold text-[#1E2229]">Before a visit</h4>
          <p className="text-[11px] text-gray-600 mt-0.5">
            Never pay any commission or advance visit fees to anyone claiming to be an agent on NestMate.
          </p>
        </div>
      </div>
    </section>
  );
}
