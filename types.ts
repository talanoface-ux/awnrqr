export enum VoiceName {
  Aoede = 'Aoede',
  Charon = 'Charon',
  Fenrir = 'Fenrir',
  Kore = 'Kore',
  Leda = 'Leda',
  Leto = 'Leto',
  Lyra = 'Lyra',
  Orpheus = 'Orpheus',
  Pegasus = 'Pegasus',
  Persephone = 'Persephone',
  Puck = 'Puck',
  Thalia = 'Thalia',
  Zephyr = 'Zephyr',
}

export interface GenerationHistoryItem {
  id: string;
  text: string;
  voice: VoiceName;
  timestamp: number;
  audioUrl: string; // Blob URL
  duration: number; // In seconds (estimated or calculated)
}

export interface TTSRequestConfig {
  text: string;
  voice: VoiceName;
}