import { useState } from 'react';
import { ArrowUpRight, Compass, Film, Image as ImageIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { PROMPT_SUGGESTIONS, type PromptSuggestion } from '../../lib/suggestions';

interface SuggestionCardsProps {
  onSelectSuggestion: (suggestion: PromptSuggestion) => void;
  onOpenSkills?: () => void;
  studioBackdrop?: 'celestial' | 'minimal';
  disabled?: boolean;
}

export function SuggestionCards({
  onSelectSuggestion,
  onOpenSkills,
  studioBackdrop = 'celestial',
  disabled = false,
}: SuggestionCardsProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  return (
    <div className="relative flex min-h-full w-full flex-col items-center justify-center overflow-hidden px-4 py-4 sm:px-6 sm:py-5">
      {/* Subtle orbital celestial geometry backdrop */}
      {studioBackdrop === 'celestial' && (
        <svg
          viewBox="0 0 1200 540"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-0 h-[480px] w-[1120px] -translate-x-1/2 opacity-45"
        >
          <ellipse
            cx="600"
            cy="132"
            rx="530"
            ry="184"
            stroke="url(#orbit-arc-primary)"
            strokeWidth="1"
          />
          <ellipse
            cx="600"
            cy="132"
            rx="370"
            ry="124"
            stroke="url(#orbit-arc-secondary)"
            strokeWidth="0.9"
            strokeDasharray="3 7"
          />
          <circle cx="970" cy="130" r="2.2" fill="#6C8DFF" fillOpacity="0.65" />
          <circle cx="230" cy="134" r="1.8" fill="#9B85FF" fillOpacity="0.55" />
          <defs>
            <linearGradient
              id="orbit-arc-primary"
              x1="70"
              y1="132"
              x2="1130"
              y2="132"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#6C8DFF" stopOpacity="0" />
              <stop offset="0.35" stopColor="#6C8DFF" stopOpacity="0.28" />
              <stop offset="0.65" stopColor="#9B85FF" stopOpacity="0.22" />
              <stop offset="1" stopColor="#6C8DFF" stopOpacity="0" />
            </linearGradient>
            <linearGradient
              id="orbit-arc-secondary"
              x1="230"
              y1="132"
              x2="970"
              y2="132"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#9B85FF" stopOpacity="0" />
              <stop offset="0.5" stopColor="#7AA2FF" stopOpacity="0.28" />
              <stop offset="1" stopColor="#9B85FF" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>
      )}

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col items-center">
        {/* Minimal orbital emblem + editorial welcome header */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="mb-4 flex max-w-2xl flex-col items-center text-center sm:mb-5"
        >
          <div className="relative mb-2.5 flex h-9 w-9 items-center justify-center">
            <svg
              viewBox="0 0 44 44"
              fill="none"
              aria-hidden="true"
              className="absolute inset-0 h-9 w-9 animate-orbit-slow"
            >
              <circle
                cx="22"
                cy="22"
                r="19"
                stroke="#222C42"
                strokeWidth="1"
              />
              <path
                d="M22 3A19 19 0 0 1 39 14"
                stroke="#6C8DFF"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <circle cx="22" cy="3" r="1.8" fill="#7AA2FF" />
            </svg>
            <span className="h-1.5 w-1.5 rounded-full bg-[#F4F6FA] shadow-[0_0_10px_rgba(108,141,255,0.9)]" />
          </div>

          <h1 className="text-balance text-2xl font-semibold tracking-[-0.028em] text-[#F4F6FA] sm:text-[32px] sm:leading-[1.14]">
            Imagine beyond the ordinary.
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#8E98AC] sm:text-[14.5px]">
            One idea. An intelligent creative agent. A complete visual production workflow.
          </p>
        </motion.div>

        {/* Section header + Creative Skills shortcut */}
        <div className="mb-2.5 flex w-full items-center justify-between gap-2 px-0.5">
          <span className="text-xs font-medium text-[#758096]">
            Creative starting points
          </span>
          {onOpenSkills && (
            <button
              type="button"
              onClick={onOpenSkills}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7AA2FF] hover:text-[#9BB8FF] transition-colors"
            >
              <Compass className="h-3.5 w-3.5" />
              Browse 10 creative skills
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* 8 interactive creative starting points — 4x2 desktop, 2x4 tablet, 1-col mobile */}
        <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PROMPT_SUGGESTIONS.map((item, idx) => {
            const isVideo = item.mode === 'video';
            const imgFailed = failedImages[item.id];

            return (
              <motion.button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelectSuggestion(item)}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.22,
                  delay: 0.025 * idx,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="group relative flex flex-col overflow-hidden rounded-xl border border-[#1D2433] bg-[#0D111C]/95 text-left transition-all duration-150 hover:border-[#324163] hover:bg-[#121828] hover:shadow-[0_0_28px_rgba(108,141,255,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C8DFF] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#07090F]">
                  {!imgFailed ? (
                    <img
                      src={item.thumbnail}
                      alt={item.alt}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                      }
                      className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-[#0D111C] text-[#8E98AC]">
                      {isVideo ? (
                        <Film className="h-5 w-5 opacity-60" />
                      ) : (
                        <ImageIcon className="h-5 w-5 opacity-60" />
                      )}
                    </div>
                  )}
                  <div
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D111C] via-[#0D111C]/15 to-transparent opacity-80"
                    aria-hidden="true"
                  />
                </div>

                {/* Clean editorial card body — zero pills */}
                <div className="flex flex-1 flex-col justify-between gap-1 p-2.5 sm:p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#8E98AC] min-w-0">
                      <span className="truncate text-[#F4F6FA]">
                        {item.category}
                      </span>
                      <span aria-hidden="true" className="text-[#323C52]">
                        ·
                      </span>
                      <span
                        className={`shrink-0 ${
                          isVideo ? 'text-[#9B85FF]' : 'text-[#6C8DFF]'
                        }`}
                      >
                        {isVideo ? 'Video' : 'Image'}
                      </span>
                    </div>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#6B768F] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#7AA2FF]" />
                  </div>
                  <p className="line-clamp-2 text-[12px] leading-snug text-[#8E98AC] transition-colors group-hover:text-[#DCE2EE]">
                    {item.prompt}
                  </p>
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
