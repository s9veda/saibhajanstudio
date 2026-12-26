# Database

`database/schema.sql` creates a fresh Turso/SQLite database for the Bhajan Studio API. It is safe to re-run: it creates only what is missing and never drops tables or data. Back up data before you run it on an existing database.

## Tables

- `songs` - bhajan metadata and lyrics. Indexes on name, language, deity, tempo, beat, raaga, level, created_by, updated_by. Trigger updates `updated_at`.
- `song_singer_pitches` - pitch per song+singer (unique on `song_id, singer_id`), cascades on song delete. Trigger updates `updated_at`.
- `song_sessions` - named presentation/live sessions; `center_ids` JSON array (`[]` = all centers), `template_id` nullable (null = global default). Trigger updates `updated_at`.
- `song_session_items` - ordered items (`sequence_order`) referencing a session, with nullable `song_id`, `singer_id`, `pitch`. Cascades on session delete. Trigger updates `updated_at`.
- `presentation_templates` - named templates (unique name); `template_json` stores layout JSON (exposed as `layout` by the API), `is_default` flag, `center_ids` JSON array. Trigger updates `updated_at`.

Users, centers, and OTP authentication are owned by Sai Commons. `singer_id` is a Sai Commons user ID; `created_by` and `updated_by` hold the signed-in user's email (ID if none). There are no foreign keys to Sai Commons. `schema.sql` also inserts one default template.

## Apply

```bash
# Local SQLite (for reference)
sqlite3 database.db < database/schema.sql

# Turso
turso db create saibhajanstudio
turso db shell saibhajanstudio < database/schema.sql
```

`schema.sql` describes the current tables. There are no migrations, and the API does not add columns at runtime.