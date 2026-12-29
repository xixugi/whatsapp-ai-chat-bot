CREATE UNIQUE INDEX IF NOT EXISTS users_display_name_unique_idx
  ON users (lower(btrim(display_name)));
