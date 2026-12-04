export type CostTier = 'local' | 'free' | 'free-tier' | 'paid';

export type ProviderCategory =
  | 'text'
  | 'image'
  | 'video'
  | 'tts'
  | 'music'
  | 'subtitle'
  | 'storage'
  | 'upload';

export interface ProviderDescriptor {
  id: string;
  name: string;
  category: ProviderCategory;
  costTier: CostTier;
  description: string;
  limitations: string;
  lockedByDefault: boolean;
  requiresKey: boolean;
  fallbackTo?: string;
}

export interface ProviderRuntimeState {
  id: string;
  enabled: boolean;
  available: boolean;
  userConfirmedPaid: boolean;
  statusDetail: string;
}

export type AspectRatio = '16:9' | '9:16' | '1:1';
export type ProductionMode = 'film' | 'shorts' | 'slideshow';
export type VideoStyle =
  | 'film_complex'
  | 'explainer'
  | 'storytelling'
  | 'product_review'
  | 'slow_slideshow';
export type LanguageMode = 'vi' | 'en' | 'bilingual';

export type TransitionType =
  | 'cut'
  | 'dissolve'
  | 'match_cut'
  | 'j_cut'
  | 'l_cut'
  | 'wipe';

export type CameraAngle =
  | 'wide'
  | 'medium'
  | 'closeup'
  | 'extreme_closeup'
  | 'over_shoulder'
  | 'low_angle'
  | 'high_angle'
  | 'aerial';

export type CameraMotion =
  | 'static'
  | 'zoom_in'
  | 'zoom_out'
  | 'pan_left'
  | 'pan_right'
  | 'tilt_up'
  | 'dolly_in'
  | 'parallax_drift';

export type EnvironmentType =
  | 'city_night'
  | 'mountain_dawn'
  | 'deep_space'
  | 'ocean_storm'
  | 'forest_mist'
  | 'desert_dusk'
  | 'cyber_rain'
  | 'lantern_town';

export type SubjectType =
  | 'traveler'
  | 'astronaut'
  | 'boat'
  | 'couple'
  | 'castle'
  | 'lighthouse'
  | 'robot'
  | 'birds'
  | 'none';

export type ParticleType =
  | 'rain'
  | 'snow'
  | 'stars'
  | 'embers'
  | 'fireflies'
  | 'dust'
  | 'none';

export type LightingMood =
  | 'golden'
  | 'neon'
  | 'moonlight'
  | 'overcast'
  | 'sunset'
  | 'studio_soft';

export type MusicCue =
  | 'calm'
  | 'dramatic'
  | 'mysterious'
  | 'uplifting'
  | 'melancholic';

export type VoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export interface CharacterProfile {
  id: string;
  name: string;
  role: string;
  appearance: string;
  wardrobe: string;
  consistencyToken: string;
  seed: number;
}

export interface ShotItem {
  scene_id: string;
  shot_id: string;
  title: string;
  duration_sec: number;
  visual_description: string;
  media_prompt: string;
  negative_prompt: string;
  characters: string[];
  character_consistency: string;
  camera_angle: CameraAngle;
  camera_motion: CameraMotion;
  lens: string;
  lighting: LightingMood;
  setting: string;
  environment: EnvironmentType;
  subject: SubjectType;
  particles: ParticleType;
  skyTop: string;
  skyBottom: string;
  horizonColor: string;
  accentColor: string;
  dialogue: string;
  narration: string;
  music_cue: MusicCue;
  sfx_cue: string;
  transition: TransitionType;
  subtitle_line: string;
  subtitle_secondary?: string;
  customImageUrl?: string;
  audioBase64?: string;
  audioDurationSec?: number;
  mediaSourceProvider: string;
  mediaLicense: string;
}

export interface AudienceAnalysis {
  targetAudience: string;
  painPointsAndHooks: string;
  hook_0_3s: string;
  curiosity_loop: string;
  pattern_interrupts: string[];
  climax: string;
  cta_ending: string;
}

export interface ReferenceInsights {
  sourceLabel: string;
  hookPattern: string;
  storyStructure: string;
  averageCutSec: number;
  cameraAndLightingStyle: string;
  subtitleStyle: string;
  editingTempo: 'fast' | 'medium' | 'slow';
  originalAdaptationNotes: string;
  sampledFrameDataUrls?: string[];
}

export interface ThumbnailVariant {
  id: string;
  headline: string;
  subtext: string;
  layout: 'split_bold' | 'cinematic_center' | 'high_contrast_badge';
  accentColor: string;
  bgTop: string;
  bgBottom: string;
}

export interface YouTubePackage {
  titles: string[];
  selectedTitle: string;
  description: string;
  tags: string[];
  hashtags: string[];
  chapters: Array<{ time: string; label: string }>;
  pinnedComment: string;
  postingSuggestion: string;
}

export interface QACheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  remediation?: string;
}

export interface AssetLicenseRow {
  asset_id: string;
  shot_id: string;
  asset_type: 'visual' | 'voiceover' | 'music' | 'sfx' | 'thumbnail';
  provider: string;
  source: string;
  license: string;
  cost_tier: CostTier;
  attribution: string;
}

export interface StudioProject {
  id: string;
  title: string;
  tagline: string;
  idea: string;
  genre: string;
  language: LanguageMode;
  aspectRatio: AspectRatio;
  mode: ProductionMode;
  style: VideoStyle;
  voiceName: VoiceName;
  karaokeSubtitles: boolean;
  filmGrain: boolean;
  musicEnabled: boolean;
  audienceAnalysis: AudienceAnalysis;
  referenceInsights?: ReferenceInsights;
  characters: CharacterProfile[];
  shots: ShotItem[];
  thumbnails: ThumbnailVariant[];
  selectedThumbnailId: string;
  youtube: YouTubePackage;
  qaResults: QACheckItem[];
  licenseLog: AssetLicenseRow[];
  createdAt: string;
  updatedAt: string;
}

export interface BatchJobItem {
  id: string;
  title: string;
  idea: string;
  mode: ProductionMode;
  aspectRatio: AspectRatio;
  language: LanguageMode;
  style: VideoStyle;
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed';
  progress: number;
  projectId?: string;
  cacheHit?: boolean;
  error?: string;
  createdAt: string;
}

export interface ErrorLogEntry {
  id: string;
  timestamp: string;
  stage: string;
  message: string;
  remediation: string;
  severity: 'warning' | 'error';
}

export interface ToolHealthStatus {
  id: string;
  name: string;
  category: string;
  costTier: CostTier;
  available: boolean;
  detail: string;
  installHint: string;
}

export interface UserProviderSettings {
  preferredTextProvider: 'gemini_free_tier' | 'ollama_local';
  preferredTtsProvider: 'piper_local' | 'gemini_tts_free_tier' | 'browser_speech';
  preferredVisualProvider: 'comfyui_local' | 'cinematic_slideshow' | 'pexels_free' | 'pixabay_free';
  ollamaUrl: string;
  ollamaModel: string;
  comfyUiUrl: string;
  pexelsApiKey: string;
  pixabayApiKey: string;
  localOutputDir: string;
  rcloneRemote: string;
  youtubeDefaultPrivacy: 'private' | 'unlisted';
  unlockedPaidProviders: string[];
}
