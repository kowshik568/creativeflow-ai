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
    <div className="relative flex min-h-full w-full flex-1 flex-col overflow-hidden px-4 py-5 sm:px-6 sm:py-6">
      {/* Subtle monochrome orbital geometry backdrop */}
      {studioBackdrop === 'celestial' && (
        <svg
          viewBox="0 0 1200 540"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-0 h-[480px] w-[1120px] -translate-x-1/2 opacity-30"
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
          <circle cx="970" cy="130" r="2" fill="#3B82F6" fillOpacity="0.6" />
          <circle cx="230" cy="134" r="1.5" fill="#A1A1AA" fillOpacity="0.45" />
          <defs>
            <linearGradient
              id="orbit-arc-primary"
              x1="70"
              y1="132"
              x2="1130"
              y2="132"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="0.35" stopColor="#FFFFFF" stopOpacity="0.16" />
              <stop offset="0.65" stopColor="#3B82F6" stopOpacity="0.18" />
              <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <linearGradient
              id="orbit-arc-secondary"
              x1="230"
              y1="132"
              x2="970"
              y2="132"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.14" />
              <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>
      )}

      <div className="relative z-10 mx-auto my-auto flex w-full max-w-5xl flex-col items-center">
        {/* Minimal orbital emblem + editorial welcome header */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="mb-5 flex max-w-2xl flex-col items-center text-center sm:mb-6"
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
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="1"
              />
              <path
                d="M22 3A19 19 0 0 1 39 14"
                stroke="#3B82F6"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <circle cx="22" cy="3" r="1.7" fill="#60A5FA" />
            </svg>
            <span className="h-1.5 w-1.5 rounded-full bg-[#F4F4F5]" />
          </div>

          <h1 className="text-balance text-2xl font-semibold tracking-[-0.028em] text-[#F4F4F5] sm:text-[32px] sm:leading-[1.14]">
            Imagine beyond the ordinary.
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#A1A1AA] sm:text-[14.5px]">
            One idea. An intelligent creative agent. A complete visual production workflow.
          </p>
        </motion.div>

        {/* Section header + Creative Skills shortcut */}
        <div className="mb-3 flex w-full flex-wrap items-center justify-between gap-2 px-0.5">
          <span className="text-xs font-medium text-[#A1A1AA]">
            Real-Asset Studio Workflows
          </span>
          {onOpenSkills && (
            <button
              type="button"
              onClick={onOpenSkills}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] transition-colors duration-150"
            >
              <Compass className="h-3.5 w-3.5" />
              Browse 10 creative skills
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* 3 Real-Asset Studio Workflows — 3-col desktop, 1-col mobile */}
        <div className="grid w-full grid-cols-1 gap-3.5 md:grid-cols-3">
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
                  duration: 0.2,
                  delay: 0.04 * idx,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#111114] text-left transition-all duration-200 hover:border-white/[0.16] hover:bg-[#16161A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#09090B]">
                  {!imgFailed ? (
                    <img
                      src={item.thumbnail}
                      alt={item.alt}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                      }
                      className="h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-[#111114] text-[#A1A1AA]">
                      {isVideo ? (
                        <Film className="h-5 w-5 opacity-60" />
                      ) : (
                        <ImageIcon className="h-5 w-5 opacity-60" />
                      )}
                    </div>
                  )}
                  <div
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/20 to-transparent opacity-85"
                    aria-hidden="true"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded border border-white/[0.08] bg-[#18181B] px-2 py-0.5 text-[10.5px] font-medium text-[#A1A1AA]">
                        {item.badge}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#71717A] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#60A5FA]" />
                    </div>

                    <h2 className="mt-2.5 text-sm font-semibold text-[#F4F4F5] transition-colors duration-150 group-hover:text-white">
                      {item.title}
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA] transition-colors duration-150 group-hover:text-[#E4E4E7]">
                      {item.summary}
                    </p>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/[0.08] pt-2.5 text-[11px]">
                    <span className="text-[#71717A] group-hover:text-[#A1A1AA] transition-colors duration-150">
                      Pre-fills studio brief
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[#60A5FA]">
                      {isVideo ? (
                        <Film className="h-3 w-3" />
                      ) : (
                        <ImageIcon className="h-3 w-3" />
                      )}
                      {isVideo ? 'Video' : 'Image'}
                    </span>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
