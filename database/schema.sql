-- ============================================================================
-- SaiSongs Database - Complete Schema Installation
-- SQLite (Turso) Version
-- ============================================================================
-- This script creates a complete fresh database installation for SQLite/Turso
-- Drops existing tables and recreates everything from scratch
-- 
-- Features:
-- - Core tables (songs, users, pitches, etc.)
-- - Multi-tenancy with centers
-- - Email-based OTP authentication
-- - Session management
-- - Analytics and feedback
-- - Presentation templates
--
-- Usage:
--   sqlite3 database.db < database/schema.sql
--   turso db shell <database_name> < database/schema.sql
--
-- WARNING: This script DROPS all existing tables. Use with caution!
-- ============================================================================

-- Enable foreign keys (important for SQLite)
PRAGMA foreign_keys = ON;

-- ============================================================================
-- DROP EXISTING OBJECTS
-- ============================================================================
DROP TABLE IF EXISTS song_singer_pitches;
DROP TABLE IF EXISTS csv_song_mappings;
DROP TABLE IF EXISTS csv_pitch_mappings;
DROP TABLE IF EXISTS visitor_analytics;
DROP TABLE IF EXISTS feedback;
DROP TABLE IF EXISTS song_session_items;
DROP TABLE IF EXISTS song_sessions;
DROP TABLE IF EXISTS presentation_templates;
DROP TABLE IF EXISTS songs;
DROP TABLE IF EXISTS deleted_entities;

-- ============================================================================
-- SONGS TABLE
-- ============================================================================
CREATE TABLE songs (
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
    created_by TEXT, -- user_id from saicommons
    updated_by TEXT, -- user_id from saicommons
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_songs_name ON songs(name);
CREATE INDEX idx_songs_language ON songs(language);
CREATE INDEX idx_songs_deity ON songs(deity);
CREATE INDEX idx_songs_tempo ON songs(tempo);
CREATE INDEX idx_songs_beat ON songs(beat);
CREATE INDEX idx_songs_raga ON songs(raaga);
CREATE INDEX idx_songs_level ON songs(level);
CREATE INDEX idx_songs_created_by ON songs(created_by);
CREATE INDEX idx_songs_updated_by ON songs(updated_by);

CREATE TRIGGER songs_updated_at_trigger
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
CREATE TABLE song_singer_pitches (
    id TEXT PRIMARY KEY,
    song_id TEXT NOT NULL,
    singer_id TEXT NOT NULL, -- user_id from saicommons
    pitch TEXT NOT NULL,
    created_by TEXT, -- user_id from saicommons
    updated_by TEXT, -- user_id from saicommons
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE,
    UNIQUE(song_id, singer_id)
);

CREATE INDEX idx_ssp_song ON song_singer_pitches(song_id);
CREATE INDEX idx_ssp_singer ON song_singer_pitches(singer_id);
CREATE INDEX idx_ssp_pitch ON song_singer_pitches(pitch);
CREATE INDEX idx_ssp_created_by ON song_singer_pitches(created_by);
CREATE INDEX idx_ssp_updated_by ON song_singer_pitches(updated_by);

CREATE TRIGGER song_singer_pitches_updated_at_trigger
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
CREATE TABLE song_sessions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    created_by TEXT, -- user_id from saicommons
    updated_by TEXT, -- user_id from saicommons
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_song_sessions_name ON song_sessions(name);
CREATE INDEX idx_song_sessions_created_by ON song_sessions(created_by);
CREATE INDEX idx_song_sessions_updated_by ON song_sessions(updated_by);

CREATE TRIGGER song_sessions_updated_at_trigger
    BEFORE UPDATE ON song_sessions
    FOR EACH ROW
BEGIN
    UPDATE song_sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- ============================================================================
-- SONG_SESSION_ITEMS TABLE
-- ============================================================================
CREATE TABLE song_session_items (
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

CREATE INDEX idx_session_items_session ON song_session_items(session_id);
CREATE INDEX idx_session_items_song ON song_session_items(song_id);
CREATE INDEX idx_session_items_singer ON song_session_items(singer_id);
CREATE INDEX idx_session_items_sequence ON song_session_items(sequence_order);

CREATE TRIGGER song_session_items_updated_at_trigger
    BEFORE UPDATE ON song_session_items
    FOR EACH ROW
BEGIN
    UPDATE song_session_items SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- ============================================================================
-- PRESENTATION_TEMPLATES TABLE
-- ============================================================================
CREATE TABLE presentation_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    template_json TEXT NOT NULL,
    is_default INTEGER DEFAULT 0,
    created_by TEXT, -- user_id from saicommons
    updated_by TEXT, -- user_id from saicommons
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_templates_name ON presentation_templates(name);
CREATE INDEX idx_templates_default ON presentation_templates(is_default);
CREATE INDEX idx_templates_created_by ON presentation_templates(created_by);
CREATE INDEX idx_templates_updated_by ON presentation_templates(updated_by);

CREATE TRIGGER templates_updated_at_trigger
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
-- VISITOR_ANALYTICS TABLE
-- ============================================================================
CREATE TABLE visitor_analytics (
    id TEXT PRIMARY KEY,
    ip_address TEXT NOT NULL,
    country TEXT,
    country_code TEXT,
    region TEXT,
    city TEXT,
    latitude REAL,
    longitude REAL,
    user_agent TEXT,
    page_path TEXT,
    referrer TEXT,
    url TEXT,
    visit_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    session_duration INTEGER,
    user_role TEXT
);

CREATE INDEX idx_analytics_timestamp ON visitor_analytics(visit_timestamp DESC);
CREATE INDEX idx_analytics_country ON visitor_analytics(country);
CREATE INDEX idx_analytics_ip ON visitor_analytics(ip_address);

-- ============================================================================
-- FEEDBACK TABLE
-- ============================================================================
CREATE TABLE feedback (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL CHECK (category IN ('bug', 'feature', 'improvement', 'question', 'other')),
    feedback TEXT NOT NULL,
    email TEXT NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    url TEXT,
    status TEXT DEFAULT 'new' CHECK (status IN ('new', 'in-progress', 'resolved', 'closed')),
    admin_notes TEXT,
    updated_by TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_feedback_status ON feedback(status);
CREATE INDEX idx_feedback_category ON feedback(category);
CREATE INDEX idx_feedback_created_at ON feedback(created_at DESC);

CREATE TRIGGER feedback_updated_at_trigger
    BEFORE UPDATE ON feedback
    FOR EACH ROW
BEGIN
    UPDATE feedback SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- ============================================================================
-- CSV IMPORT MAPPING TABLES
-- ============================================================================
CREATE TABLE csv_song_mappings (
    id TEXT PRIMARY KEY,
    csv_song_name TEXT NOT NULL UNIQUE,
    db_song_id TEXT NOT NULL,
    db_song_name TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (db_song_id) REFERENCES songs(id) ON DELETE CASCADE
);

CREATE TABLE csv_pitch_mappings (
    id TEXT PRIMARY KEY,
    original_format TEXT NOT NULL UNIQUE,
    normalized_format TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- DELETED ENTITIES (tombstone for offline cache sync)
-- ============================================================================
CREATE TABLE deleted_entities (
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    deleted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (entity_type, entity_id)
);

CREATE INDEX idx_deleted_entities_deleted_at ON deleted_entities(deleted_at);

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
) VALUES (
    'default-template-' || lower(hex(randomblob(8))),
    'Default Template',
    'Standard presentation template',
    '{"layout":"standard","theme":"light"}',
    1
);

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
