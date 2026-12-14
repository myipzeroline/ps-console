// src/server/db/migrations.ts
/**
 * Schema this app owns. Append only. Times are epoch ms, money integer satang.
 * Staff ids are copied from `users.id` (see import-staff.ts), so `employees.id` is also the value
 * historical `actor_id` / `created_by` columns hold.
 *
 * The member tables (users, deposits, …) came with the database this site was cloned from
 * (scripts/clone-db.mjs). The pussy888 member site (../pussymobi) has no migrator of its own: the
 * tables it needs beyond those are created here (game_*, member_checkins, member_redemptions).
 */
import { LOBBY_SEED } from "./lobby-seed";

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

const T = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";

/** A string literal for seed rows written in SQL (fixed data from this repository, never input). */
const sqlText = (v: string) => `'${v.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;

/** The lobby's launch list as one INSERT (migration 16). */
function lobbySeed(): string {
  const now = Date.UTC(2026, 11, 11);
  const rows = LOBBY_SEED.map(
    (g) => `(${sqlText(g.name)}, ${sqlText(g.category)}, ${sqlText(g.image)}, ${sqlText(g.blurb)}, ${sqlText(JSON.stringify(g.i18n))}, ${g.hue}, ${g.sort}, 1, ${now}, ${now})`,
  );
  return `INSERT INTO lobby_games (name, category, image, blurb, i18n, hue, sort, active, created_at, updated_at) VALUES\n${rows.join(",\n")}`;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "employee schema",
    statements: [
      `CREATE TABLE IF NOT EXISTS employee_roles (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(60) NOT NULL,
        description VARCHAR(200) NOT NULL DEFAULT '',
        permissions TEXT NOT NULL,
        is_owner TINYINT(1) NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        UNIQUE KEY employee_roles_name (name)
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employees (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(40) NOT NULL,
        password_hash VARCHAR(200) NOT NULL,
        name VARCHAR(100) NOT NULL DEFAULT '',
        status ENUM('active','suspended') NOT NULL DEFAULT 'active',
        employee_role_id INT NULL,
        totp_secret VARCHAR(64) NULL,
        totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
        totp_last_step BIGINT NULL,
        must_change_password TINYINT(1) NOT NULL DEFAULT 0,
        note VARCHAR(255) NULL,
        created_at BIGINT NOT NULL,
        last_login_at BIGINT NULL,
        last_ip VARCHAR(45) NULL,
        UNIQUE KEY employees_username (username),
        CONSTRAINT employees_role_fk FOREIGN KEY (employee_role_id) REFERENCES employee_roles (id)
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employee_sessions (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        employee_id INT NOT NULL,
        created_at BIGINT NOT NULL,
        expires_at BIGINT NOT NULL,
        last_seen_at BIGINT NOT NULL,
        ip VARCHAR(45) NULL,
        user_agent VARCHAR(255) NULL,
        KEY employee_sessions_employee (employee_id),
        KEY employee_sessions_expires (expires_at),
        CONSTRAINT employee_sessions_fk FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE CASCADE
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employee_session_ends (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        employee_id INT NOT NULL,
        reason VARCHAR(20) NOT NULL,
        ended_at BIGINT NOT NULL,
        by_ip VARCHAR(45) NULL,
        KEY employee_session_ends_at (ended_at),
        KEY employee_session_ends_employee (employee_id)
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employee_login_challenges (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        employee_id INT NOT NULL,
        next_path VARCHAR(200) NOT NULL DEFAULT '/',
        attempts INT NOT NULL DEFAULT 0,
        expires_at BIGINT NOT NULL,
        KEY employee_login_challenges_expires (expires_at),
        CONSTRAINT employee_login_challenges_fk FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE CASCADE
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employee_login_attempts (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        identifier VARCHAR(100) NOT NULL,
        ip VARCHAR(45) NULL,
        at BIGINT NOT NULL,
        KEY employee_login_attempts_ident (identifier, at),
        KEY employee_login_attempts_ip (ip, at)
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employee_auth_log (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        employee_id INT NULL,
        identifier VARCHAR(100) NULL,
        event VARCHAR(30) NOT NULL,
        ip VARCHAR(45) NULL,
        user_agent VARCHAR(255) NULL,
        created_at BIGINT NOT NULL,
        KEY employee_auth_log_employee (employee_id, created_at),
        KEY employee_auth_log_created (created_at)
      ) ${T}`,
    ],
  },
  {
    version: 2,
    name: "employee avatar",
    statements: ["ALTER TABLE employees ADD COLUMN IF NOT EXISTS avatar VARCHAR(16) NULL"],
  },
  {
    // A deleted account keeps its row, so history still names who did what.
    version: 3,
    name: "employee deletion",
    statements: ["ALTER TABLE employees ADD COLUMN IF NOT EXISTS deleted_at BIGINT NULL"],
  },
  {
    // The linked LINE account: one row of state shared by the back office and the worker, and the
    // library's session (encrypted).
    version: 4,
    name: "line connection",
    statements: [
      `CREATE TABLE IF NOT EXISTS line_connection (
        id TINYINT NOT NULL PRIMARY KEY,
        wanted TINYINT(1) NOT NULL DEFAULT 0,
        status VARCHAR(16) NOT NULL DEFAULT 'disconnected',
        requested_at BIGINT NOT NULL DEFAULT 0,
        qr_url VARCHAR(1000) NULL,
        pincode VARCHAR(12) NULL,
        display_name VARCHAR(100) NULL,
        error VARCHAR(20) NULL,
        worker_seen_at BIGINT NULL
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS line_session (
        name VARCHAR(190) NOT NULL PRIMARY KEY,
        value MEDIUMTEXT NOT NULL
      ) ${T}`,
    ],
  },
  {
    // Friends of the linked account, who of them is recorded, and the messages received from those.
    version: 5,
    name: "line chats",
    statements: [
      `CREATE TABLE IF NOT EXISTS line_contacts (
        mid VARCHAR(40) NOT NULL PRIMARY KEY,
        name VARCHAR(100) NOT NULL DEFAULT '',
        friend TINYINT(1) NOT NULL DEFAULT 0,
        recorded TINYINT(1) NOT NULL DEFAULT 0,
        updated_at BIGINT NOT NULL
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS line_messages (
        message_id VARCHAR(32) NOT NULL PRIMARY KEY,
        mid VARCHAR(40) NOT NULL,
        type VARCHAR(16) NOT NULL,
        text TEXT NULL,
        sent_at BIGINT NOT NULL,
        unsent_at BIGINT NULL,
        created_at BIGINT NOT NULL,
        KEY line_messages_chat (mid, sent_at),
        KEY line_messages_sent (sent_at)
      ) ${T}`,
    ],
  },
  {
    // Only chosen people are kept (and, for their name, those whose messages are still stored).
    version: 6,
    name: "line contacts chosen only",
    statements: [
      "DELETE FROM line_contacts WHERE recorded = 0 AND NOT EXISTS (SELECT 1 FROM line_messages m WHERE m.mid = line_contacts.mid)",
      "ALTER TABLE line_contacts DROP COLUMN IF EXISTS friend",
    ],
  },
  {
    // The friend list is read from LINE only when the owner asks for it.
    version: 7,
    name: "line contacts on demand",
    statements: ["ALTER TABLE line_connection ADD COLUMN IF NOT EXISTS contacts_asked_at BIGINT NOT NULL DEFAULT 0"],
  },
  {
    // The message as received, as JSON, so nothing about it is lost to the columns above.
    version: 8,
    name: "line message json",
    statements: ["ALTER TABLE line_messages ADD COLUMN IF NOT EXISTS raw MEDIUMTEXT NULL AFTER text"],
  },
  {
    // Cards saved before their summary was shown.
    version: 9,
    name: "line card summaries",
    statements: [
      `UPDATE line_messages SET text = LEFT(JSON_VALUE(raw, '$.contentMetadata.ALT_TEXT'), 10000)
       WHERE type IN ('FLEX', 'RICH') AND text IS NULL AND raw IS NOT NULL`,
    ],
  },
  {
    // Was the lottery's payout holds; the lottery is gone, so it creates nothing. Kept so versions stay put.
    version: 10,
    name: "payout holds (removed with the lottery)",
    statements: [],
  },
  {
    // What each member was paid back for the net loss of a week; the key makes paying idempotent.
    version: 11,
    name: "weekly cashback",
    statements: [
      `CREATE TABLE IF NOT EXISTS cashback_weekly (
        user_id INT NOT NULL,
        week_key CHAR(10) NOT NULL,
        net_loss BIGINT NOT NULL,
        bp INT NOT NULL,
        amount BIGINT NOT NULL,
        created_at BIGINT NOT NULL,
        PRIMARY KEY (user_id, week_key),
        KEY cashback_weekly_week (week_key)
      ) ${T}`,
    ],
  },
  {
    // pussy888: one game account per member (the username and password they sign in to the pussy888
    // app with; the password encrypted with GAME_SECRET_KEY) and every credit transfer into or out of it.
    // A transfer row is written before the API is called, so an answer lost on the way is found again
    // by its order id (getOrder) instead of being guessed.
    version: 12,
    name: "pussy888 accounts and transfers",
    statements: [
      `CREATE TABLE IF NOT EXISTS game_accounts (
        user_id INT NOT NULL PRIMARY KEY,
        username VARCHAR(40) NOT NULL,
        password_enc VARCHAR(255) NULL,
        status ENUM('active','disabled') NOT NULL DEFAULT 'active',
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        UNIQUE KEY game_accounts_username (username),
        CONSTRAINT game_accounts_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS game_transfers (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        order_id VARCHAR(50) NOT NULL,
        user_id INT NOT NULL,
        username VARCHAR(40) NOT NULL,
        amount BIGINT NOT NULL,
        reason VARCHAR(20) NOT NULL,
        status ENUM('pending','done','failed','unknown','returned') NOT NULL DEFAULT 'pending',
        code INT NULL,
        message VARCHAR(255) NULL,
        game_balance BIGINT NULL,
        ref VARCHAR(40) NULL,
        actor_id INT NULL,
        checks INT NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        finished_at BIGINT NULL,
        UNIQUE KEY game_transfers_order (order_id),
        KEY game_transfers_user (user_id, id),
        KEY game_transfers_status (status, updated_at),
        KEY game_transfers_created (created_at)
      ) ${T}`,
    ],
  },
  {
    // What each member bet and what the house won on a Bangkok day, read from the pussy888 reports.
    // counted_bets: the part of `bets` already taken off the member's turnover requirement.
    // aff_paid_at: when the referral commission on that day's bets was paid (finished days only).
    version: 13,
    name: "game daily stats",
    statements: [
      `CREATE TABLE IF NOT EXISTS game_daily_stats (
        day_key CHAR(10) NOT NULL,
        user_id INT NOT NULL,
        bets BIGINT NOT NULL DEFAULT 0,
        house_win BIGINT NOT NULL DEFAULT 0,
        counted_bets BIGINT NOT NULL DEFAULT 0,
        aff_paid_at BIGINT NULL,
        synced_at BIGINT NOT NULL,
        PRIMARY KEY (day_key, user_id),
        KEY game_daily_stats_user (user_id, day_key),
        KEY game_daily_stats_aff (aff_paid_at, day_key)
      ) ${T}`,
    ],
  },
  {
    // Daily check-ins and point-shop redemptions (the member site writes them, this app reports them).
    version: 14,
    name: "member check-ins and redemptions",
    statements: [
      `CREATE TABLE IF NOT EXISTS member_checkins (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        day_key CHAR(10) NOT NULL,
        streak_day TINYINT NOT NULL,
        points INT NOT NULL,
        created_at BIGINT NOT NULL,
        UNIQUE KEY member_checkins_day (user_id, day_key),
        KEY member_checkins_created (created_at)
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS member_redemptions (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        item_id VARCHAR(16) NOT NULL,
        day_key CHAR(10) NOT NULL,
        points INT NOT NULL,
        credit BIGINT NOT NULL,
        created_at BIGINT NOT NULL,
        KEY member_redemptions_user (user_id, day_key),
        KEY member_redemptions_item (item_id, day_key),
        KEY member_redemptions_created (created_at)
      ) ${T}`,
    ],
  },
  {
    // VIP levels members reached: one row per member and level, written with the level-up bonus, so
    // a bonus is paid once whatever runs twice.
    version: 15,
    name: "member levels",
    statements: [
      `CREATE TABLE IF NOT EXISTS member_levels (
        user_id INT NOT NULL,
        level TINYINT NOT NULL,
        name VARCHAR(40) NOT NULL,
        bets BIGINT NOT NULL,
        bonus BIGINT NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL,
        PRIMARY KEY (user_id, level),
        KEY member_levels_created (created_at),
        CONSTRAINT member_levels_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ${T}`,
    ],
  },
  {
    // Pictures staff manage: the lobby's games (with covers) instead of a list in the member site's
    // code, a picture per promotion, and room for CDN addresses (domain/media-ref) where file names were.
    version: 16,
    name: "lobby games and pictures",
    statements: [
      "ALTER TABLE banners MODIFY image VARCHAR(255) NULL",
      "ALTER TABLE promotions ADD COLUMN IF NOT EXISTS image VARCHAR(255) NULL",
      `CREATE TABLE IF NOT EXISTS lobby_games (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(60) NOT NULL,
        category ENUM('hot','new','jackpot') NOT NULL,
        image VARCHAR(255) NOT NULL,
        blurb VARCHAR(200) NOT NULL DEFAULT '',
        i18n TEXT NULL,
        hue SMALLINT NOT NULL DEFAULT 30,
        sort INT NOT NULL DEFAULT 0,
        active TINYINT(1) NOT NULL DEFAULT 1,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        KEY lobby_games_list (category, sort)
      ) ${T}`,
      lobbySeed(),
    ],
  },
  {
    version: 17,
    name: "payment gateways",
    statements: [
      // Keys are sealed (src/server/payments/secret.ts); callback_token is the random part of our callback addresses.
      `CREATE TABLE IF NOT EXISTS payment_gateways (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        provider VARCHAR(30) NOT NULL,
        name VARCHAR(60) NOT NULL,
        mode ENUM('sandbox','live') NOT NULL,
        api_key TEXT NULL,
        api_secret TEXT NULL,
        callback_token VARCHAR(64) NOT NULL,
        testers VARCHAR(600) NULL,
        min_amount BIGINT NOT NULL DEFAULT 0,
        max_amount BIGINT NOT NULL DEFAULT 0,
        active TINYINT(1) NOT NULL DEFAULT 0,
        sort INT NOT NULL DEFAULT 0,
        checked_at BIGINT NULL,
        check_result VARCHAR(255) NULL,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        archived_at BIGINT NULL,
        UNIQUE KEY payment_gateways_token (callback_token),
        KEY payment_gateways_list (active, sort)
      ) ${T}`,
      // Callbacks as the member site received them (verified); the scheduler here acts on them. One row per transaction and status.
      `CREATE TABLE IF NOT EXISTS payment_events (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        gateway_id INT NOT NULL,
        kind ENUM('payin','payout') NOT NULL,
        txn_id VARCHAR(64) NOT NULL,
        status VARCHAR(30) NOT NULL,
        merchant_ref VARCHAR(80) NULL,
        body MEDIUMTEXT NOT NULL,
        request_id VARCHAR(100) NULL,
        received_at BIGINT NOT NULL,
        processed_at BIGINT NULL,
        result VARCHAR(255) NULL,
        UNIQUE KEY payment_events_once (gateway_id, kind, txn_id, status),
        KEY payment_events_todo (processed_at, id)
      ) ${T}`,
      `ALTER TABLE deposits
        ADD COLUMN IF NOT EXISTS method ENUM('bank','gateway') NOT NULL DEFAULT 'bank',
        ADD COLUMN IF NOT EXISTS gateway_id INT NULL,
        ADD COLUMN IF NOT EXISTS gateway_ref VARCHAR(80) NULL,
        ADD COLUMN IF NOT EXISTS gateway_txn_id VARCHAR(64) NULL,
        ADD COLUMN IF NOT EXISTS gateway_status VARCHAR(20) NULL,
        ADD COLUMN IF NOT EXISTS pay_url VARCHAR(2048) NULL,
        ADD COLUMN IF NOT EXISTS gateway_checked_at BIGINT NULL`,
      "ALTER TABLE deposits ADD UNIQUE KEY IF NOT EXISTS deposits_gateway_ref (gateway_ref)",
      "ALTER TABLE deposits ADD KEY IF NOT EXISTS deposits_gateway_txn (gateway_id, gateway_txn_id)",
      "ALTER TABLE deposits ADD KEY IF NOT EXISTS deposits_method (method, status)",
      "ALTER TABLE deposits ADD KEY IF NOT EXISTS deposits_gateway_check (method, gateway_checked_at)",
    ],
  },
  {
    version: 18,
    name: "payment gateway logos and payouts",
    statements: [
      // An uploaded logo (image reference); empty: the provider's built-in one.
      "ALTER TABLE payment_gateways ADD COLUMN IF NOT EXISTS logo VARCHAR(255) NULL",
      // How each withdrawal was paid: by a gateway payout (its reference, status, what it delivered) or by
      // staff by hand (their slip, the bank's reference, the address they approved from).
      `ALTER TABLE withdrawals
        ADD COLUMN IF NOT EXISTS payout_method ENUM('manual','gateway') NULL,
        ADD COLUMN IF NOT EXISTS payout_gateway_id INT NULL,
        ADD COLUMN IF NOT EXISTS payout_ref VARCHAR(80) NULL,
        ADD COLUMN IF NOT EXISTS payout_txn_id VARCHAR(64) NULL,
        ADD COLUMN IF NOT EXISTS payout_status VARCHAR(20) NULL,
        ADD COLUMN IF NOT EXISTS payout_by INT NULL,
        ADD COLUMN IF NOT EXISTS payout_at BIGINT NULL,
        ADD COLUMN IF NOT EXISTS payout_checked_at BIGINT NULL,
        ADD COLUMN IF NOT EXISTS payout_paid BIGINT NULL,
        ADD COLUMN IF NOT EXISTS payout_fee BIGINT NULL,
        ADD COLUMN IF NOT EXISTS slip VARCHAR(80) NULL,
        ADD COLUMN IF NOT EXISTS transfer_ref VARCHAR(64) NULL,
        ADD COLUMN IF NOT EXISTS reviewed_ip VARCHAR(45) NULL`,
      "ALTER TABLE withdrawals ADD UNIQUE KEY IF NOT EXISTS withdrawals_payout_ref (payout_ref)",
      "ALTER TABLE withdrawals ADD KEY IF NOT EXISTS withdrawals_payout (payout_status, payout_checked_at)",
    ],
  },
  {
    version: 19,
    name: "bank notices from LINE and Telegram notices",
    statements: [
      // The LINE account (a bank's official account) whose notifications report money coming into this bank
      // account, how to read them, and from when (messages before the binding are never read).
      `ALTER TABLE bank_accounts
        ADD COLUMN IF NOT EXISTS notify_source VARCHAR(10) NULL,
        ADD COLUMN IF NOT EXISTS notify_mid VARCHAR(40) NULL,
        ADD COLUMN IF NOT EXISTS notify_since BIGINT NULL`,
      "ALTER TABLE bank_accounts ADD KEY IF NOT EXISTS bank_accounts_notify (notify_mid)",
      // A bank deposit holds its amount on its account (match_slot = 1) while it can be paid and for a while
      // after, so MariaDB refuses a second deposit asking for the same amount there; notice_id is the bank
      // notice that paid it (each notice pays one deposit, each deposit is paid by one notice).
      `ALTER TABLE deposits
        ADD COLUMN IF NOT EXISTS match_slot TINYINT NULL,
        ADD COLUMN IF NOT EXISTS notice_id BIGINT NULL`,
      "ALTER TABLE deposits ADD UNIQUE KEY IF NOT EXISTS deposits_held_amount (bank_account_id, amount, match_slot)",
      "ALTER TABLE deposits ADD UNIQUE KEY IF NOT EXISTS deposits_notice (notice_id)",
      "ALTER TABLE deposits ADD KEY IF NOT EXISTS deposits_account_time (bank_account_id, created_at)",
      "ALTER TABLE deposits ADD KEY IF NOT EXISTS deposits_held (match_slot)",
      // Each LINE message from a bound bank account, read once: what it says, and what became of it.
      `CREATE TABLE IF NOT EXISTS bank_notices (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        line_message_id VARCHAR(32) NOT NULL,
        sender_mid VARCHAR(40) NOT NULL,
        source VARCHAR(10) NOT NULL,
        kind VARCHAR(12) NOT NULL,
        bank_account_id INT NULL,
        account_hint VARCHAR(30) NULL,
        amount BIGINT NULL,
        balance BIGINT NULL,
        bank_at BIGINT NULL,
        received_at BIGINT NOT NULL,
        from_name VARCHAR(120) NULL,
        from_account VARCHAR(30) NULL,
        from_bank VARCHAR(60) NULL,
        text TEXT NULL,
        fingerprint VARCHAR(100) NULL,
        status VARCHAR(10) NOT NULL,
        reason VARCHAR(30) NULL,
        deposit_id INT NULL,
        suggested_deposit_id INT NULL,
        matched_by VARCHAR(10) NULL,
        handled_by INT NULL,
        handled_at BIGINT NULL,
        handled_note VARCHAR(255) NULL,
        created_at BIGINT NOT NULL,
        UNIQUE KEY bank_notices_message (line_message_id),
        UNIQUE KEY bank_notices_fingerprint (fingerprint),
        UNIQUE KEY bank_notices_deposit (deposit_id),
        KEY bank_notices_status (status, id),
        KEY bank_notices_received (received_at)
      ) ${T}`,
      // Messages for the staff's Telegram chats, sent by the scheduler and tried again until they go (once per dedupe key).
      `CREATE TABLE IF NOT EXISTS telegram_outbox (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        chat VARCHAR(10) NOT NULL,
        dedupe VARCHAR(80) NOT NULL,
        text TEXT NOT NULL,
        status VARCHAR(8) NOT NULL DEFAULT 'pending',
        attempts INT NOT NULL DEFAULT 0,
        next_at BIGINT NOT NULL,
        sent_at BIGINT NULL,
        error VARCHAR(255) NULL,
        created_at BIGINT NOT NULL,
        UNIQUE KEY telegram_outbox_once (dedupe),
        KEY telegram_outbox_due (status, next_at)
      ) ${T}`,
    ],
  },
  {
    version: 20,
    name: "find a money movement by its reference",
    statements: [
      // Staff look a reference up (a pussy888 order, a gateway payin or payout, DP000123): an exact match, not a scan.
      "ALTER TABLE transactions ADD KEY IF NOT EXISTS tx_ref (ref)",
      // ...and see the pussy888 transfers a deposit or withdrawal made.
      "ALTER TABLE game_transfers ADD KEY IF NOT EXISTS game_transfers_ref (ref)",
      // A provider's own transaction number, without knowing which provider (deposits_gateway_txn needs it).
      "ALTER TABLE deposits ADD KEY IF NOT EXISTS deposits_txn (gateway_txn_id)",
    ],
  },
  {
    version: 21,
    name: "daily missions and the weekly tournament",
    statements: [
      // One row per mission a member claimed on a day: the unique key keeps a mission from paying twice.
      `CREATE TABLE IF NOT EXISTS member_missions (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        day_key CHAR(10) NOT NULL,
        mission_id VARCHAR(16) NOT NULL,
        points INT NOT NULL,
        created_at BIGINT NOT NULL,
        UNIQUE KEY member_missions_once (user_id, day_key, mission_id),
        KEY member_missions_created (created_at)
      ) ${T}`,
      // The tournament ranks a week of daily stats by member: read by day, never the whole table.
      "ALTER TABLE game_daily_stats ADD KEY IF NOT EXISTS game_daily_stats_day (day_key, user_id, bets)",
      // A week's places as staff settled them (the prizes as they were then), each paid or skipped once.
      `CREATE TABLE IF NOT EXISTS tournament_results (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        week_key CHAR(10) NOT NULL,
        place TINYINT NOT NULL,
        user_id INT NOT NULL,
        bets BIGINT NOT NULL,
        prize BIGINT NOT NULL,
        turnover_x INT NOT NULL,
        status ENUM('pending','paid','skipped') NOT NULL DEFAULT 'pending',
        note VARCHAR(255) NULL,
        settled_by INT NULL,
        decided_by INT NULL,
        decided_at BIGINT NULL,
        created_at BIGINT NOT NULL,
        UNIQUE KEY tournament_results_place (week_key, place),
        KEY tournament_results_status (status, week_key),
        KEY tournament_results_user (user_id)
      ) ${T}`,
    ],
  },
  {
    version: 22,
    name: "staff adjustments, deposits and withdrawals by time",
    statements: [
      // The overview lists the latest credit staff added or took by hand, and the adjustments report reads a
      // period of them: both by type and time, not a walk through every money movement.
      "ALTER TABLE transactions ADD KEY IF NOT EXISTS tx_type_time (type, created_at)",
      // The deposits and withdrawals lists read a period, newest first.
      "ALTER TABLE deposits ADD KEY IF NOT EXISTS deposits_created (created_at)",
      "ALTER TABLE withdrawals ADD KEY IF NOT EXISTS withdrawals_created (created_at)",
    ],
  },
  {
    version: 23,
    name: "promotions for members coming back",
    statements: [
      // A promotion only for members who haven't deposited in this many days (0: for everyone). The member's last
      // credited deposit is read by member (deposits by user and status), so no new index is needed.
      "ALTER TABLE promotions ADD COLUMN IF NOT EXISTS away_days INT NOT NULL DEFAULT 0",
    ],
  },
  {
    version: 24,
    name: "phone notifications",
    statements: [
      // Each device where a member turned notifications on (the member site writes these): the push service's
      // address for it and the keys to encrypt for it. ASCII, so the whole address fits in the unique key.
      `CREATE TABLE IF NOT EXISTS push_subscriptions (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        endpoint VARCHAR(700) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        p256dh VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        auth VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        locale VARCHAR(5) NOT NULL DEFAULT 'th',
        user_agent VARCHAR(255) NULL,
        failures INT NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        UNIQUE KEY push_subscriptions_endpoint (endpoint),
        KEY push_subscriptions_user (user_id)
      ) ${T}`,
      // A member's notification, queued with the money decision it tells of; the scheduler sends it.
      `CREATE TABLE IF NOT EXISTS push_outbox (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        kind VARCHAR(24) NOT NULL,
        dedupe VARCHAR(80) NOT NULL,
        vars VARCHAR(255) NOT NULL,
        status ENUM('pending','sent','failed') NOT NULL DEFAULT 'pending',
        attempts INT NOT NULL DEFAULT 0,
        next_at BIGINT NOT NULL,
        created_at BIGINT NOT NULL,
        sent_at BIGINT NULL,
        error VARCHAR(255) NULL,
        UNIQUE KEY push_outbox_dedupe (dedupe),
        KEY push_outbox_due (status, next_at)
      ) ${T}`,
      // What staff sent to everyone (or to members away a while), sent in batches by subscription id.
      `CREATE TABLE IF NOT EXISTS push_broadcasts (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        texts TEXT NOT NULL,
        link VARCHAR(64) NOT NULL,
        audience VARCHAR(20) NOT NULL,
        status ENUM('sending','done','cancelled') NOT NULL DEFAULT 'sending',
        cursor_id BIGINT NOT NULL DEFAULT 0,
        sent INT NOT NULL DEFAULT 0,
        failed INT NOT NULL DEFAULT 0,
        created_by INT NOT NULL,
        created_at BIGINT NOT NULL,
        finished_at BIGINT NULL,
        KEY push_broadcasts_status (status, id)
      ) ${T}`,
    ],
  },
  {
    version: 25,
    name: "when and by whom a member's details last changed",
    statements: [
      // Name, phone, bank account, status or password, changed by the member (by NULL) or by a staff member
      // (their employees.id): the member list and the member page show it.
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_updated_at BIGINT NULL",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_updated_by INT NULL",
      // The member page reads that member's edits from the audit log: by target, newest first.
      "ALTER TABLE audit_log ADD KEY IF NOT EXISTS audit_log_target (target, created_at)",
    ],
  },
];

/** Every table this app creates, children first (tests truncate and drop in this order). */
export const APP_TABLES = [
  "push_broadcasts",
  "push_outbox",
  "push_subscriptions",
  "tournament_results",
  "member_missions",
  "telegram_outbox",
  "bank_notices",
  "payment_events",
  "payment_gateways",
  "lobby_games",
  "member_levels",
  "member_redemptions",
  "member_checkins",
  "game_daily_stats",
  "game_transfers",
  "game_accounts",
  "cashback_weekly",
  "line_messages",
  "line_contacts",
  "line_session",
  "line_connection",
  "employee_auth_log",
  "employee_login_attempts",
  "employee_login_challenges",
  "employee_session_ends",
  "employee_sessions",
  "employees",
  "employee_roles",
  "schema_migrations_admin",
] as const;
