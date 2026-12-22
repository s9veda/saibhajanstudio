# Database

`database/schema.sql` creates a fresh Turso/SQLite database for the Bhajan Studio API. It is a full reset script: it drops existing tables before creating them. Back up data before you run it on an existing database.

## Tables

- `songs` - bhajan metadata and lyrics. Indexes on name, language, deity, tempo, beat, raaga, level, created_by, updated_by. Trigger updates `updated_at`.
- `song_singer_pitches` - pitch per song+singer (unique on `song_id, singer_id`), cascades on song delete. Trigger updates `updated_at`.
- `song_sessions` - named presentation/live sessions; `center_ids` JSON array (`[]` = all centers), `template_id` nullable (null = global default). Trigger updates `updated_at`.
- `song_session_items` - ordered items (`sequence_order`) referencing a session, with nullable `song_id`, `singer_id`, `pitch`. Cascades on session delete. Trigger updates `updated_at`.
- `presentation_templates` - named templates (unique name); `template_json` stores layout JSON (exposed as `layout` by the API), `is_default` flag, `center_ids` JSON array. Trigger updates `updated_at`.

Users, centers, and OTP authentication are owned by Sai Commons. `created_by`, `updated_by`, and `singer_id` values are Sai Commons user IDs; foreign keys for them are enforced in application code. `schema.sql` also inserts one default template.

## Apply

```bash
# Local SQLite (for reference)
sqlite3 database.db < database/schema.sql

# Turso
turso db create saibhajanstudio
turso db shell saibhajanstudio < database/schema.sql
```

There is no migrations folder. Some API routes add newer columns lazily on first use: `song_sessions.center_ids`, `song_sessions.template_id`, and `presentation_templates.center_ids`. If you add a column to `schema.sql`, add a lazy migration in the route or a manual migration note here.
