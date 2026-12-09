export interface Song {
  id: string;
  name: string;
  deity?: string;
  language?: string;
  lyrics?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
}

export interface SongSingerPitch {
  id: string;
  song_id: string;
  singer_id: string;
  pitch: string;
  created_at?: string;
  updated_at?: string;
}

export interface SongSession {
  id: string;
  name: string;
  date?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
}

export interface SongSessionItem {
  id: string;
  session_id: string;
  song_id: string;
  singer_id: string;
  pitch: string;
  sequence_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface PresentationTemplate {
  id: string;
  name: string;
  description?: string;
  template_json?: string;
  is_default?: boolean;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
}

export interface CsvSongMapping {
  id: string;
  csv_song_name: string;
  db_song_id: string;
  db_song_name: string;
  created_at?: string;
  updated_at?: string;
}

export interface CsvPitchMapping {
  id: string;
  original_format: string;
  normalized_format: string;
  created_at?: string;
  updated_at?: string;
}
