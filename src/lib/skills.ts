import type { GenerationMode } from '../types/agent';

export type SkillCategory =
  | 'All'
  | 'Cinema & Video'
  | 'Commercial & Ads'
  | 'Editorial & Concept';

export interface CreativeSkill {
  id: string;
  title: string;
  category: Exclude<SkillCategory, 'All'>;
  mode: GenerationMode;
  summary: string;
  deliverables: string[];
  workflowSteps: string[];
  starterPrompt: string;
  placeholderIdea: string;
  briefGuidelines: string;
}

export const CREATIVE_SKILLS: CreativeSkill[] = [
  {
    id: 'story-video',
    title: 'Story Video',
    category: 'Cinema & Video',
    mode: 'video',
    summary:
      'Multi-scene visual storytelling with consistent character identity, pacing, and narrative camera progression.',
    deliverables: ['Scene breakdown', 'Consistent keyframes', 'Motion clips'],
    workflowSteps: [
      'Clarify story arc & tone',
      'Establish visual consistency',
      'Produce multi-scene clips',
    ],
    starterPrompt:
      'A 3-scene short story video about a lone deep-space cartographer discovering an ancient luminous monolith floating above an ice moon, transitioning from quiet cockpit reflection to awe-inspiring wide reveal.',
    placeholderIdea:
      'e.g., A quiet 3-scene narrative about an architect walking through a rain-soaked Tokyo station at dawn…',
    briefGuidelines:
      'Structure this as a cohesive multi-scene story video workflow: outline clear numbered scenes with consistent character/environment continuity, camera direction, and lighting before generating outputs.',
  },
  {
    id: 'cinematic-film',
    title: 'Cinematic Film',
    category: 'Cinema & Video',
    mode: 'video',
    summary:
      'Anamorphic cinema framing, atmospheric depth, deliberate camera movement, and director-grade lighting cues.',
    deliverables: ['Director treatment', 'Anamorphic sequence'],
    workflowSteps: [
      'Define lens & lighting language',
      'Block camera choreography',
      'Render cinematic sequence',
    ],
    starterPrompt:
      'An anamorphic 35mm cinematic opening shot gliding over a rain-slicked midnight observatory perched on basalt cliffs, distant aurora light diffusing through fog, slow crane reveal.',
    placeholderIdea:
      'e.g., A slow anamorphic tracking shot through a dimly lit modernist conservatory during a summer storm…',
    briefGuidelines:
      'Approach as a cinema director: emphasize lens choice, atmospheric depth, restrained color grading, and fluid camera movement.',
  },
  {
    id: 'product-ad',
    title: 'Product Advertisement',
    category: 'Commercial & Ads',
    mode: 'video',
    summary:
      'High-craft commercial launch spots with hero product lighting, tactile surface reflections, and clean motion.',
    deliverables: ['Hero product angle', 'Commercial motion reveal'],
    workflowSteps: [
      'Lock product aesthetics',
      'Compose studio lighting rig',
      'Render commercial hero spot',
    ],
    starterPrompt:
      'A sleek 8-second luxury watch commercial reveal: brushed titanium case emerging from dark obsidian mist with crisp rim light tracing sapphire crystal reflections, macro dolly-in.',
    placeholderIdea:
      'e.g., A minimalist wireless headphone launch spot with sculpted studio rim lighting and slow orbital rotation…',
    briefGuidelines:
      'Design a premium commercial product advertisement focusing on material fidelity, clean rim lighting, uncluttered framing, and deliberate hero reveal pacing.',
  },
  {
    id: 'ugc-concept',
    title: 'UGC Concept',
    category: 'Commercial & Ads',
    mode: 'video',
    summary:
      'Authentic creator-style hooks, natural daylight framing, and thumb-stopping social storytelling.',
    deliverables: ['Visual hook concept', 'Vertical social clip'],
    workflowSteps: [
      'Define creator persona & hook',
      'Plan natural lighting & framing',
      'Generate social-ready video',
    ],
    starterPrompt:
      'An authentic creator-style morning skincare routine opening hook in a sunlit minimalist bathroom, handheld framing, crisp natural window light, warm editorial realism.',
    placeholderIdea:
      'e.g., A relatable desk-setup unboxing hook filmed in natural afternoon window light for a portable espresso maker…',
    briefGuidelines:
      'Craft an authentic UGC-style social creative: prioritize natural candid lighting, immediate visual hook in the first two seconds, and believable handheld composition.',
  },
  {
    id: 'fashion-editorial',
    title: 'Fashion Editorial',
    category: 'Editorial & Concept',
    mode: 'image',
    summary:
      'Magazine-grade fashion photography with sculptural silhouettes, tactile fabrics, and art-directed studio light.',
    deliverables: ['Editorial keyframe', 'Lookbook composition'],
    workflowSteps: [
      'Set wardrobe & palette',
      'Design studio lighting mood',
      'Generate high-fashion stills',
    ],
    starterPrompt:
      'A high-fashion architectural editorial portrait in a dark slate concrete studio, structured charcoal wool coat, soft directional cool key light, subtle rim highlight, medium-format film grain.',
    placeholderIdea:
      'e.g., Avant-garde eveningwear shot inside a brutalist stone atrium with stark directional sunlight…',
    briefGuidelines:
      'Direct as a luxury fashion editorial photographer: focus on silhouette, textile texture, medium-format tonal depth, and refined negative space.',
  },
  {
    id: 'music-video',
    title: 'Music Video',
    category: 'Cinema & Video',
    mode: 'video',
    summary:
      'Rhythmic visual concepts pairing mood-driven set design, kinetic light sweeps, and iconic visual motifs.',
    deliverables: ['Visual treatment', 'Atmospheric performance clip'],
    workflowSteps: [
      'Define visual motif & tempo',
      'Stage lighting & atmosphere',
      'Produce kinetic motion sequence',
    ],
    starterPrompt:
      'A moody electronic music video sequence inside a vast dark monolithic hall where suspended translucent prisms refract icy blue and violet light beams across drifting haze, slow hypnotic dolly shot.',
    placeholderIdea:
      'e.g., A dream-pop night drive sequence with sodium vapor reflections across wet glass and slow shutter trails…',
    briefGuidelines:
      'Produce a visually cohesive music video concept driven by rhythm, atmospheric lighting choreography, and iconic staging rather than literal exposition.',
  },
  {
    id: 'explainer',
    title: 'Explainer',
    category: 'Commercial & Ads',
    mode: 'video',
    summary:
      'Clear, structured visual explanations using clean geometric metaphors, uncluttered compositions, and step-by-step flow.',
    deliverables: ['Step-by-step storyboard', 'Visual explainer clip'],
    workflowSteps: [
      'Break concept into clear beats',
      'Select crisp visual metaphors',
      'Render clean explainer visuals',
    ],
    starterPrompt:
      'A clean dark-mode product explainer visual illustrating an orbital satellite mesh network synchronizing data beams around Earth with minimal glassmorphic orbital rings and calm precision motion.',
    placeholderIdea:
      'e.g., A 3-beat visual explainer showing how solid-state batteries charge faster using sleek isometric glass cutaways…',
    briefGuidelines:
      'Structure as a clear visual explainer with uncluttered framing, high legibility, and logical visual progression across beats.',
  },
  {
    id: 'ecommerce-visuals',
    title: 'E-commerce Visuals',
    category: 'Commercial & Ads',
    mode: 'image',
    summary:
      'Conversion-ready product photography across hero packshots, tactile detail crops, and elevated lifestyle contexts.',
    deliverables: ['Studio packshot', 'Lifestyle context still'],
    workflowSteps: [
      'Establish clean brand backdrop',
      'Calibrate specular highlights',
      'Generate crisp product stills',
    ],
    starterPrompt:
      'A studio e-commerce hero photograph of a matte ceramic pour-over coffee carafe resting on dark honed basalt, soft diffused overhead softbox, clean shadow falloff, crisp commercial detail.',
    placeholderIdea:
      'e.g., Matte black anodized aluminum desk lamp photographed on dark walnut with warm pool of light…',
    briefGuidelines:
      'Produce commercial e-commerce photography with accurate geometry, clean studio lighting, realistic reflections, and distraction-free composition.',
  },
  {
    id: 'character-design',
    title: 'Character Design',
    category: 'Editorial & Concept',
    mode: 'image',
    summary:
      'Production-ready character key art defining silhouette, costume engineering, material finish, and dramatic rim light.',
    deliverables: ['Character keyframe', 'Costume & material study'],
    workflowSteps: [
      'Define silhouette & archetype',
      'Specify materials & insignia',
      'Render studio character art',
    ],
    starterPrompt:
      'A photorealistic sci-fi mission specialist character portrait in a dark obsidian flight suit with matte graphite armor plates, subtle brushed titanium collar, and soft icy-blue cockpit visor reflection.',
    placeholderIdea:
      'e.g., A weathered desert navigator wearing layered indigo linen, brass astrolabe harness, and wind-worn leather…',
    briefGuidelines:
      'Focus on memorable silhouette, grounded functional costume materials, expressive portraiture, and consistent lighting suitable for downstream production.',
  },
  {
    id: 'environment-design',
    title: 'Environment Design',
    category: 'Editorial & Concept',
    mode: 'image',
    summary:
      'Expansive world-building vistas combining architectural scale, atmospheric perspective, and cinematic lighting.',
    deliverables: ['Establishing vista', 'Lighting & scale keyframe'],
    workflowSteps: [
      'Establish architectural scale',
      'Layer atmospheric depth',
      'Render wide concept frame',
    ],
    starterPrompt:
      'A wide architectural concept art vista of an orbital research sanctuary carved into a dark lunar ridge overlooking a pale blue planetary horizon, subtle warm interior gallery windows, deep atmospheric stillness.',
    placeholderIdea:
      'e.g., A subterranean botanical archive lit by narrow skylight shafts piercing dark volcanic stone…',
    briefGuidelines:
      'Design a grounded environment keyframe emphasizing clear foreground/midground/background depth, architectural plausibility, and atmospheric light.',
  },
];

export const SKILL_CATEGORIES: SkillCategory[] = [
  'All',
  'Cinema & Video',
  'Commercial & Ads',
  'Editorial & Concept',
];

/**
 * Formats a CREATIVEFLOW guided workflow skill into a clean creative brief
 * passed directly into the real fal Agent SDK.
 */
export function buildSkillPrompt(
  skill: CreativeSkill,
  customIdea?: string,
): string {
  const idea = (customIdea ?? '').trim() || skill.starterPrompt;
  return [
    `[Creative Workflow: ${skill.title}]`,
    idea,
    '',
    `Direction: ${skill.briefGuidelines}`,
  ].join('\n');
}
