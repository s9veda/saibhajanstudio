-- ============================================================================
-- Sai Bhajan Studio database: fresh install for Turso / SQLite
-- ============================================================================
-- Tables: songs, song_singer_pitches, song_sessions, song_session_items,
-- presentation_templates. Users, centers, and authentication live in Sai Commons.
--
-- Usage:
--   sqlite3 database.db < database/schema.sql
--   turso db shell <database_name> < database/schema.sql
--
-- Safe to re-run: existing tables and data are left untouched.
-- ============================================================================

-- Enable foreign keys (important for SQLite)
PRAGMA foreign_keys = ON;

-- ============================================================================
-- SONGS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS songs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    external_source_url TEXT,
    lyrics TEXT,
    meaning TEXT,
    language TEXT,
    deity TEXT,
    tempo TEXT,
    beat TEXT,
    raaga TEXT,
    level TEXT,
    song_tags TEXT,
    audio_link TEXT,
    video_link TEXT,
    golden_voice INTEGER DEFAULT 0,
    reference_gents_pitch TEXT,
    reference_ladies_pitch TEXT,
    created_by TEXT, -- signed-in user's email (ID if none)
    updated_by TEXT, -- signed-in user's email (ID if none)
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_songs_name ON songs(name);
CREATE INDEX IF NOT EXISTS idx_songs_language ON songs(language);
CREATE INDEX IF NOT EXISTS idx_songs_deity ON songs(deity);
CREATE INDEX IF NOT EXISTS idx_songs_tempo ON songs(tempo);
CREATE INDEX IF NOT EXISTS idx_songs_beat ON songs(beat);
CREATE INDEX IF NOT EXISTS idx_songs_raga ON songs(raaga);
CREATE INDEX IF NOT EXISTS idx_songs_level ON songs(level);
CREATE INDEX IF NOT EXISTS idx_songs_created_by ON songs(created_by);
CREATE INDEX IF NOT EXISTS idx_songs_updated_by ON songs(updated_by);

CREATE TRIGGER IF NOT EXISTS songs_updated_at_trigger
    BEFORE UPDATE ON songs
    FOR EACH ROW
BEGIN
    UPDATE songs SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- ============================================================================
-- USERS TABLE (singers with email authentication)
-- ============================================================================
-- NOTE: Users are managed in saicommons project database
-- user_id/singer_id fields reference saicommons users table
-- Foreign key enforcement is handled at the application level

-- ============================================================================
-- SONG_SINGER_PITCHES TABLE (Junction table)
-- ============================================================================
CREATE TABLE IF NOT EXISTS song_singer_pitches (
    id TEXT PRIMARY KEY,
    song_id TEXT NOT NULL,
    singer_id TEXT NOT NULL, -- user_id from saicommons
    pitch TEXT NOT NULL,
    created_by TEXT, -- signed-in user's email (ID if none)
    updated_by TEXT, -- signed-in user's email (ID if none)
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE,
    UNIQUE(song_id, singer_id)
);

CREATE INDEX IF NOT EXISTS idx_ssp_song ON song_singer_pitches(song_id);
CREATE INDEX IF NOT EXISTS idx_ssp_singer ON song_singer_pitches(singer_id);
CREATE INDEX IF NOT EXISTS idx_ssp_pitch ON song_singer_pitches(pitch);
CREATE INDEX IF NOT EXISTS idx_ssp_created_by ON song_singer_pitches(created_by);
CREATE INDEX IF NOT EXISTS idx_ssp_updated_by ON song_singer_pitches(updated_by);

CREATE TRIGGER IF NOT EXISTS song_singer_pitches_updated_at_trigger
    BEFORE UPDATE ON song_singer_pitches
    FOR EACH ROW
BEGIN
    UPDATE song_singer_pitches SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- ============================================================================
-- CENTERS TABLE (Organizations/Locations)
-- ============================================================================
-- NOTE: Centers are managed in saicommons project database
-- Use center_id as a reference field when needed in multi-tenancy scenarios

-- ============================================================================
-- SONG_SESSIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS song_sessions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    center_ids TEXT DEFAULT '[]', -- JSON array of center IDs ([] = all centers)
    template_id TEXT, -- default presentation template (NULL = global default template)
    created_by TEXT, -- signed-in user's email (ID if none)
    updated_by TEXT, -- signed-in user's email (ID if none)
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_song_sessions_name ON song_sessions(name);
CREATE INDEX IF NOT EXISTS idx_song_sessions_created_by ON song_sessions(created_by);
CREATE INDEX IF NOT EXISTS idx_song_sessions_updated_by ON song_sessions(updated_by);

CREATE TRIGGER IF NOT EXISTS song_sessions_updated_at_trigger
    BEFORE UPDATE ON song_sessions
    FOR EACH ROW
BEGIN
    UPDATE song_sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- ============================================================================
-- SONG_SESSION_ITEMS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS song_session_items (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    song_id TEXT, -- nullable - not provided in CSV export
    singer_id TEXT, -- nullable - may not always be present
    pitch TEXT,     -- nullable - may not always be present
    sequence_order INTEGER NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES song_sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_session_items_session ON song_session_items(session_id);
CREATE INDEX IF NOT EXISTS idx_session_items_song ON song_session_items(song_id);
CREATE INDEX IF NOT EXISTS idx_session_items_singer ON song_session_items(singer_id);
CREATE INDEX IF NOT EXISTS idx_session_items_sequence ON song_session_items(sequence_order);

CREATE TRIGGER IF NOT EXISTS song_session_items_updated_at_trigger
    BEFORE UPDATE ON song_session_items
    FOR EACH ROW
BEGIN
    UPDATE song_session_items SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- ============================================================================
-- PRESENTATION_TEMPLATES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS presentation_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    template_json TEXT NOT NULL,
    is_default INTEGER DEFAULT 0,
    center_ids TEXT DEFAULT '[]',
    created_by TEXT, -- signed-in user's email (ID if none)
    updated_by TEXT, -- signed-in user's email (ID if none)
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_templates_name ON presentation_templates(name);
CREATE INDEX IF NOT EXISTS idx_templates_default ON presentation_templates(is_default);
CREATE INDEX IF NOT EXISTS idx_templates_created_by ON presentation_templates(created_by);
CREATE INDEX IF NOT EXISTS idx_templates_updated_by ON presentation_templates(updated_by);

CREATE TRIGGER IF NOT EXISTS templates_updated_at_trigger
    BEFORE UPDATE ON presentation_templates
    FOR EACH ROW
BEGIN
    UPDATE presentation_templates SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- ============================================================================
-- OTP_CODES TABLE (Email Authentication)
-- ============================================================================
-- NOTE: OTP authentication is handled in saicommons project
-- This table is not used in saibhajanstudio

-- ============================================================================
-- INITIAL DATA
-- ============================================================================

-- Insert default presentation template
INSERT INTO presentation_templates (
    id,
    name, 
    description, 
    template_json, 
    is_default
)
SELECT
    'default-template-' || lower(hex(randomblob(8))),
    'Default Template',
    'Standard presentation template',
    '{"layout":"standard","theme":"light"}',
    1
WHERE NOT EXISTS (SELECT 1 FROM presentation_templates);

-- ============================================================================
-- HELPER FUNCTIONS / NOTES
-- ============================================================================

-- SQLite doesn't support traditional stored procedures, but you can use triggers
-- For cleanup tasks, consider using application-level logic or external cron jobs

-- User and authentication management is delegated to saicommons project
-- Foreign key constraints for user_id and singer_id are enforced at the application level

-- To use as Turso database, deploy with:
-- turso db create saibhajanstudio
-- turso db shell saibhajanstudio < database/schema.sql
