// Match saisongs contract with camelCase and required fields
export interface Song {
  id: string;
  name: string;
  deity: string;
  language: string;
  lyrics: string;
  externalSourceUrl?: string;
  meaning?: string;
  tempo?: string;
  beat?: string;
  raaga?: string;
  level?: string;
  songTags?: string;
  audioLink?: string;
  videoLink?: string;
  goldenVoice?: number;
  referenceGentsPitch?: string;
  referenceLadiesPitch?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy?: string;
}

export interface Singer {
  id: string;
  name: string;
  gender?: 'Male' | 'Female' | 'Boy' | 'Girl' | 'Other';
  email?: string;
  centerIds: number[];
  isAdmin?: boolean;
  editorFor?: number[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy?: string;
}

export interface SongSingerPitch {
  id: string;
  songId: string;
  singerId: string;
  pitch: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy?: string;
}

export interface SongSession {
  id: string;
  name: string;
  date?: string;
  description?: string;
  centerId?: number;
  centerIds?: number[];
  /** Presentation template used by default when presenting / taking offline (null = global default). */
  templateId?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy?: string;
}

export interface SongSessionItem {
  id: string;
  sessionId: string;
  songId: string;
  singerId: string;
  pitch: string;
  sequenceOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PresentationTemplate {
  id: string;
  name: string;
  description?: string;
  layout: string;
  templateJson?: string;
  isDefault?: boolean;
  centerIds?: number[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy?: string;
}

export interface ImportMapping {
  id: string;
  type: 'song' | 'pitch';
  csvName: string;
  mappedId: string;
  mappedName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Feedback {
  id: string;
  feedback: string;
  category: 'bug' | 'feature' | 'improvement' | 'question' | 'other';
  email: string;
  userAgent?: string;
  url?: string;
  status?: 'new' | 'in-progress' | 'resolved' | 'closed';
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VisitorAnalytics {
  id: string;
  ipAddress: string;
  userAgent?: string;
  location?: string;
  createdAt: string;
  updatedAt: string;
}
