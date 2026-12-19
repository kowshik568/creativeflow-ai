import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Compass,
  Film,
  Image as ImageIcon,
  Layers,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  CREATIVE_SKILLS,
  SKILL_CATEGORIES,
  type CreativeSkill,
  type SkillCategory,
} from '../../lib/skills';

interface SkillsViewProps {
  studioBackdrop: 'celestial' | 'minimal';
  isStreaming: boolean;
  onLaunchSkill: (skill: CreativeSkill, customIdea?: string) => void;
  onPrefillSkill: (skill: CreativeSkill) => void;
}

export function SkillsView({
  studioBackdrop,
  isStreaming,
  onLaunchSkill,
  onPrefillSkill,
}: SkillsViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<SkillCategory>('All');
  const [query, setQuery] = useState('');
  const [activeSkill, setActiveSkill] = useState<CreativeSkill | null>(null);
  const [customIdea, setCustomIdea] = useState('');

  const filteredSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CREATIVE_SKILLS.filter((skill) => {
      if (selectedCategory !== 'All' && skill.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        skill.title.toLowerCase().includes(q) ||
        skill.summary.toLowerCase().includes(q) ||
        skill.deliverables.some((d) => d.toLowerCase().includes(q))
      );
    });
  }, [query, selectedCategory]);

  const handleOpenBrief = (skill: CreativeSkill) => {
    setActiveSkill(skill);
    setCustomIdea('');
  };

  const handleRunActiveSkill = () => {
    if (!activeSkill || isStreaming) return;
    onLaunchSkill(activeSkill, customIdea);
    setActiveSkill(null);
    setCustomIdea('');
  };

  return (
    <div
      className={`relative min-h-full ${
        studioBackdrop === 'celestial' ? 'space-starfield space-celestial-grid' : ''
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-56 space-horizon-glow"
      />

      <div className="relative mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
              <Compass className="h-3.5 w-3.5 text-[#60A5FA]" />
              <span className="font-mono tabular-nums text-[#60A5FA]">
                {CREATIVE_SKILLS.length}
              </span>
              <span>guided creative workflows</span>
              <span aria-hidden="true" className="text-[#3F3F46]">
                ·
              </span>
              <span>
                Runs on <span className="text-[#E4E4E7]">fal Agent SDK</span>
              </span>
            </div>
            <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-[#F4F4F5]">
              Creative skills
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-[#A1A1AA]">
              Structured CREATIVEFLOW production briefs designed to guide the active AI agent through cinema, advertising, editorial, and world-building workflows.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search creative skills"
                aria-label="Search creative skills"
                className="w-full rounded-lg border border-white/[0.08] bg-[#111114] py-1.5 pl-8 pr-3 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6]/40 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter creative skills by category"
          className="mt-5 flex flex-wrap items-center gap-1.5"
        >
          {SKILL_CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(category)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'border border-white/[0.12] bg-[#18181B] text-[#F4F4F5]'
                    : 'border border-transparent text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5]'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        {/* Inline Brief Customizer Drawer when a skill is chosen */}
        {activeSkill && (
          <div className="mt-5 rounded-xl border border-white/[0.12] bg-[#111114] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.45)] sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                  <span className="font-medium text-[#60A5FA]">
                    Configure brief
                  </span>
                  <span aria-hidden="true" className="text-[#3F3F46]">
                    ·
                  </span>
                  <span>{activeSkill.title}</span>
                  <span aria-hidden="true" className="text-[#3F3F46]">
                    ·
                  </span>
                  <span
                    className={
                      activeSkill.mode === 'video'
                        ? 'text-[#E4E4E7]'
                        : 'text-[#60A5FA]'
                    }
                  >
                    {activeSkill.mode === 'video' ? 'Video workflow' : 'Image workflow'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#A1A1AA]">
                  Describe your own subject below, or leave blank to launch the curated starter brief in a new project.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSkill(null)}
                className="rounded-md px-2 py-1 text-xs text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150"
              >
                Cancel
              </button>
            </div>

            <textarea
              rows={3}
              value={customIdea}
              onChange={(e) => setCustomIdea(e.target.value)}
              placeholder={activeSkill.placeholderIdea}
              aria-label={`Custom brief for ${activeSkill.title}`}
              className="mt-3 block w-full resize-none rounded-lg border border-white/[0.08] bg-[#09090B] px-3.5 py-2.5 text-sm leading-relaxed text-[#F4F4F5] placeholder-[#71717A] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6]/40 focus:outline-none"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-[#71717A]">
                Executed as a structured creative prompt through the official fal Agent SDK.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onPrefillSkill(activeSkill);
                    setActiveSkill(null);
                  }}
                  className="rounded-lg border border-white/[0.08] bg-[#18181B] px-3 py-1.5 text-xs font-medium text-[#E4E4E7] hover:border-white/[0.16] hover:text-[#F4F4F5] transition-colors duration-150"
                >
                  Open in composer
                </button>
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={handleRunActiveSkill}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2563EB] transition-colors duration-150 disabled:opacity-40"
                >
                  Launch project
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Skills Grid */}
        {filteredSkills.length === 0 ? (
          <div className="mt-10 rounded-xl border border-white/[0.08] bg-[#111114] px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#F4F4F5]">
              No skills matching &ldquo;{query}&rdquo;
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Try searching for film, product, editorial, character, or environment.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredSkills.map((skill) => {
              const isVideo = skill.mode === 'video';
              return (
                <article
                  key={skill.id}
                  className="group flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#111114] p-5 transition-colors duration-200 hover:border-white/[0.16]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                            isVideo
                              ? 'border-white/[0.10] bg-[#18181B] text-[#E4E4E7]'
                              : 'border-[#3B82F6]/30 bg-[#3B82F6]/12 text-[#60A5FA]'
                          }`}
                        >
                          {isVideo ? (
                            <Film className="h-4 w-4" />
                          ) : (
                            <ImageIcon className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h2 className="truncate text-sm font-semibold text-[#F4F4F5]">
                            {skill.title}
                          </h2>
                          <p className="text-[11px] text-[#A1A1AA]">
                            {skill.category}{' '}
                            <span aria-hidden="true" className="text-[#3F3F46]">
                              ·
                            </span>{' '}
                            <span
                              className={
                                isVideo ? 'text-[#E4E4E7]' : 'text-[#60A5FA]'
                              }
                            >
                              {isVideo ? 'Video' : 'Image'}
                            </span>
                          </p>
                        </div>
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-[#A1A1AA]">
                      {skill.summary}
                    </p>

                    {/* Structured workflow beats — plain typographic rows, zero pill clutter */}
                    <div className="mt-3.5 border-t border-white/[0.08] pt-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#71717A]">
                        <Layers className="h-3 w-3 text-[#60A5FA]" />
                        Workflow sequence
                      </div>
                      <ol className="mt-1.5 space-y-1 text-[11.5px] text-[#A1A1AA]">
                        {skill.workflowSteps.map((step, idx) => (
                          <li key={step} className="flex items-center gap-2">
                            <span className="font-mono text-[10.5px] text-[#60A5FA] tabular-nums">
                              0{idx + 1}
                            </span>
                            <span className="truncate">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3.5">
                    <span className="text-[11px] text-[#71717A]">
                      {skill.deliverables.join(' · ')}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenBrief(skill)}
                        className="rounded-lg border border-white/[0.08] bg-[#18181B] px-2.5 py-1.5 text-xs font-medium text-[#E4E4E7] hover:border-white/[0.16] hover:text-[#F4F4F5] transition-colors duration-150 whitespace-nowrap"
                      >
                        Customize
                      </button>
                      <button
                        type="button"
                        disabled={isStreaming}
                        onClick={() => onLaunchSkill(skill)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#3B82F6]/15 px-2.5 py-1.5 text-xs font-medium text-[#60A5FA] hover:bg-[#3B82F6] hover:text-white transition-colors duration-150 disabled:opacity-40 whitespace-nowrap"
                      >
                        <Sparkles className="h-3 w-3" />
                        Run starter
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
