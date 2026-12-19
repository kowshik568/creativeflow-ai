import type { GenerationMode } from '../types/agent';
import perfumeStudioImg from '../assets/images/suggestion_perfume_studio_1796926450059.jpg';
import fashionCampaignImg from '../assets/images/suggestion_fashion_campaign_1796926452048.jpg';
import productRevealImg from '../assets/images/suggestion_product_reveal_1796926452949.jpg';

export interface PromptSuggestion {
  id: string;
  title: string;
  badge: string;
  mode: GenerationMode;
  summary: string;
  prompt: string;
  thumbnail: string;
  alt: string;
}

export const PROMPT_SUGGESTIONS: PromptSuggestion[] = [
  {
    id: 'product-photo-promo-video',
    title: 'Product Photo → Promo Video',
    badge: 'Upload photo + Still-to-Motion',
    mode: 'video',
    summary:
      'Turn an uploaded product photo into a faithful studio hero shot, then animate it into a short promotional video.',
    prompt:
      "Take my uploaded product reference image and first create a studio-grade hero photograph that strictly preserves the real product's shape, label typography, materials, and proportions on a dark honed stone surface with crisp rim lighting. Once that hero still is generated, animate it into a smooth 5-second promotional reveal video with subtle specular highlights and controlled camera motion.",
    thumbnail: productRevealImg,
    alt: 'Studio product hero lighting setup for promotional video motion reveal',
  },
  {
    id: 'multi-step-ad-campaign',
    title: 'Multi-Step Ad Campaign (Plan & Approve)',
    badge: 'Human-in-the-Loop',
    mode: 'image',
    summary:
      'Draft an editable multi-deliverable campaign production plan and wait for your approval before generating media.',
    prompt:
      'Build a multi-step commercial ad campaign for a flagship product launch covering three coordinated deliverables: a clean studio hero shot, an editorial tabletop scene, and a vertical social ad frame. First propose an editable step-by-step production plan detailing visual direction, framing, and sequence, and pause for my approval before generating any assets.',
    thumbnail: perfumeStudioImg,
    alt: 'Commercial studio hero bottle photography for multi-step ad campaign',
  },
  {
    id: 'studio-portrait-refresh',
    title: 'Studio Portrait Refresh',
    badge: 'Identity-First',
    mode: 'image',
    summary:
      'Refine a studio portrait with natural key lighting and realistic skin texture while strictly preserving identity.',
    prompt:
      'Refresh a studio portrait using soft, natural directional key lighting, balanced dark editorial depth of field, and authentic photographic grain. Prioritize realism and strict identity preservation—retain natural facial geometry, expression, skin texture, and hair detail without synthetic smoothing.',
    thumbnail: fashionCampaignImg,
    alt: 'Natural editorial studio portrait with sculpted lighting and depth',
  },
];
