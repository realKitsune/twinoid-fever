-- Schéma PostgreSQL du portage Fever (Twinoid).
-- Idempotent : peut être rejoué, et appliqué dans la même base que les autres jeux
-- (users et mt_sessions sont communs aux trois portages).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f schema.sql

SET client_min_messages = warning;

-- users
CREATE SEQUENCE IF NOT EXISTS users_uid_seq START WITH 1 INCREMENT BY 1;
CREATE TABLE IF NOT EXISTS users (
    uid integer NOT NULL,
    login character varying NOT NULL,
    email character varying,
    hashed_secret character varying,
    disabled boolean DEFAULT false,
    created_at timestamp without time zone DEFAULT now(),
    tokens integer DEFAULT 400 NOT NULL,
    avatar text,
    lang text,
    rights jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT users_pkey PRIMARY KEY (uid),
    CONSTRAINT users_login_key UNIQUE (login),
    CONSTRAINT users_tokens_nonneg CHECK ((tokens >= 0))
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users USING btree (lower((email)::text));
CREATE UNIQUE INDEX IF NOT EXISTS users_login_lower_key ON users USING btree (lower((login)::text));

-- mt_sessions
CREATE TABLE IF NOT EXISTS mt_sessions (
    token text NOT NULL,
    uid integer NOT NULL,
    expires timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL,
    CONSTRAINT mt_sessions_pkey PRIMARY KEY (token)
);

-- mt_fever_anomalies
CREATE SEQUENCE IF NOT EXISTS mt_fever_anomalies_id_seq START WITH 1 INCREMENT BY 1;
CREATE TABLE IF NOT EXISTS mt_fever_anomalies (
    id integer DEFAULT nextval('mt_fever_anomalies_id_seq'::regclass) NOT NULL,
    uid integer NOT NULL,
    seen timestamp with time zone DEFAULT now() NOT NULL,
    refused boolean NOT NULL,
    reasons text NOT NULL,
    data jsonb,
    CONSTRAINT mt_fever_anomalies_pkey PRIMARY KEY (id)
);
ALTER SEQUENCE mt_fever_anomalies_id_seq OWNED BY mt_fever_anomalies.id;

-- mt_fever_daily_bonus
CREATE TABLE IF NOT EXISTS mt_fever_daily_bonus (
    day date NOT NULL,
    uid integer NOT NULL,
    amount integer NOT NULL,
    CONSTRAINT mt_fever_daily_bonus_pkey PRIMARY KEY (day, uid)
);

-- mt_fever_daily_box
CREATE TABLE IF NOT EXISTS mt_fever_daily_box (
    day date NOT NULL,
    uid integer NOT NULL,
    amount integer NOT NULL,
    slot integer,
    CONSTRAINT mt_fever_daily_box_pkey PRIMARY KEY (day, uid)
);

-- mt_fever_players
CREATE TABLE IF NOT EXISTS mt_fever_players (
    uid integer NOT NULL,
    wid integer DEFAULT 0 NOT NULL,
    score integer DEFAULT 0 NOT NULL,
    frags integer DEFAULT 0 NOT NULL,
    isl_visited integer DEFAULT 0 NOT NULL,
    isl_done integer DEFAULT 0 NOT NULL,
    carts integer DEFAULT 0 NOT NULL,
    statues integer DEFAULT 0 NOT NULL,
    items integer DEFAULT 0 NOT NULL,
    hearts integer DEFAULT 0 NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    last_daily timestamp with time zone,
    chests integer DEFAULT 0 NOT NULL,
    runes integer DEFAULT 0 NOT NULL,
    CONSTRAINT mt_fever_players_pkey PRIMARY KEY (uid)
);
CREATE INDEX IF NOT EXISTS mt_fever_players_score ON mt_fever_players USING btree (score DESC);

-- mt_fever_saves
CREATE TABLE IF NOT EXISTS mt_fever_saves (
    uid integer NOT NULL,
    data jsonb NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    rev integer DEFAULT 1 NOT NULL,
    CONSTRAINT mt_fever_saves_pkey PRIMARY KEY (uid)
);

-- mt_fever_sessions
CREATE TABLE IF NOT EXISTS mt_fever_sessions (
    token text NOT NULL,
    uid integer NOT NULL,
    expires timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL,
    CONSTRAINT mt_fever_sessions_pkey PRIMARY KEY (token)
);

-- mt_fever_settings
CREATE TABLE IF NOT EXISTS mt_fever_settings (
    id integer NOT NULL,
    data jsonb NOT NULL,
    CONSTRAINT mt_fever_settings_pkey PRIMARY KEY (id)
);

