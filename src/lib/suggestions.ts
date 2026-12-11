import type { GenerationMode } from '../types/agent';
import cinematicCityImg from '../assets/images/suggestion_cinematic_city_1796926447789.jpg';
import perfumeStudioImg from '../assets/images/suggestion_perfume_studio_1796926450059.jpg';
import characterCreationImg from '../assets/images/starting_character_creation_1796932213815.jpg';
import storyVideoImg from '../assets/images/starting_story_video_1796932216678.jpg';
import fashionCampaignImg from '../assets/images/suggestion_fashion_campaign_1796926452048.jpg';
import scifiOrbitalImg from '../assets/images/suggestion_scifi_orbital_1796929850637.jpg';
import productRevealImg from '../assets/images/suggestion_product_reveal_1796926452949.jpg';
import conceptArtImg from '../assets/images/starting_concept_art_1796932212942.jpg';

export interface PromptSuggestion {
  id: string;
  category: string;
  mode: GenerationMode;
  prompt: string;
  thumbnail: string;
  alt: string;
}

export const PROMPT_SUGGESTIONS: PromptSuggestion[] = [
  {
    id: 'cinematic-film',
    category: 'Cinematic film',
    mode: 'video',
    prompt:
      'Anamorphic night tracking shot gliding over rain-slicked architectural rooftops with misty blue skybeams and slow crane movement.',
    thumbnail: cinematicCityImg,
    alt: 'Cinematic nocturnal skyline under atmospheric blue mist',
  },
  {
    id: 'product-campaign',
    category: 'Product campaign',
    mode: 'image',
    prompt:
      'Minimalist smoked-glass fragrance bottle perched on honed dark basalt with crisp studio rim lighting and subtle water reflections.',
    thumbnail: perfumeStudioImg,
    alt: 'Luxury smoked-glass fragrance bottle on dark stone under studio lighting',
  },
  {
    id: 'character-creation',
    category: 'Character creation',
    mode: 'image',
    prompt:
      'Photorealistic orbital mission specialist portrait in a matte graphite flight suit with subtle icy-blue visor reflection and rim light.',
    thumbnail: characterCreationImg,
    alt: 'Futuristic character portrait in dark matte flight suit with cool studio rim lighting',
  },
  {
    id: 'story-video',
    category: 'Story video',
    mode: 'video',
    prompt:
      'A 3-scene nocturnal story film following a sleek black courier coupe speeding across a rain-soaked elevated bridge through cool twilight mist.',
    thumbnail: storyVideoImg,
    alt: 'Nocturnal story film still of a dark coupe crossing a rain-soaked illuminated bridge',
  },
  {
    id: 'fashion-editorial',
    category: 'Fashion editorial',
    mode: 'image',
    prompt:
      'High-fashion architectural editorial portrait in a sculpted charcoal coat inside a dark stone studio, dramatic side light, 120mm lens.',
    thumbnail: fashionCampaignImg,
    alt: 'Editorial fashion portrait with sculpted dark tailoring and crisp studio contrast',
  },
  {
    id: 'scifi-environment',
    category: 'Sci-fi environment',
    mode: 'image',
    prompt:
      'Orbital observatory ring hovering above a shadowed horizon, brushed obsidian hull, pale icy-blue planetary rim light, ultra-clean detail.',
    thumbnail: scifiOrbitalImg,
    alt: 'Minimalist orbital space station silhouetted above a dark planet horizon',
  },
  {
    id: 'social-media-ad',
    category: 'Social media advertisement',
    mode: 'video',
    prompt:
      'Sleek 6-second hero product reveal of matte titanium wireless headphones rotating slowly through dark studio haze with crisp rim reflections.',
    thumbnail: productRevealImg,
    alt: 'Commercial studio product reveal with sleek rim lighting on dark backdrop',
  },
  {
    id: 'concept-art',
    category: 'Concept art',
    mode: 'image',
    prompt:
      'Wide world-building concept vista of a cantilevered research sanctuary carved into volcanic cliffs overlooking a calm misty sea at blue hour.',
    thumbnail: conceptArtImg,
    alt: 'Wide architectural concept art sanctuary overlooking misty volcanic cliffs',
  },
];
