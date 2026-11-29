#!/usr/bin/env node
// Backs up the database to a compressed, restorable file OUTSIDE the repository.
//
//   npm run db:backup -w backend            (reads backend/.env)
//
// Covers the app's data (schema "public") and the sign-in accounts (Supabase "auth"), so a
// restore brings back both records and logins. The file holds patient data: it is written
// owner-only (chmod 600) into ~/clinicbase-backups (override with BACKUP_DIR). Keep it private.
// Restore (into an EMPTY database): pg_restore --no-owner --no-privileges -d "<url>" <file>
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("No DIRECT_URL or DATABASE_URL set (see backend/.env).");
  process.exit(1);
}

/** pg_dump must be at least the server's major version (Supabase: 17). */
function findPgDump() {
  if (process.env.PG_DUMP) return { bin: process.env.PG_DUMP, env: {} };
  const local = join(homedir(), ".local/opt/pgclient/usr/lib/postgresql/18/bin/pg_dump");
  if (existsSync(local)) {
    const libDir = join(homedir(), ".local/opt/pgclient/usr/lib/x86_64-linux-gnu");
    return { bin: local, env: { LD_LIBRARY_PATH: libDir } };
  }
  return { bin: "pg_dump", env: {} };
}

const dir = process.env.BACKUP_DIR || join(homedir(), "clinicbase-backups");
mkdirSync(dir, { recursive: true, mode: 0o700 });
chmodSync(dir, 0o700);

// Local time in the name (e.g. clinicbase-2026-11-30-0004.dump), so files sort by when they were made.
const now = new Date();
const pad = (n) => String(n).padStart(2, "0");
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
const file = join(dir, `clinicbase-${stamp}.dump`);
const { bin, env } = findPgDump();

console.log(`Backing up to ${file} …`);
const result = spawnSync(
  bin,
  [
    "--format=custom",
    "--no-owner",
    "--no-privileges",
    "--schema=public",
    "--schema=auth",
    "--file",
    file,
    "--dbname",
    url,
  ],
  { stdio: ["ignore", "inherit", "pipe"], env: { ...process.env, ...env } }
);

if (result.error || result.status !== 0) {
  // Never echo the connection string (it contains the password).
  const message = String(result.stderr || result.error || "").replaceAll(url, "[database url]");
  console.error(`Backup FAILED.\n${message.trim()}`);
  if (result.error?.code === "ENOENT") {
    console.error(
      "pg_dump not found: install postgresql-client (version 17 or newer) or set PG_DUMP."
    );
  }
  process.exit(1);
}

chmodSync(file, 0o600);
const sizeKb = Math.round(statSync(file).size / 1024);
console.log(
  `Backup complete: ${file} (${sizeKb} KB, readable only by you). Folder: ${dirname(file)}`
);
