import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import {
  accessSync,
  constants as fsConstants,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createCompleteBackup, RUNNING_MARKER } from "./backup.mjs";
import { validPushEndpoint } from "./src/services/push-network.mjs";
import { catalogueMigration } from "./src/domain/agriculture/catalogue.mjs";
import { gardenMigration, today as agricultureDay } from "./src/domain/agriculture/garden.mjs";
import { batchVisible, cultivationMigration, harvestInput } from "./src/domain/agriculture/cultivation.mjs";
import { operationsMigration } from "./src/domain/agriculture/operations.mjs";
import { recipesMigration } from "./src/domain/recipes/repository.mjs";
import { recipesRoute } from "./src/domain/recipes/routes.mjs";
import { AgricultureError, key as agricultureKey } from "./src/domain/agriculture/validation.mjs";
import { agricultureRoute } from "./src/domain/agriculture/routes.mjs";
import {
  DEFAULT_NOTIFICATION_TIME,
  DEFAULT_NOTIFICATION_TIME_ZONE,
  generateVapidKeys,
  permanentPushFailure,
  sendWebPush,
  summaryBody,
  validDeliveryTime,
  validTimeZone,
  zonedDateAndTime,
} from "./src/services/push-notifications.mjs";

const moduleDir = dirname(fileURLToPath(import.meta.url));
const runtime = globalThis.process;
const env = runtime?.env ?? {};
const packageMetadata = JSON.parse(readFileSync(join(moduleDir, "package.json"), "utf8"));
const APP_VERSION = packageMetadata.version;

const SESSION_COOKIE = "parcos_session";
const SESSION_DAYS = 30;
const MAX_JSON_BYTES = 8 * 1024 * 1024;
const PHOTO_BYTES = 6 * 1024 * 1024;
const FEED_PHOTO_BYTES = 5 * 1024 * 1024;
const AVATAR_BYTES = 2 * 1024 * 1024;
const SUPPORTED_LOCALES = ["fr", "nl", "en"];
const DEFAULT_CONTENT_LOCALE = "fr";

const localizedEntities = {
  area: { table: "garden_areas", fields: ["name", "description", "location_hint"] },
  bed: { table: "beds", fields: ["section", "location_hint", "crop", "variety", "note", "harvest_note"] },
  event: { table: "events", fields: ["title", "description", "location", "accessibility_note", "preparation_note"] },
  bed_note: { table: "bed_notes", fields: ["body"] },
  activity: { table: "activities", fields: ["note"] },
  task: { table: "tasks", fields: ["title", "description"] },
  harvest: { table: "harvests", fields: ["quantity", "note"] },
  how_to: { table: "how_to_videos", fields: ["title", "note"] },
  bed_photo: { table: "bed_photos", fields: ["caption"] },
  harvest_photo: { table: "harvest_photos", fields: ["caption"] },
  agricultural_crop: { table: "agricultural_crop_text", fields: ["description"] },
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function now() {
  return new Date().toISOString();
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function passwordHash(password) {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

function passwordMatches(password, encoded) {
  try {
    const [scheme, saltText, hashText] = String(encoded).split("$");
    if (scheme !== "scrypt" || !saltText || !hashText) return false;
    const expected = Buffer.from(hashText, "base64url");
    const actual = scryptSync(password, Buffer.from(saltText, "base64url"), expected.length);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function cleanUsername(value) {
  const username = String(value ?? "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
    throw new HttpError(400, "Le nom d’utilisateur doit contenir 3 à 32 lettres, chiffres, points, tirets ou underscores.");
  }
  return username;
}

function cleanDisplayName(value) {
  const displayName = String(value ?? "").trim();
  if (displayName.length < 1 || displayName.length > 80) {
    throw new HttpError(400, "Le nom affiché doit contenir entre 1 et 80 caractères.");
  }
  return displayName;
}

function validatePassword(value) {
  const password = String(value ?? "");
  if (password.length < 12 || password.length > 200) {
    throw new HttpError(400, "Le mot de passe doit contenir au moins 12 caractères.");
  }
  return password;
}

function memberJson(row) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    preferredLocale: row.preferred_locale,
    bio: row.bio ?? "",
    avatarUrl: row.avatar_path ? `/media/${row.avatar_path}` : null,
    createdAt: row.created_at,
  };
}

function bedJson(row) {
  return {
    id: row.id,
    areaId: row.area_id,
    code: row.code,
    number: row.display_number,
    crop: row.crop,
    variety: row.variety,
    status: row.status,
    note: row.note,
    harvestNote: row.harvest_note,
    photoUrl: row.photo_path ? `/media/${row.photo_path}` : null,
    updatedAt: row.updated_at,
  };
}

function areaJson(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    codePrefix: row.code_prefix,
    description: row.description ?? "",
    locationHint: row.location_hint ?? "",
    membersCanAccess: Boolean(row.members_can_access),
    sortOrder: row.sort_order,
    bedCount: Number(row.bed_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function registrationJson(row) {
  if (!row?.registration_status) return null;
  return {
    status: row.registration_status,
    adults: row.registration_adults,
    teenagers: row.registration_teenagers,
    children: row.registration_children,
    youngChildren: row.registration_young_children,
    partySize: row.registration_adults + row.registration_teenagers + row.registration_children + row.registration_young_children,
  };
}

function attendeeJson(entry) {
  return {
    memberId: entry.member_id ?? null,
    memberName: entry.member_name,
    username: entry.username ?? null,
    avatarUrl: entry.avatar_path ? `/media/${entry.avatar_path}` : null,
    status: entry.status,
    adults: entry.adults,
    teenagers: entry.teenagers,
    children: entry.children,
    youngChildren: entry.young_children,
    partySize: entry.adults + entry.teenagers + entry.children + entry.young_children,
    public: Boolean(entry.is_public),
  };
}

function eventJson(row, attendees = null) {
  const attendeeCount = Number(row.attendee_count ?? 0);
  const activeAttendees = attendees?.filter((entry) => ["going", "attended"].includes(entry.status)) ?? [];
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    location: row.location,
    type: row.event_type,
    state: row.state,
    audience: row.audience,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    capacity: row.capacity,
    accessibilityNote: row.accessibility_note ?? "",
    preparationNote: row.preparation_note ?? "",
    attendeeCount,
    spotsRemaining: row.capacity === null ? null : Math.max(0, row.capacity - attendeeCount),
    creatorName: row.creator_name ?? null,
    registration: registrationJson(row),
    attendeeNames: activeAttendees.slice(0, 4).map((entry) => entry.memberName),
    attendeeOverflow: Math.max(0, activeAttendees.length - 4),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicEventJson(db, row, locale) {
  const event = localizedEventJson(db, row, null, locale);
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    location: event.location,
    type: event.type,
    state: event.state,
    audience: event.audience,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    capacity: event.capacity,
    accessibilityNote: event.accessibilityNote,
    preparationNote: event.preparationNote,
    attendeeCount: event.attendeeCount,
    spotsRemaining: event.spotsRemaining,
  };
}

function harvestJson(row) {
  return {
    id: row.id,
    bedId: row.bed_id,
    quantity: row.quantity ?? "",
    batchId: row.batch_id ?? null,
    amount: row.amount ?? null,
    unit: row.unit ?? null,
    harvestedOn: row.harvested_on ?? null,
    note: row.note ?? "",
    photoUrl: row.photo_path ? `/media/${row.photo_path}` : null,
    memberName: row.member_name ?? "Membre",
    createdAt: row.created_at,
  };
}

function bedNoteJson(row) {
  return {
    id: row.id,
    bedId: row.bed_id,
    type: row.note_type,
    body: row.body,
    memberName: row.member_name ?? "Ancienne note",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function activityJson(row) {
  return {
    id: row.id,
    bedId: row.bed_id,
    bedCode: row.bed_code ?? null,
    bedCrop: row.bed_crop ?? "",
    type: row.activity_type,
    note: row.note ?? "",
    memberName: row.member_name ?? "Membre",
    createdAt: row.created_at,
  };
}

function taskJson(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    status: row.status,
    priority: row.priority,
    dueAt: row.due_at ?? null,
    areaId: row.area_id ?? null,
    areaName: row.area_name ?? null,
    bedId: row.bed_id ?? null,
    bedCode: row.bed_code ?? null,
    eventId: row.event_id ?? null,
    eventTitle: row.event_title ?? null,
    locationLabel: row.bed_code ?? row.area_name ?? row.event_title ?? null,
    createdBy: row.created_by ? { id: row.created_by, name: row.creator_name ?? null } : null,
    claimedBy: row.claimed_by ? { id: row.claimed_by, name: row.claimed_by_name ?? null } : null,
    completedBy: row.completed_by ? { id: row.completed_by, name: row.completed_by_name ?? null } : null,
    sourceActivityId: row.source_activity_id ?? null,
    cultivationBatchId: row.cultivation_batch_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    claimedAt: row.claimed_at ?? null,
    completedAt: row.completed_at ?? null,
  };
}

function feedReplyJson(row, session) {
  return {
    id: row.id,
    postId: row.post_id,
    body: row.body,
    author: row.author_id ? {
      id: row.author_id,
      displayName: row.author_name ?? "Ancien membre",
      avatarUrl: row.author_avatar_path ? `/media/${row.author_avatar_path}` : null,
    } : null,
    canManage: row.author_id === session.member.id || ["coordinator", "admin"].includes(session.member.role),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function feedPostJson(db, row, session) {
  const replyCount = Number(db.prepare("select count(*) as count from feed_replies where post_id = ?").get(row.id).count);
  const replies = db.prepare(`select * from (
      select reply.*, member.display_name as author_name, member.avatar_path as author_avatar_path
      from feed_replies reply left join members member on member.id = reply.author_id
      where reply.post_id = ? order by reply.created_at desc, reply.id desc limit 50
    ) order by created_at, id`).all(row.id);
  return {
    id: row.id,
    type: row.post_type,
    body: row.body,
    imageUrl: row.image_path ? `/media/${row.image_path}` : null,
    author: row.author_id ? {
      id: row.author_id,
      displayName: row.author_name ?? "Ancien membre",
      avatarUrl: row.author_avatar_path ? `/media/${row.author_avatar_path}` : null,
    } : null,
    canManage: row.author_id === session.member.id || ["coordinator", "admin"].includes(session.member.role),
    replies: replies.map((reply) => feedReplyJson(reply, session)),
    replyCount,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function feedUnreadCount(db, session) {
  const lastReadAt = db.prepare("select last_read_at from feed_read_state where member_id = ?").get(session.member.id)?.last_read_at
    ?? "1970-01-01T00:00:00.000Z";
  return Number(db.prepare(`select count(*) as count from (
      select created_at, author_id from feed_posts
      union all
      select created_at, author_id from feed_replies
    ) where created_at > ? and (author_id is null or author_id != ?)`).get(lastReadAt, session.member.id).count);
}

function notificationPreferenceJson(db, memberId) {
  const row = db.prepare("select * from notification_preferences where member_id = ?").get(memberId);
  return {
    configured: Boolean(row),
    enabled: Boolean(row?.enabled),
    frequency: "daily",
    deliveryTime: row?.delivery_time ?? DEFAULT_NOTIFICATION_TIME,
    timeZone: row?.time_zone ?? DEFAULT_NOTIFICATION_TIME_ZONE,
    categories: {
      feedPosts: row ? Boolean(row.include_feed_posts) : true,
      feedReplies: row ? Boolean(row.include_feed_replies) : true,
    },
  };
}

function notificationPreferenceInput(body) {
  const deliveryTime = String(body.deliveryTime ?? "").trim();
  const timeZone = String(body.timeZone ?? "").trim();
  const feedPosts = body.categories?.feedPosts;
  const feedReplies = body.categories?.feedReplies;
  if (!validDeliveryTime(deliveryTime)) throw new HttpError(400, "Heure de notification invalide.");
  if (!validTimeZone(timeZone)) throw new HttpError(400, "Fuseau horaire invalide.");
  if (typeof feedPosts !== "boolean" || typeof feedReplies !== "boolean") {
    throw new HttpError(400, "Catégories de notification invalides.");
  }
  if (!feedPosts && !feedReplies) throw new HttpError(400, "Choisissez au moins une catégorie de notification.");
  return { deliveryTime, timeZone, feedPosts, feedReplies };
}

function pushSubscriptionInput(body) {
  const endpoint = String(body.endpoint ?? "").trim();
  if (!validPushEndpoint(endpoint)) {
    throw new HttpError(400, "Abonnement de notification invalide.");
  }
  const p256dh = String(body.keys?.p256dh ?? "").trim();
  const auth = String(body.keys?.auth ?? "").trim();
  if (![p256dh, auth].every((value) => /^[A-Za-z0-9_-]{16,256}$/.test(value))) {
    throw new HttpError(400, "Clés de notification invalides.");
  }
  const expirationTime = body.expirationTime == null ? null : Number(body.expirationTime);
  if (expirationTime !== null && (!Number.isSafeInteger(expirationTime) || expirationTime <= 0)) {
    throw new HttpError(400, "Expiration de notification invalide.");
  }
  return { endpoint, p256dh, auth, expirationTime };
}

function feedText(value, maximum, label) {
  const text = String(value ?? "").trim();
  if (!text || text.length > maximum) throw new HttpError(400, `${label} doit contenir entre 1 et ${maximum} caractères.`);
  return text;
}

function findFeedPost(db, postId) {
  const row = db.prepare(`select post.*, member.display_name as author_name, member.avatar_path as author_avatar_path
    from feed_posts post left join members member on member.id = post.author_id where post.id = ?`).get(postId);
  if (!row) throw new HttpError(404, "Publication introuvable.");
  return row;
}

function findFeedReply(db, replyId) {
  const row = db.prepare(`select reply.*, member.display_name as author_name, member.avatar_path as author_avatar_path
    from feed_replies reply left join members member on member.id = reply.author_id where reply.id = ?`).get(replyId);
  if (!row) throw new HttpError(404, "Réponse introuvable.");
  return row;
}

function requireFeedManager(row, session) {
  if (row.author_id !== session.member.id && !["coordinator", "admin"].includes(session.member.role)) {
    throw new HttpError(403, "Vous ne pouvez pas modifier cette publication.");
  }
}

function howToVideoJson(row) {
  return {
    id: row.id,
    bedId: row.bed_id,
    title: row.title,
    note: row.note ?? "",
    youtubeVideoId: row.youtube_video_id,
    embedUrl: `https://www.youtube-nocookie.com/embed/${row.youtube_video_id}`,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseCookies(header = "") {
  return Object.fromEntries(
    header.split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
      const index = part.indexOf("=");
      return index < 0
        ? [decodeURIComponent(part), ""]
        : [decodeURIComponent(part.slice(0, index)), decodeURIComponent(part.slice(index + 1))];
    }),
  );
}

function json(res, status, value, headers = {}) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(body);
}

function text(res, status, body, contentType, headers = {}) {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "private, no-store",
    ...headers,
  });
  res.end(body);
}

function securityHeaders(res) {
  res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; frame-src https://www.youtube-nocookie.com https://www.youtube.com; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(self), geolocation=(), microphone=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
}

async function readJson(req) {
  const contentType = String(req.headers["content-type"] ?? "").split(";")[0];
  if (contentType !== "application/json") throw new HttpError(415, "JSON requis.");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_JSON_BYTES) throw new HttpError(413, "Requête trop volumineuse.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new HttpError(400, "JSON invalide.");
  }
}

const schemaMigrations = [
  {
    version: 1,
    name: "first_class_tasks",
    up(db) {
      db.exec(`
        create table tasks (
          id integer primary key,
          title text not null,
          description text,
          status text not null default 'open'
            check (status in ('open', 'claimed', 'done', 'skipped', 'archived')),
          priority text not null default 'normal'
            check (priority in ('normal', 'urgent')),
          due_at text,
          area_id integer references garden_areas(id) on delete set null,
          bed_id integer references beds(id) on delete set null,
          event_id integer references events(id) on delete set null,
          created_by integer references members(id) on delete set null,
          claimed_by integer references members(id) on delete set null,
          completed_by integer references members(id) on delete set null,
          source_activity_id integer unique references activities(id) on delete set null,
          created_at text not null,
          updated_at text not null,
          claimed_at text,
          completed_at text,
          check ((area_id is not null) + (bed_id is not null) + (event_id is not null) <= 1)
        );
        create index tasks_status_priority_idx on tasks(status, priority, due_at, created_at);
        create index tasks_claimed_by_idx on tasks(claimed_by, status, updated_at);
        create index tasks_area_idx on tasks(area_id, status);
        create index tasks_bed_idx on tasks(bed_id, status);
        create index tasks_event_idx on tasks(event_id, status);
      `);
    },
  },
  {
    version: 2,
    name: "garden_feed",
    up(db) {
      db.exec(`
        create table feed_posts (
          id integer primary key,
          post_type text not null default 'update'
            check (post_type in ('update', 'question', 'announcement')),
          body text not null check (length(trim(body)) between 1 and 4000),
          image_path text unique,
          image_content_type text,
          author_id integer references members(id) on delete set null,
          created_at text not null,
          updated_at text not null,
          check ((image_path is null) = (image_content_type is null)),
          check (image_path is null or (image_path like 'feed-%' and instr(image_path, '/') = 0 and instr(image_path, char(92)) = 0))
        );
        create index feed_posts_created_idx on feed_posts(created_at desc, id desc);

        create table feed_replies (
          id integer primary key,
          post_id integer not null references feed_posts(id) on delete cascade,
          body text not null check (length(trim(body)) between 1 and 2000),
          author_id integer references members(id) on delete set null,
          created_at text not null,
          updated_at text not null
        );
        create index feed_replies_post_created_idx on feed_replies(post_id, created_at, id);
      `);
    },
  },
  {
    version: 3,
    name: "feed_read_state",
    up(db) {
      db.exec(`
        create table feed_read_state (
          member_id integer primary key references members(id) on delete cascade,
          last_read_at text not null,
          updated_at text not null
        );
      `);
    },
  },
  {
    version: 4,
    name: "daily_push_notifications",
    up(db) {
      db.exec(`
        create table notification_preferences (
          member_id integer primary key references members(id) on delete cascade,
          enabled integer not null default 0 check (enabled in (0, 1)),
          frequency text not null default 'daily' check (frequency = 'daily'),
          delivery_time text not null default '18:00' check (length(delivery_time) = 5),
          time_zone text not null default 'Europe/Brussels',
          include_feed_posts integer not null default 1 check (include_feed_posts in (0, 1)),
          include_feed_replies integer not null default 1 check (include_feed_replies in (0, 1)),
          last_digest_at text not null,
          last_digest_date text,
          created_at text not null,
          updated_at text not null,
          check (include_feed_posts = 1 or include_feed_replies = 1)
        );

        create table push_subscriptions (
          id integer primary key,
          member_id integer not null references members(id) on delete cascade,
          endpoint text not null unique,
          p256dh text not null,
          auth text not null,
          expiration_time integer,
          created_at text not null,
          updated_at text not null
        );
        create index push_subscriptions_member_idx on push_subscriptions(member_id);
      `);
    },
  },
];

schemaMigrations.push(catalogueMigration, gardenMigration, cultivationMigration, operationsMigration, recipesMigration);

function applySchemaMigrations(db) {
  db.exec(`create table if not exists schema_migrations (
    version integer primary key,
    name text not null unique,
    applied_at text not null
  )`);
  const applied = new Map(db.prepare("select version, name from schema_migrations order by version").all()
    .map((migration) => [migration.version, migration.name]));
  const latestKnown = schemaMigrations.at(-1)?.version ?? 0;
  const latestApplied = Math.max(0, ...applied.keys());
  if (latestApplied > latestKnown) {
    throw new Error(`Database schema version ${latestApplied} is newer than this ParcOS release (${latestKnown}).`);
  }
  for (const migration of schemaMigrations) {
    const appliedName = applied.get(migration.version);
    if (appliedName && appliedName !== migration.name) {
      throw new Error(`Database migration ${migration.version} does not match this ParcOS release.`);
    }
    if (appliedName) continue;
    db.exec("begin immediate");
    try {
      migration.up(db);
      db.prepare("insert into schema_migrations (version, name, applied_at) values (?, ?, ?)")
        .run(migration.version, migration.name, now());
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }
}

function createSchema(db) {
  db.exec(`
    pragma foreign_keys = on;
    pragma journal_mode = wal;
    pragma busy_timeout = 5000;

    create table if not exists members (
      id integer primary key,
      username text not null unique collate nocase,
      display_name text not null,
      password_hash text not null,
      role text not null check (role in ('member', 'coordinator', 'admin')),
      preferred_locale text not null default 'fr' check (preferred_locale in ('fr', 'nl', 'en')),
      bio text,
      avatar_path text,
      created_at text not null,
      updated_at text not null
    );

    create table if not exists sessions (
      token_hash text primary key,
      member_id integer not null references members(id) on delete cascade,
      csrf_token text not null,
      expires_at text not null,
      created_at text not null
    );
    create index if not exists sessions_member_idx on sessions(member_id);

    create table if not exists invites (
      id integer primary key,
      token_hash text not null unique,
      role text not null check (role in ('member', 'coordinator')),
      created_by integer not null references members(id),
      expires_at text not null,
      used_at text,
      used_by integer references members(id),
      created_at text not null
    );

    create table if not exists access_resets (
      id integer primary key,
      token_hash text not null unique,
      member_id integer not null references members(id) on delete cascade,
      created_by integer not null references members(id),
      expires_at text not null,
      used_at text,
      created_at text not null
    );

    create table if not exists garden_areas (
      id integer primary key,
      name text not null unique collate nocase,
      slug text not null unique,
      code_prefix text not null unique collate nocase,
      description text,
      location_hint text,
      members_can_access integer not null default 1 check (members_can_access in (0, 1)),
      sort_order integer not null,
      created_at text not null,
      updated_at text not null
    );

    create table if not exists beds (
      id integer primary key,
      area_id integer references garden_areas(id) on delete restrict,
      code text not null unique,
      display_number integer not null,
      garden text not null,
      section text not null,
      location_hint text,
      sort_order integer not null,
      crop text,
      variety text,
      status text not null check (status in ('unknown', 'ready', 'growing', 'harvest', 'clear', 'winter')),
      note text,
      harvest_note text,
      updated_at text not null,
      unique(garden, display_number)
    );

    create table if not exists bed_photos (
      id integer primary key,
      bed_id integer not null references beds(id) on delete cascade,
      path text not null unique,
      content_type text not null,
      caption text,
      uploaded_by integer references members(id) on delete set null,
      is_cover integer not null default 0,
      created_at text not null
    );
    create index if not exists bed_photos_bed_idx on bed_photos(bed_id, is_cover, created_at desc);

    create table if not exists bed_notes (
      id integer primary key,
      bed_id integer not null references beds(id) on delete cascade,
      member_id integer references members(id) on delete set null,
      note_type text not null check (note_type in ('garden', 'harvest')),
      body text not null,
      created_at text not null,
      updated_at text not null
    );
    create index if not exists bed_notes_bed_idx on bed_notes(bed_id, created_at desc);

    create table if not exists harvests (
      id integer primary key,
      bed_id integer not null references beds(id) on delete cascade,
      member_id integer references members(id) on delete set null,
      quantity text,
      note text,
      created_at text not null,
      updated_at text not null
    );
    create index if not exists harvests_bed_idx on harvests(bed_id, created_at desc);

    create table if not exists harvest_photos (
      id integer primary key,
      harvest_id integer not null references harvests(id) on delete cascade,
      path text not null unique,
      content_type text not null,
      caption text,
      uploaded_by integer references members(id) on delete set null,
      created_at text not null
    );
    create index if not exists harvest_photos_harvest_idx on harvest_photos(harvest_id, created_at desc);

    create table if not exists how_to_videos (
      id integer primary key,
      bed_id integer not null references beds(id) on delete cascade,
      title text not null,
      youtube_video_id text not null,
      source_url text not null,
      note text,
      created_by integer references members(id) on delete set null,
      created_at text not null,
      updated_at text not null,
      unique(bed_id, youtube_video_id)
    );
    create index if not exists how_to_videos_bed_idx on how_to_videos(bed_id, created_at desc);

    create table if not exists activities (
      id integer primary key,
      bed_id integer references beds(id) on delete set null,
      member_id integer references members(id) on delete set null,
      activity_type text not null,
      note text,
      before_json text,
      after_json text,
      created_at text not null
    );
    create index if not exists activities_bed_idx on activities(bed_id, created_at desc);

    create table if not exists events (
      id integer primary key,
      title text not null,
      description text,
      location text not null,
      event_type text not null check (event_type in ('work', 'workshop', 'community', 'school', 'planning', 'milestone')),
      state text not null default 'published' check (state in ('draft', 'published', 'cancelled', 'completed')),
      audience text not null default 'members' check (audience in ('members', 'coordinators', 'public')),
      starts_at text not null,
      ends_at text not null,
      capacity integer check (capacity is null or capacity > 0),
      accessibility_note text,
      preparation_note text,
      created_by integer references members(id) on delete set null,
      created_at text not null,
      updated_at text not null
    );
    create index if not exists events_starts_idx on events(starts_at, state);

    create table if not exists event_registrations (
      id integer primary key,
      event_id integer not null references events(id) on delete cascade,
      member_id integer not null references members(id) on delete cascade,
      adults integer not null default 1 check (adults >= 0),
      teenagers integer not null default 0 check (teenagers >= 0),
      children integer not null default 0 check (children >= 0),
      young_children integer not null default 0 check (young_children >= 0),
      status text not null check (status in ('going', 'waitlisted', 'cancelled', 'attended', 'no_show')),
      created_at text not null,
      updated_at text not null,
      unique(event_id, member_id)
    );
    create index if not exists event_registrations_event_idx on event_registrations(event_id, status, updated_at);

    create table if not exists public_event_registrations (
      id integer primary key,
      event_id integer not null references events(id) on delete cascade,
      guest_name text not null,
      guest_contact text,
      adults integer not null default 1 check (adults >= 0),
      teenagers integer not null default 0 check (teenagers >= 0),
      children integer not null default 0 check (children >= 0),
      young_children integer not null default 0 check (young_children >= 0),
      status text not null check (status in ('going', 'waitlisted', 'cancelled', 'attended', 'no_show')),
      created_at text not null,
      updated_at text not null
    );
    create index if not exists public_event_registrations_event_idx on public_event_registrations(event_id, status, updated_at);

    create table if not exists app_meta (
      key text primary key,
      value text not null,
      updated_at text not null
    );

    create table if not exists localized_content (
      entity_type text not null,
      entity_id integer not null,
      field text not null,
      source_locale text not null check (source_locale in ('fr', 'nl', 'en')),
      source_revision integer not null default 1 check (source_revision > 0),
      created_at text not null,
      updated_at text not null,
      primary key (entity_type, entity_id, field)
    );
    create index if not exists localized_content_pending_idx
      on localized_content(source_locale, entity_type, entity_id);

    create table if not exists content_translations (
      entity_type text not null,
      entity_id integer not null,
      field text not null,
      locale text not null check (locale in ('fr', 'nl', 'en')),
      value text not null,
      source_revision integer not null check (source_revision > 0),
      created_at text not null,
      updated_at text not null,
      primary key (entity_type, entity_id, field, locale),
      foreign key (entity_type, entity_id, field)
        references localized_content(entity_type, entity_id, field) on delete cascade
    );
    create index if not exists content_translations_revision_idx
      on content_translations(entity_type, entity_id, field, source_revision);
  `);

  const bedColumns = db.prepare("pragma table_info(beds)").all();
  if (!bedColumns.some((column) => column.name === "area_id")) {
    db.exec("alter table beds add column area_id integer references garden_areas(id) on delete restrict");
  }
  db.exec("create index if not exists beds_area_idx on beds(area_id, display_number)");

  const memberColumns = db.prepare("pragma table_info(members)").all();
  if (!memberColumns.some((column) => column.name === "avatar_path")) {
    db.exec("alter table members add column avatar_path text");
  }

  const eventsSql = db.prepare("select sql from sqlite_master where type = 'table' and name = 'events'").get()?.sql ?? "";
  if (eventsSql && !eventsSql.includes("'public'")) {
    db.exec(`
      pragma foreign_keys = off;
      pragma legacy_alter_table = on;
      alter table events rename to events_legacy_public_migration;
      create table events (
        id integer primary key,
        title text not null,
        description text,
        location text not null,
        event_type text not null check (event_type in ('work', 'workshop', 'community', 'school', 'planning', 'milestone')),
        state text not null default 'published' check (state in ('draft', 'published', 'cancelled', 'completed')),
        audience text not null default 'members' check (audience in ('members', 'coordinators', 'public')),
        starts_at text not null,
        ends_at text not null,
        capacity integer check (capacity is null or capacity > 0),
        accessibility_note text,
        preparation_note text,
        created_by integer references members(id) on delete set null,
        created_at text not null,
        updated_at text not null
      );
      insert into events select * from events_legacy_public_migration;
      drop table events_legacy_public_migration;
      pragma legacy_alter_table = off;
      pragma foreign_keys = on;
    `);
  }
  db.exec("create index if not exists events_starts_idx on events(starts_at, state)");
  applySchemaMigrations(db);
}

function localeValue(value, fallback = DEFAULT_CONTENT_LOCALE) {
  const locale = String(value ?? "").trim().toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_LOCALES.includes(locale) ? locale : fallback;
}

function localeText(locale, fr, nl, en) {
  return { fr, nl, en }[localeValue(locale)] ?? fr;
}

function requestLocale(req, url) {
  return localeValue(req.headers["x-parcos-locale"] ?? url.searchParams.get("lang") ?? req.headers["accept-language"]);
}

function cleanLocalizedValue(value) {
  return value === null || value === undefined ? null : String(value);
}

function registerLocalizedEntity(db, entityType, entityId, values, sourceLocale, timestamp = now()) {
  const config = localizedEntities[entityType];
  if (!config) throw new Error(`Unknown localized entity type: ${entityType}`);
  const locale = localeValue(sourceLocale);
  const insert = db.prepare(`insert into localized_content
    (entity_type, entity_id, field, source_locale, source_revision, created_at, updated_at)
    values (?, ?, ?, ?, 1, ?, ?) on conflict(entity_type, entity_id, field) do nothing`);
  for (const field of config.fields) {
    const value = cleanLocalizedValue(values[field]);
    if (value !== null && value.trim()) insert.run(entityType, entityId, field, locale, timestamp, timestamp);
  }
}

function backfillLocalizedContent(db) {
  const timestamp = now();
  db.exec("begin immediate");
  try {
    const crops = db.prepare(`select c.data from agricultural_crops c
      left join agricultural_crop_text t on t.crop_id = c.id where t.id is null`).all();
    for (const { data } of crops) saveCropText(db, JSON.parse(data), null, DEFAULT_CONTENT_LOCALE, timestamp);
    for (const [entityType, config] of Object.entries(localizedEntities)) {
      const rows = db.prepare(`select id, ${config.fields.join(", ")} from ${config.table}`).all();
      for (const row of rows) registerLocalizedEntity(db, entityType, row.id, row, DEFAULT_CONTENT_LOCALE, timestamp);
    }
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

function localizedRow(db, entityType, row, locale) {
  if (!row) return row;
  const config = localizedEntities[entityType];
  if (!config) return row;
  const targetLocale = localeValue(locale);
  const result = { ...row };
  const metadata = db.prepare(`select field, source_locale, source_revision from localized_content
    where entity_type = ? and entity_id = ?`).all(entityType, row.id);
  const translations = db.prepare(`select field, value, source_revision from content_translations
    where entity_type = ? and entity_id = ? and locale = ?`).all(entityType, row.id, targetLocale);
  const translatedByField = new Map(translations.map((item) => [item.field, item]));
  for (const item of metadata) {
    if (item.source_locale === targetLocale) continue;
    const translation = translatedByField.get(item.field);
    if (translation?.source_revision === item.source_revision) result[item.field] = translation.value;
  }
  return result;
}

function localizedUpdateValues(db, entityType, entityId, baseRow, submitted, locale, timestamp = now()) {
  const config = localizedEntities[entityType];
  if (!config) throw new Error(`Unknown localized entity type: ${entityType}`);
  const targetLocale = localeValue(locale);
  registerLocalizedEntity(db, entityType, entityId, baseRow, DEFAULT_CONTENT_LOCALE, timestamp);
  const canonical = {};
  const selectMeta = db.prepare(`select source_locale, source_revision from localized_content
    where entity_type = ? and entity_id = ? and field = ?`);
  const updateSource = db.prepare(`update localized_content set source_revision = source_revision + 1, updated_at = ?
    where entity_type = ? and entity_id = ? and field = ?`);
  const upsertTranslation = db.prepare(`insert into content_translations
    (entity_type, entity_id, field, locale, value, source_revision, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
    on conflict(entity_type, entity_id, field, locale) do update set
      value = excluded.value, source_revision = excluded.source_revision, updated_at = excluded.updated_at`);

  for (const field of config.fields) {
    if (!(field in submitted)) continue;
    const nextValue = cleanLocalizedValue(submitted[field]);
    const baseValue = cleanLocalizedValue(baseRow[field]);
    const meta = selectMeta.get(entityType, entityId, field);
    if (!meta) {
      canonical[field] = nextValue;
      if (nextValue !== null && nextValue.trim()) registerLocalizedEntity(db, entityType, entityId, { [field]: nextValue }, targetLocale, timestamp);
      continue;
    }
    if (meta.source_locale === targetLocale) {
      canonical[field] = nextValue;
      if (nextValue !== baseValue) updateSource.run(timestamp, entityType, entityId, field);
      continue;
    }
    canonical[field] = baseValue;
    const existing = db.prepare(`select value, source_revision from content_translations
      where entity_type = ? and entity_id = ? and field = ? and locale = ?`).get(entityType, entityId, field, targetLocale);
    if (existing || nextValue !== baseValue) {
      upsertTranslation.run(entityType, entityId, field, targetLocale, nextValue ?? "", meta.source_revision, timestamp, timestamp);
    }
  }
  return canonical;
}

function saveCropText(db, record, before, locale, timestamp = now()) {
  const type = "agricultural_crop";
  let row = db.prepare(`select t.*, c.source_locale from agricultural_crop_text t
    join localized_content c on c.entity_type = ? and c.entity_id = t.id and c.field = 'description'
    where t.crop_id = ?`).get(type, record.id);
  const previous = row && before ? localizedCrop(db, before) : before;
  const sourceLocale = [row?.source_locale, locale, ...SUPPORTED_LOCALES].find((item) => record.description[item])
    ?? row?.source_locale;
  if (!sourceLocale) return;
  const description = record.description[sourceLocale];
  const sourceChanged = row && (description !== row.description || sourceLocale !== row.source_locale);
  if (sourceChanged) {
    db.prepare("update agricultural_crop_text set description = ? where id = ?").run(description, row.id);
    db.prepare(`update localized_content set source_locale = ?, source_revision = source_revision + 1, updated_at = ?
      where entity_type = ? and entity_id = ? and field = 'description'`).run(sourceLocale, timestamp, type, row.id);
    row = { ...row, description, source_locale: sourceLocale };
  }
  if (!row) {
    const result = db.prepare("insert into agricultural_crop_text (crop_id, description) values (?, ?)").run(record.id, description);
    row = { id: Number(result.lastInsertRowid), description };
    registerLocalizedEntity(db, type, row.id, row, sourceLocale, timestamp);
  }
  for (const target of SUPPORTED_LOCALES) {
    if (target === sourceLocale) continue;
    const translated = record.description[target];
    if (sourceChanged && translated === previous?.description[target]) continue;
    if (translated) {
      db.prepare(`insert into content_translations (entity_type, entity_id, field, locale, value, source_revision, created_at, updated_at)
        select entity_type, entity_id, field, ?, ?, source_revision, ?, ? from localized_content
        where entity_type = ? and entity_id = ? and field = 'description'
        on conflict(entity_type, entity_id, field, locale) do update set
          value = excluded.value, source_revision = excluded.source_revision, updated_at = excluded.updated_at`)
        .run(target, translated, timestamp, timestamp, type, row.id);
    } else if (previous?.description[target]) {
      db.prepare(`delete from content_translations
        where entity_type = ? and entity_id = ? and field = 'description' and locale = ?`).run(type, row.id, target);
    }
  }
}

function localizedCrop(db, crop) {
  const row = db.prepare(`select t.*, c.source_locale, c.source_revision from agricultural_crop_text t
    join localized_content c on c.entity_type = 'agricultural_crop' and c.entity_id = t.id and c.field = 'description'
    where t.crop_id = ?`).get(crop.id);
  if (!row) return crop;
  const translations = db.prepare(`select locale, value from content_translations
    where entity_type = 'agricultural_crop' and entity_id = ? and field = 'description' and source_revision = ?`).all(row.id, row.source_revision);
  const pairs = new Map(translations.map(({ locale, value }) => [locale, value]));
  return { ...crop, description: Object.fromEntries(SUPPORTED_LOCALES.map((locale) =>
    [locale, locale === row.source_locale ? row.description : pairs.get(locale) || null])) };
}

function pendingTranslationExport(db) {
  const exportedAt = now();
  const items = [];
  const fields = db.prepare(`select * from localized_content order by entity_type, entity_id, field`).all();
  const sourceValue = new Map();
  for (const [entityType, config] of Object.entries(localizedEntities)) {
    const rows = db.prepare(`select id, ${config.fields.join(", ")} from ${config.table}`).all();
    for (const row of rows) for (const field of config.fields) sourceValue.set(`${entityType}:${row.id}:${field}`, row[field]);
  }
  const findTranslation = db.prepare(`select value, source_revision from content_translations
    where entity_type = ? and entity_id = ? and field = ? and locale = ?`);
  for (const field of fields) {
    for (const targetLocale of SUPPORTED_LOCALES) {
      if (targetLocale === field.source_locale) continue;
      const translation = findTranslation.get(field.entity_type, field.entity_id, field.field, targetLocale);
      if (translation?.source_revision === field.source_revision) continue;
      items.push({
        entityType: field.entity_type,
        entityId: field.entity_id,
        field: field.field,
        sourceLocale: field.source_locale,
        targetLocale,
        sourceRevision: field.source_revision,
        sourceText: sourceValue.get(`${field.entity_type}:${field.entity_id}:${field.field}`) ?? "",
        translation: translation?.value ?? "",
        status: translation ? "stale" : "missing",
      });
    }
  }
  const payload = { format: "parcos-translations-v1", exportedAt, items };
  payload.exportId = sha256(JSON.stringify(payload));
  return payload;
}

function importTranslations(db, payload) {
  if (payload?.format !== "parcos-translations-v1" || !Array.isArray(payload.items)) {
    throw new HttpError(400, "Fichier de traduction parcOS invalide.");
  }
  if (payload.items.length > 10000) throw new HttpError(400, "Le fichier contient trop de traductions.");
  const timestamp = now();
  const result = { imported: 0, empty: 0, stale: 0, invalid: 0 };
  const selectMeta = db.prepare(`select source_locale, source_revision from localized_content
    where entity_type = ? and entity_id = ? and field = ?`);
  const upsert = db.prepare(`insert into content_translations
    (entity_type, entity_id, field, locale, value, source_revision, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?)
    on conflict(entity_type, entity_id, field, locale) do update set
      value = excluded.value, source_revision = excluded.source_revision, updated_at = excluded.updated_at`);
  db.exec("begin immediate");
  try {
    for (const item of payload.items) {
      const translation = String(item?.translation ?? "").trim();
      if (!translation) { result.empty += 1; continue; }
      if (item.entityType === "agricultural_crop" && translation.length > 2000) { result.invalid += 1; continue; }
      const targetLocale = localeValue(item.targetLocale, "");
      const meta = selectMeta.get(String(item.entityType ?? ""), Number(item.entityId), String(item.field ?? ""));
      if (!meta || !targetLocale || targetLocale === meta.source_locale) { result.invalid += 1; continue; }
      if (Number(item.sourceRevision) !== meta.source_revision || String(item.sourceLocale) !== meta.source_locale) {
        result.stale += 1;
        continue;
      }
      upsert.run(item.entityType, Number(item.entityId), item.field, targetLocale, translation, meta.source_revision, timestamp, timestamp);
      result.imported += 1;
    }
    db.exec("commit");
    return result;
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

function localizedAreaJson(db, row, locale) { return areaJson(localizedRow(db, "area", row, locale)); }
function localizedBedJson(db, row, locale) {
  const localized = localizedRow(db, "bed", row, locale);
  if (localized.area_id) {
    const area = db.prepare("select id, name from garden_areas where id = ?").get(localized.area_id);
    if (area) localized.garden = localizedRow(db, "area", area, locale).name;
  }
  return bedJson(localized);
}
function localizedEventJson(db, row, attendees, locale) { return eventJson(localizedRow(db, "event", row, locale), attendees); }
function localizedActivityJson(db, row, locale) {
  const localized = localizedRow(db, "activity", row, locale);
  if (localized.bed_id && localized.bed_crop) {
    const bed = localizedRow(db, "bed", { id: localized.bed_id, crop: localized.bed_crop }, locale);
    localized.bed_crop = bed.crop;
  }
  return activityJson(localized);
}
function localizedTaskJson(db, row, locale) {
  const localized = localizedRow(db, "task", row, locale);
  if (localized.area_id && localized.area_name) {
    localized.area_name = localizedRow(db, "area", { id: localized.area_id, name: localized.area_name }, locale).name;
  }
  if (localized.event_id && localized.event_title) {
    localized.event_title = localizedRow(db, "event", { id: localized.event_id, title: localized.event_title }, locale).title;
  }
  return taskJson(localized);
}
function localizedBedNoteJson(db, row, locale) { return bedNoteJson(localizedRow(db, "bed_note", row, locale)); }
function localizedHarvestJson(db, row, locale) { return harvestJson(localizedRow(db, "harvest", row, locale)); }
function selectHarvests(db, { bedId = null, batchId = null }, locale, session) {
  const manage = ["coordinator", "admin"].includes(session.member.role);
  const rows = db.prepare(`select h.*, hp.path as photo_path, m.display_name as member_name,
      measure.batch_id, measure.quantity as amount, measure.unit, measure.harvested_on
    from harvests h
    left join harvest_photos hp on hp.harvest_id = h.id
    left join members m on m.id = h.member_id
    left join harvest_measurements measure on measure.harvest_id = h.id
    where ${bedId !== null ? "h.bed_id = ?" : "measure.batch_id = ?"}
    order by coalesce(measure.harvested_on, substr(h.created_at, 1, 10)) desc, h.id desc
    ${batchId === null ? "limit 30" : ""}`).all(bedId ?? batchId);
  return rows.map((row) => localizedHarvestJson(db,
    row.batch_id && !batchVisible(db, row.batch_id, manage) ? { ...row, batch_id: null } : row, locale));
}
function localizedHowToJson(db, row, locale) { return howToVideoJson(localizedRow(db, "how_to", row, locale)); }

const seedBeds = [
  [1, "Tomates", "Noire de Crimée", "growing"],
  [2, "Courgettes", "Verte de Milan", "harvest"],
  [3, null, null, "ready"],
  [4, "Haricots", "Neckarkönigin", "growing"],
  [5, "Fraises", "Mara des bois", "harvest"],
  [6, "Carottes", "Nantaise", "growing"],
  [7, "Laitues", "Reine de Mai", "harvest"],
  [8, "Fleurs", "Cosmos & zinnias", "growing"],
  [9, "Framboisiers", "Zone permanente", "growing"],
  [10, "Pommes de terre", "Charlotte", "clear"],
  [11, "Pois", "Merveille de Kelvedon", "growing"],
  [12, null, null, "ready"],
  [13, "Chou kale", "Nero di Toscana", "harvest"],
  [14, "Blettes", "Bright Lights", "growing"],
  [15, "Oignons", "Sturon", "growing"],
  [16, "Engrais vert", "Phacélie", "winter"],
  [17, "Betteraves", "Detroit", "growing"],
  [18, "Poireaux", "Bleu de Solaise", "growing"],
  [19, null, null, "ready"],
  [20, "Concombres", "Marketmore", "growing"],
  [21, "Choux", "Milan", "growing"],
  [22, "Radis", "Flamboyant", "harvest"],
  [23, "Aromatiques", "Basilic & persil", "growing"],
  [24, null, null, "clear"],
];

function seedDatabase(db, adminUsername, adminPassword, demoData = false) {
  const memberCount = db.prepare("select count(*) as count from members").get().count;
  if (memberCount === 0) {
    if (!adminPassword) {
      throw new Error("PARCOS_ADMIN_PASSWORD is required the first time ParcOS starts (minimum 10 characters).");
    }
    const username = cleanUsername(adminUsername || "admin");
    const password = validatePassword(adminPassword);
    const timestamp = now();
    db.prepare(`insert into members (username, display_name, password_hash, role, preferred_locale, created_at, updated_at)
      values (?, ?, ?, 'admin', 'fr', ?, ?)`)
      .run(username, "Administrateur ParcOS", passwordHash(password), timestamp, timestamp);
  }

  // Production installs deliberately start empty. The legacy seed remains
  // available only for explicit development and migration tests.
  if (!demoData) return;

  const areaCount = db.prepare("select count(*) as count from garden_areas").get().count;
  if (areaCount === 0) {
    const timestamp = now();
    const insertArea = db.prepare(`insert into garden_areas
      (name, slug, code_prefix, description, location_hint, members_can_access, sort_order, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const areas = [
      ["Grand Potager", "grand-potager", "GP", "Le potager principal et ses planches de culture.", "Autour de la ruine", 1, 1],
      ["Potager des enfants", "potager-enfants", "PE", "L’espace pédagogique consacré aux enfants.", "À proximité de la zone de jeux", 1, 2],
      ["Pépinière", "pepiniere", "PN", "Semis, jeunes plants et matériel de multiplication.", "Zone réservée à l’équipe de coordination", 0, 3],
      ["Compost", "compost", "CP", "Bacs de compostage et matières organiques.", "Près de l’accès de service", 1, 4],
    ];
    for (const area of areas) insertArea.run(...area, timestamp, timestamp);
  }

  const bedCount = db.prepare("select count(*) as count from beds").get().count;
  if (bedCount === 0) {
    const insert = db.prepare(`insert into beds
      (code, display_number, garden, section, location_hint, sort_order, crop, variety, status, note, harvest_note, updated_at)
      values (?, ?, 'Grand Potager', ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const timestamp = now();
    db.exec("begin");
    try {
      for (const [number, crop, variety, status] of seedBeds) {
        const section = number <= 8 ? "Planches nord" : number === 9 ? "Côté ouest" : "Planches sud";
        const hint = number === 9 ? "Grande zone près de la ruine" : number <= 8 ? "Au nord de la ruine" : "Au sud de la ruine";
        const note = crop ? "Informations à confirmer sur le terrain." : "Planche disponible — informations à confirmer.";
        const harvest = status === "harvest" ? "Récolte ouverte — vérifier les consignes avec un coordinateur." : null;
        insert.run(`GP-${String(number).padStart(2, "0")}`, number, section, hint, number, crop, variety, status, note, harvest, timestamp);
      }
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }

  db.prepare(`update beds set area_id = (
    select id from garden_areas where garden_areas.name = beds.garden collate nocase
  ) where area_id is null`).run();

  const calendarVersion = db.prepare("select value from app_meta where key = 'calendar_seed_version'").get()?.value;
  if (!calendarVersion) {
    const admin = db.prepare("select id from members where role = 'admin' order by id limit 1").get();
    const seeds = [
      ["Permanence au potager", "Équipe prévue : Raymond, Céline et Olivier.", "Grand Potager", "work", "2026-06-06T08:00:00.000Z", "2026-06-06T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Permanence au potager", "Équipe prévue : Michel.", "Grand Potager", "work", "2026-06-14T08:00:00.000Z", "2026-06-14T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Permanence au potager", "Équipe prévue : Laurie, Joël et Céline.", "Grand Potager", "work", "2026-06-21T08:00:00.000Z", "2026-06-21T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Atelier Cornichon", "Atelier et permanence. Équipe prévue : Raymond et Carbo ; Joël est encore à confirmer.", "Grand Potager", "workshop", "2026-06-28T08:00:00.000Z", "2026-06-28T11:00:00.000Z", 24, "Rendez-vous à 10 h au Grand Potager."],
      ["Permanence au potager", "Équipe prévue : Céline et Carbo ; Joël viendra peut-être après 11 h.", "Grand Potager", "work", "2026-07-04T08:00:00.000Z", "2026-07-04T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Permanence au potager", "Équipe prévue : Raymond et Laurie.", "Grand Potager", "work", "2026-07-11T08:00:00.000Z", "2026-07-11T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Permanence au potager", "Équipe prévue : Céline et Michel.", "Grand Potager", "work", "2026-07-18T08:00:00.000Z", "2026-07-18T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Permanence au potager", "Équipe prévue : Joël ; la présence d’Olivier reste à confirmer.", "Grand Potager", "work", "2026-07-25T08:00:00.000Z", "2026-07-25T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Permanence au potager", "Équipe prévue : Joël et Carbo.", "Grand Potager", "work", "2026-08-01T08:00:00.000Z", "2026-08-01T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Permanence au potager", "Équipe prévue : Michel ; Joël est encore à confirmer.", "Grand Potager", "work", "2026-08-08T08:00:00.000Z", "2026-08-08T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Permanence au potager", "Équipe prévue : Raymond.", "Grand Potager", "work", "2026-08-15T08:00:00.000Z", "2026-08-15T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Permanence au potager", "Équipe prévue : Raymond et Joël.", "Grand Potager", "work", "2026-08-23T08:00:00.000Z", "2026-08-23T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["BBQ Maïs", "Barbecue de fin d’été. Équipe de permanence prévue : Laurie et Olivier.", "Grand Potager", "community", "2026-08-30T10:00:00.000Z", "2026-08-30T15:00:00.000Z", 40, "Les détails pratiques et la récolte de maïs seront confirmés plus près de la date."],
      ["Permanence au potager", "Équipe prévue : Marie et Joël.", "Grand Potager", "work", "2026-09-05T08:00:00.000Z", "2026-09-05T11:00:00.000Z", 20, "Permanence de 10 h à 13 h."],
      ["Sculpture de citrouilles", "Atelier d’automne autour des citrouilles du potager.", "Grand Potager", "workshop", "2026-10-11T12:00:00.000Z", "2026-10-11T15:00:00.000Z", 24, "Les horaires et le matériel seront confirmés par les coordinateurs."],
      ["Plantation de bulbes", "Plantation collective des bulbes pour préparer le printemps.", "Grand Potager", "workshop", "2026-11-15T09:00:00.000Z", "2026-11-15T12:00:00.000Z", 24, "Prévoyez des gants et des vêtements adaptés à la météo."],
      ["Hivernage du potager", "Dernière rencontre de l’année pour protéger les cultures et ranger le matériel.", "Grand Potager", "milestone", "2026-12-13T09:00:00.000Z", "2026-12-13T12:00:00.000Z", 30, "Permanence de 10 h à 13 h."],
    ];
    const insertEvent = db.prepare(`insert into events
      (title, description, location, event_type, state, audience, starts_at, ends_at, capacity, preparation_note, created_by, created_at, updated_at)
      values (?, ?, ?, ?, 'published', 'members', ?, ?, ?, ?, ?, ?, ?)`);
    const timestamp = now();
    db.exec("begin immediate");
    try {
      db.prepare("delete from events where title in ('Chantier collectif du samedi', 'Atelier compost vivant', 'Apéro des jardiniers')").run();
      for (const [title, description, location, type, startsAt, endsAt, capacity, preparation] of seeds) {
        insertEvent.run(title, description, location, type, startsAt, endsAt, capacity, preparation, admin?.id ?? null, timestamp, timestamp);
      }
      db.prepare(`insert into app_meta (key, value, updated_at) values ('calendar_seed_version', '2026-real-v2', ?)
        on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at`).run(timestamp);
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  } else if (calendarVersion === "2026-real-v1") {
    const timestamp = now();
    db.exec("begin immediate");
    try {
      db.prepare("update events set title = 'Permanence au potager', updated_at = ? where title = 'Permanence au jardin'").run(timestamp);
      db.prepare("update events set title = 'Hivernage du potager', updated_at = ? where title = 'Hivernage du jardin'").run(timestamp);
      db.prepare("update events set description = replace(description, 'du jardin', 'du potager'), updated_at = ? where description like '%du jardin%'").run(timestamp);
      db.prepare("update app_meta set value = '2026-real-v2', updated_at = ? where key = 'calendar_seed_version'").run(timestamp);
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }
}

function createSession(db, memberId) {
  const token = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  db.prepare("insert into sessions (token_hash, member_id, csrf_token, expires_at, created_at) values (?, ?, ?, ?, ?)")
    .run(sha256(token), memberId, csrfToken, expiresAt, now());
  return { token, csrfToken, expiresAt };
}

function sessionCookie(token, req, secureSetting, trustProxy = false) {
  const forwardedSecure = trustProxy && String(req.headers["x-forwarded-proto"] ?? "").split(",")[0].trim() === "https";
  const secure = secureSetting || forwardedSecure;
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? "; Secure" : ""}`;
}

function clearSessionCookie(req, secureSetting, trustProxy = false) {
  return sessionCookie("", req, secureSetting, trustProxy).replace(`Max-Age=${SESSION_DAYS * 86400}`, "Max-Age=0");
}

function getSession(db, req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return null;
  const tokenHash = sha256(token);
  const row = db.prepare(`select s.token_hash, s.csrf_token, s.expires_at,
    m.id, m.username, m.display_name, m.role, m.preferred_locale, m.bio, m.avatar_path, m.created_at
    from sessions s join members m on m.id = s.member_id where s.token_hash = ?`).get(tokenHash);
  if (!row) return null;
  if (row.expires_at <= now()) {
    db.prepare("delete from sessions where token_hash = ?").run(tokenHash);
    return null;
  }
  return { tokenHash, csrfToken: row.csrf_token, member: memberJson(row) };
}

function requireSession(db, req) {
  const session = getSession(db, req);
  if (!session) throw new HttpError(401, "Connexion requise.");
  return session;
}

function requireCsrf(req, session) {
  const supplied = String(req.headers["x-csrf-token"] ?? "");
  const expected = session.csrfToken;
  const valid = supplied.length === expected.length && timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
  if (!valid) throw new HttpError(403, "Jeton de sécurité invalide. Rechargez la page.");
}

function requireCoordinator(session) {
  if (!(["coordinator", "admin"].includes(session.member.role))) {
    throw new HttpError(403, "Accès coordinateur requis.");
  }
}

function requestOrigin(req, configuredBaseUrl, trustProxy = false) {
  const forwardedHost = trustProxy ? String(req.headers["x-forwarded-host"] ?? "").split(",")[0].trim() : "";
  const rawHost = forwardedHost || req.headers.host;
  let host = String(rawHost ?? "localhost").split(",")[0].trim();
  const forwardedProtocol = trustProxy ? String(req.headers["x-forwarded-proto"] ?? "").split(",")[0].trim().toLowerCase() : "";
  if (forwardedProtocol && !["http", "https"].includes(forwardedProtocol)) throw new HttpError(400, "Protocole transmis invalide.");
  const protocol = forwardedProtocol || (req.socket.encrypted ? "https" : "http");
  const forwardedPort = trustProxy ? String(req.headers["x-forwarded-port"] ?? "").split(",")[0].trim() : "";
  if (forwardedPort && (!/^\d{1,5}$/.test(forwardedPort) || Number(forwardedPort) > 65535 || Number(forwardedPort) < 1)) {
    throw new HttpError(400, "Port transmis invalide.");
  }
  const hostHasPort = host.startsWith("[") ? /\]:\d+$/.test(host) : /:\d+$/.test(host);
  const defaultPort = (protocol === "https" && forwardedPort === "443") || (protocol === "http" && forwardedPort === "80");
  if (forwardedHost && forwardedPort && !hostHasPort && !defaultPort) host = `${host}:${forwardedPort}`;
  if (!/^(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i.test(host)) {
    throw new HttpError(400, "En-tête Host invalide.");
  }
  if (!rawHost && configuredBaseUrl) return configuredBaseUrl;
  return `${protocol}://${host}`;
}

function photoData(value, maxBytes = PHOTO_BYTES) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(String(value ?? ""));
  if (!match) throw new HttpError(400, "Photo JPEG, PNG ou WebP requise.");
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > maxBytes) throw new HttpError(413, `La photo doit faire moins de ${Math.round(maxBytes / 1024 / 1024)} Mo.`);
  const validSignature = match[1] === "image/jpeg"
    ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : match[1] === "image/png"
      ? bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
  if (!validSignature) throw new HttpError(400, "Le contenu du fichier ne correspond pas au format de photo annoncé.");
  const extension = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[match[1]];
  return { bytes, contentType: match[1], extension };
}

function youtubeVideoId(value) {
  const raw = String(value ?? "").trim();
  if (!raw) throw new HttpError(400, "Lien YouTube requis.");
  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new HttpError(400, "Lien YouTube invalide.");
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  let candidate = "";
  if (host === "youtu.be") {
    candidate = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
  } else if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "m.youtube.com") {
    if (parsed.pathname === "/watch") candidate = parsed.searchParams.get("v") ?? "";
    else candidate = parsed.pathname.split("/").filter(Boolean).at(-1) ?? "";
  }
  if (!/^[A-Za-z0-9_-]{11}$/.test(candidate)) throw new HttpError(400, "Lien YouTube invalide.");
  return candidate;
}

function insertBedNote(db, bedId, memberId, type, body, timestamp = now(), locale = DEFAULT_CONTENT_LOCALE) {
  const cleanBody = String(body ?? "").trim().slice(0, 1000);
  if (!cleanBody) return null;
  const result = db.prepare(`insert into bed_notes (bed_id, member_id, note_type, body, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?)`).run(bedId, memberId ?? null, type, cleanBody, timestamp, timestamp);
  registerLocalizedEntity(db, "bed_note", Number(result.lastInsertRowid), { body: cleanBody }, locale, timestamp);
  return result;
}

function backfillBedNotes(db) {
  const done = db.prepare("select value from app_meta where key = 'bed_notes_backfill_v1'").get()?.value;
  if (done) return;
  const timestamp = now();
  db.exec("begin immediate");
  try {
    const rows = db.prepare("select id, note, harvest_note, updated_at from beds where note is not null or harvest_note is not null").all();
    for (const row of rows) {
      if (String(row.note ?? "").trim()) insertBedNote(db, row.id, null, "garden", row.note, row.updated_at || timestamp);
      if (String(row.harvest_note ?? "").trim()) insertBedNote(db, row.id, null, "harvest", row.harvest_note, row.updated_at || timestamp);
    }
    db.prepare(`insert into app_meta (key, value, updated_at) values ('bed_notes_backfill_v1', 'done', ?)
      on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at`).run(timestamp);
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

function slugify(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
}

function areaInput(body, existing = {}) {
  const name = String(body.name ?? existing.name ?? "").trim().slice(0, 100);
  if (!name) throw new HttpError(400, "Le nom du lieu est requis.");
  const codePrefix = String(body.codePrefix ?? existing.code_prefix ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,6}$/.test(codePrefix)) throw new HttpError(400, "Le préfixe doit contenir 2 à 6 lettres ou chiffres.");
  const slug = slugify(body.slug ?? existing.slug ?? name);
  if (!slug) throw new HttpError(400, "Le nom du lieu est invalide.");
  return {
    name,
    slug,
    codePrefix,
    description: String(body.description ?? existing.description ?? "").trim().slice(0, 800) || null,
    locationHint: String(body.locationHint ?? existing.location_hint ?? "").trim().slice(0, 300) || null,
    membersCanAccess: body.membersCanAccess === undefined ? Boolean(existing.members_can_access ?? true) : Boolean(body.membersCanAccess),
  };
}

function findArea(db, id) {
  const row = db.prepare(`select a.*, (select count(*) from beds b where b.area_id = a.id) as bed_count
    from garden_areas a where a.id = ?`).get(id);
  if (!row) throw new HttpError(404, "Lieu introuvable.");
  return row;
}

function findBed(db, id) {
  const row = db.prepare(`select b.*, p.path as photo_path, a.members_can_access, a.name as area_name from beds b
    join garden_areas a on a.id = b.area_id
    left join bed_photos p on p.bed_id = b.id and p.is_cover = 1 where b.id = ?`).get(id);
  if (!row) throw new HttpError(404, "Planche introuvable.");
  return row;
}

function requireBedAccess(row, session) {
  if (!row.members_can_access && !["coordinator", "admin"].includes(session.member.role)) {
    throw new HttpError(404, "Planche introuvable.");
  }
  return row;
}

function eventSelect(db, memberId, eventId = null) {
  const where = eventId === null ? "" : "where e.id = ?";
  const parameters = eventId === null ? [memberId] : [memberId, eventId];
  return db.prepare(`select e.*, creator.display_name as creator_name,
    coalesce((select sum(total) from (
      select r.adults + r.teenagers + r.children + r.young_children as total
      from event_registrations r where r.event_id = e.id and r.status in ('going', 'attended')
      union all
      select pr.adults + pr.teenagers + pr.children + pr.young_children as total
      from public_event_registrations pr where pr.event_id = e.id and pr.status in ('going', 'attended')
    )), 0) as attendee_count,
    mine.status as registration_status, mine.adults as registration_adults,
    mine.teenagers as registration_teenagers, mine.children as registration_children,
    mine.young_children as registration_young_children
    from events e
    left join members creator on creator.id = e.created_by
    left join event_registrations mine on mine.event_id = e.id and mine.member_id = ?
    ${where}`).all(...parameters);
}

function findEvent(db, eventId, memberId) {
  const row = eventSelect(db, memberId, eventId)[0];
  if (!row) throw new HttpError(404, "Événement introuvable.");
  return row;
}

function taskInput(db, body, existing = {}) {
  const title = String(body.title ?? existing.title ?? "").trim().slice(0, 140);
  if (!title) throw new HttpError(400, "Le titre de la tâche est requis.");
  const description = body.description === undefined
    ? (existing.description ?? null)
    : (String(body.description ?? "").trim().slice(0, 1000) || null);
  const status = String(body.status ?? existing.status ?? "open");
  if (!["open", "claimed", "done", "skipped", "archived"].includes(status)) {
    throw new HttpError(400, "État de tâche invalide.");
  }
  const priority = String(body.priority ?? existing.priority ?? "normal");
  if (!["normal", "urgent"].includes(priority)) throw new HttpError(400, "Priorité de tâche invalide.");
  let dueAt = body.dueAt === undefined ? (existing.due_at ?? null) : (String(body.dueAt ?? "").trim() || null);
  if (dueAt) {
    const parsed = new Date(dueAt);
    if (Number.isNaN(parsed.getTime())) throw new HttpError(400, "Échéance de tâche invalide.");
    dueAt = parsed.toISOString();
  }
  const locationSubmitted = ["areaId", "bedId", "eventId"].some((key) => body[key] !== undefined);
  const idValue = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const id = Number(value);
    if (!Number.isInteger(id) || id < 1) throw new HttpError(400, "Lieu de tâche invalide.");
    return id;
  };
  const areaId = locationSubmitted ? idValue(body.areaId) : (existing.area_id ?? null);
  const bedId = locationSubmitted ? idValue(body.bedId) : (existing.bed_id ?? null);
  const eventId = locationSubmitted ? idValue(body.eventId) : (existing.event_id ?? null);
  if ([areaId, bedId, eventId].filter(Boolean).length > 1) throw new HttpError(400, "Choisissez un seul lieu pour la tâche.");
  if (areaId) findArea(db, areaId);
  if (bedId) findBed(db, bedId);
  if (eventId && !db.prepare("select id from events where id = ?").get(eventId)) throw new HttpError(404, "Événement introuvable.");
  return { title, description, status, priority, dueAt, areaId, bedId, eventId };
}

function insertTask(db, values, session, locale) {
  const timestamp = now();
  const result = db.prepare(`insert into tasks
    (title, description, status, priority, due_at, area_id, bed_id, event_id, created_by,
     claimed_by, completed_by, created_at, updated_at, claimed_at, completed_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(values.title, values.description, values.status, values.priority, values.dueAt,
      values.areaId, values.bedId, values.eventId, session.member.id,
      values.status === "claimed" ? session.member.id : null,
      values.status === "done" ? session.member.id : null,
      timestamp, timestamp, values.status === "claimed" ? timestamp : null,
      values.status === "done" ? timestamp : null);
  const taskId = Number(result.lastInsertRowid);
  registerLocalizedEntity(db, "task", taskId, { title: values.title, description: values.description }, locale, timestamp);
  return taskId;
}

function taskSelect(db, taskId = null) {
  const where = taskId === null ? "" : "where task.id = ?";
  const parameters = taskId === null ? [] : [taskId];
  return db.prepare(`select task.*,
    area.name as area_name, area.members_can_access as area_members_can_access,
    bed.code as bed_code, bed_area.members_can_access as bed_members_can_access,
    event.title as event_title, event.state as event_state, event.audience as event_audience,
    creator.display_name as creator_name, claimant.display_name as claimed_by_name,
    completer.display_name as completed_by_name, cl.batch_id as cultivation_batch_id
    from tasks task
    left join cultivation_task_links cl on cl.task_id = task.id
    left join garden_areas area on area.id = task.area_id
    left join beds bed on bed.id = task.bed_id
    left join garden_areas bed_area on bed_area.id = bed.area_id
    left join events event on event.id = task.event_id
    left join members creator on creator.id = task.created_by
    left join members claimant on claimant.id = task.claimed_by
    left join members completer on completer.id = task.completed_by
    ${where}`).all(...parameters);
}

function taskIsVisible(db, row, session) {
  if (["coordinator", "admin"].includes(session.member.role)) return true;
  if (row.cultivation_batch_id && !batchVisible(db, row.cultivation_batch_id, false)) return false;
  if (row.area_id && !row.area_members_can_access) return false;
  if (row.bed_id && !row.bed_members_can_access) return false;
  if (row.event_id && (row.event_state === "draft" || row.event_audience === "coordinators")) return false;
  return row.status !== "archived";
}

function findTask(db, taskId, session) {
  const row = taskSelect(db, taskId)[0];
  if (!row || !taskIsVisible(db, row, session)) throw new HttpError(404, "Tâche introuvable.");
  return row;
}

function findPublicEvent(db, eventId) {
  const row = eventSelect(db, null, eventId)[0];
  if (!row || row.state !== "published" || row.audience !== "public") throw new HttpError(404, "Événement public introuvable.");
  return row;
}

function eventAttendees(db, eventId) {
  return db.prepare(`select * from (
    select 0 as is_public, r.status, r.adults, r.teenagers, r.children, r.young_children,
      m.id as member_id, m.display_name as member_name, m.username, m.avatar_path, r.updated_at
    from event_registrations r join members m on m.id = r.member_id
    where r.event_id = ? and r.status != 'cancelled'
    union all
    select 1 as is_public, pr.status, pr.adults, pr.teenagers, pr.children, pr.young_children,
      null as member_id, pr.guest_name as member_name, null as username, null as avatar_path, pr.updated_at
    from public_event_registrations pr
    where pr.event_id = ? and pr.status != 'cancelled'
  )
    order by case status when 'going' then 0 when 'attended' then 1 when 'waitlisted' then 2 else 3 end, member_name collate nocase`)
    .all(eventId, eventId).map(attendeeJson);
}

function eventInput(body, existing = {}) {
  const textValue = (key, fallback, max, required = false) => {
    const value = body[key] === undefined ? fallback : String(body[key] ?? "").trim().slice(0, max);
    if (required && !value) throw new HttpError(400, `Le champ ${key} est requis.`);
    return value || null;
  };
  const startsAt = new Date(body.startsAt ?? existing.starts_at ?? "");
  const endsAt = new Date(body.endsAt ?? existing.ends_at ?? "");
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
    throw new HttpError(400, "Les heures de début et de fin sont invalides.");
  }
  const capacityValue = body.capacity === undefined ? existing.capacity : body.capacity;
  const capacity = capacityValue === null || capacityValue === "" ? null : Number(capacityValue);
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000)) {
    throw new HttpError(400, "La capacité doit être comprise entre 1 et 1000.");
  }
  const allowedTypes = ["work", "workshop", "community", "school", "planning", "milestone"];
  const allowedStates = ["draft", "published", "cancelled", "completed"];
  const allowedAudiences = ["members", "coordinators", "public"];
  return {
    title: textValue("title", existing.title, 140, true),
    description: textValue("description", existing.description, 3000),
    location: textValue("location", existing.location, 180, true),
    type: allowedTypes.includes(body.type) ? body.type : (existing.event_type ?? "work"),
    state: allowedStates.includes(body.state) ? body.state : (existing.state ?? "draft"),
    audience: allowedAudiences.includes(body.audience) ? body.audience : (existing.audience ?? "members"),
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    capacity,
    accessibilityNote: textValue("accessibilityNote", existing.accessibility_note, 1000),
    preparationNote: textValue("preparationNote", existing.preparation_note, 1000),
  };
}

function registrationCounts(body) {
  const count = (key, fallback = 0) => {
    const value = Number(body[key] ?? fallback);
    if (!Number.isInteger(value) || value < 0 || value > 20) throw new HttpError(400, "Le nombre de participants est invalide.");
    return value;
  };
  const counts = { adults: count("adults", 1), teenagers: count("teenagers"), children: count("children"), youngChildren: count("youngChildren") };
  const partySize = Object.values(counts).reduce((sum, value) => sum + value, 0);
  if (partySize < 1 || partySize > 20) throw new HttpError(400, "Une inscription doit comprendre entre 1 et 20 personnes.");
  return { ...counts, partySize };
}

function rebalanceWaitlist(db, eventId) {
  const event = db.prepare("select capacity from events where id = ?").get(eventId);
  if (!event?.capacity) return;
  let occupied = Number(db.prepare(`select coalesce(sum(total), 0) as total from (
    select adults + teenagers + children + young_children as total from event_registrations where event_id = ? and status in ('going', 'attended')
    union all
    select adults + teenagers + children + young_children as total from public_event_registrations where event_id = ? and status in ('going', 'attended')
  )`).get(eventId, eventId).total);
  const waiting = db.prepare(`select 'member' as source, id, adults + teenagers + children + young_children as party_size, updated_at
    from event_registrations where event_id = ? and status = 'waitlisted'
    union all
    select 'public' as source, id, adults + teenagers + children + young_children as party_size, updated_at
    from public_event_registrations where event_id = ? and status = 'waitlisted'
    order by updated_at, id`).all(eventId, eventId);
  for (const entry of waiting) {
    if (occupied + entry.party_size <= event.capacity) {
      const table = entry.source === "public" ? "public_event_registrations" : "event_registrations";
      db.prepare(`update ${table} set status = 'going', updated_at = ? where id = ?`).run(now(), entry.id);
      occupied += entry.party_size;
    }
  }
}

function occupiedSeats(db, eventId, excludeMemberId = null) {
  return Number(db.prepare(`select coalesce(sum(total), 0) as total from (
    select adults + teenagers + children + young_children as total
      from event_registrations where event_id = ? and (? is null or member_id != ?) and status in ('going', 'attended')
    union all
    select adults + teenagers + children + young_children as total
      from public_event_registrations where event_id = ? and status in ('going', 'attended')
  )`).get(eventId, excludeMemberId, excludeMemberId, eventId).total);
}

function publicRegistrationInput(body) {
  const guestName = cleanDisplayName(body.guestName ?? body.displayName);
  const guestContact = String(body.guestContact ?? body.email ?? "").trim().slice(0, 160) || null;
  return { guestName, guestContact, ...registrationCounts(body) };
}

function booleanImportValue(value, fallback = true) {
  const textValue = String(value ?? "").trim().toLowerCase();
  if (!textValue) return fallback;
  return ["1", "true", "yes", "y", "oui", "o"].includes(textValue);
}

function importRows(db, rows, adminId, contentLocale = DEFAULT_CONTENT_LOCALE) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 500) {
    throw new HttpError(400, "Importez entre 1 et 500 lignes.");
  }
  const timestamp = now();
  const result = { imported: { areas: 0, beds: 0, events: 0, members: 0 }, errors: [] };
  db.exec("begin immediate");
  try {
    for (const [index, rawRow] of rows.entries()) {
      const rowNumber = index + 2;
      const row = Object.fromEntries(Object.entries(rawRow ?? {}).map(([key, value]) => [String(key).trim(), value]));
      const entity = String(row.entity ?? row.type ?? "").trim().toLowerCase();
      if (!entity) continue;
      try {
        if (entity === "area") {
          const values = areaInput({
            name: row.name,
            codePrefix: row.codePrefix,
            description: row.description,
            locationHint: row.locationHint,
            membersCanAccess: booleanImportValue(row.membersCanAccess, true),
          });
          const sortOrder = Number(db.prepare("select coalesce(max(sort_order), 0) + 1 as next from garden_areas").get().next);
          const createdArea = db.prepare(`insert into garden_areas
            (name, slug, code_prefix, description, location_hint, members_can_access, sort_order, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(values.name, values.slug, values.codePrefix, values.description, values.locationHint, values.membersCanAccess ? 1 : 0, sortOrder, timestamp, timestamp);
          registerLocalizedEntity(db, "area", Number(createdArea.lastInsertRowid), {
            name: values.name, description: values.description, location_hint: values.locationHint,
          }, contentLocale, timestamp);
          result.imported.areas += 1;
        } else if (entity === "bed") {
          const areaCode = String(row.areaCodePrefix ?? row.codePrefix ?? "").trim().toUpperCase();
          const areaName = String(row.areaName ?? row.garden ?? "").trim();
          const area = db.prepare("select * from garden_areas where code_prefix = ? or name = ? collate nocase").get(areaCode, areaName);
          if (!area) throw new HttpError(400, "Lieu introuvable pour cette planche.");
          const suggestedNumber = Number(db.prepare("select coalesce(max(display_number), 0) + 1 as next from beds where area_id = ?").get(area.id).next);
          const number = row.number === undefined || row.number === "" ? suggestedNumber : Number(row.number);
          if (!Number.isInteger(number) || number < 1 || number > 999) throw new HttpError(400, "Numéro de planche invalide.");
          const code = String(row.code ?? `${area.code_prefix}-${String(number).padStart(2, "0")}`).trim().toUpperCase();
          if (!/^[A-Z0-9][A-Z0-9-]{1,15}$/.test(code)) throw new HttpError(400, "Code de planche invalide.");
          const status = ["unknown", "ready", "growing", "harvest", "clear", "winter"].includes(row.status) ? row.status : "unknown";
          const value = (key, max) => String(row[key] ?? "").trim().slice(0, max) || null;
          const sortOrder = Number(db.prepare("select coalesce(max(sort_order), 0) + 1 as next from beds").get().next);
          const createdBed = db.prepare(`insert into beds
            (area_id, code, display_number, garden, section, location_hint, sort_order, crop, variety, status, note, harvest_note, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(area.id, code, number, area.name, value("section", 120) || area.name, value("locationHint", 240), sortOrder,
              value("crop", 120), value("variety", 120), status, value("note", 1000), value("harvestNote", 1000), timestamp);
          registerLocalizedEntity(db, "bed", Number(createdBed.lastInsertRowid), {
            section: value("section", 120) || area.name, location_hint: value("locationHint", 240), crop: value("crop", 120),
            variety: value("variety", 120), note: value("note", 1000), harvest_note: value("harvestNote", 1000),
          }, contentLocale, timestamp);
          insertBedNote(db, Number(createdBed.lastInsertRowid), adminId, "garden", row.note, timestamp, contentLocale);
          insertBedNote(db, Number(createdBed.lastInsertRowid), adminId, "harvest", row.harvestNote, timestamp, contentLocale);
          result.imported.beds += 1;
        } else if (entity === "event") {
          const values = eventInput({
            title: row.title,
            description: row.description,
            location: row.location,
            type: row.eventType ?? row.type,
            state: row.state || "published",
            audience: row.audience || "members",
            startsAt: row.startsAt,
            endsAt: row.endsAt,
            capacity: row.capacity,
            accessibilityNote: row.accessibilityNote,
            preparationNote: row.preparationNote,
          });
          const createdEvent = db.prepare(`insert into events
            (title, description, location, event_type, state, audience, starts_at, ends_at, capacity, accessibility_note, preparation_note, created_by, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(values.title, values.description, values.location, values.type, values.state, values.audience, values.startsAt, values.endsAt,
              values.capacity, values.accessibilityNote, values.preparationNote, adminId, timestamp, timestamp);
          registerLocalizedEntity(db, "event", Number(createdEvent.lastInsertRowid), {
            title: values.title, description: values.description, location: values.location,
            accessibility_note: values.accessibilityNote, preparation_note: values.preparationNote,
          }, contentLocale, timestamp);
          result.imported.events += 1;
        } else if (entity === "member") {
          const username = cleanUsername(row.username);
          const displayName = cleanDisplayName(row.displayName ?? row.name);
          const password = validatePassword(row.initialPassword ?? row.password);
          const role = ["member", "coordinator"].includes(row.role) ? row.role : "member";
          const locale = SUPPORTED_LOCALES.includes(row.preferredLocale) ? row.preferredLocale : "fr";
          const bio = String(row.bio ?? "").trim().slice(0, 400) || null;
          db.prepare(`insert into members (username, display_name, password_hash, role, preferred_locale, bio, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(username, displayName, passwordHash(password), role, locale, bio, timestamp, timestamp);
          result.imported.members += 1;
        } else {
          throw new HttpError(400, `Type inconnu: ${entity}.`);
        }
      } catch (error) {
        result.errors.push({ row: rowNumber, message: error.message });
      }
    }
    if (result.errors.length) {
      db.exec("rollback");
      return result;
    }
    db.exec("commit");
    return result;
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

function icalEscape(value) {
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function icalDate(value) {
  return new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function eventCalendar(event, origin, publicPage = false) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ParcOS//Agenda//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:event-${event.id}@parcos.local`, `DTSTAMP:${icalDate(now())}`,
    `DTSTART:${icalDate(event.starts_at)}`, `DTEND:${icalDate(event.ends_at)}`,
    `SUMMARY:${icalEscape(event.title)}`, `DESCRIPTION:${icalEscape(event.description)}`,
    `LOCATION:${icalEscape(event.location)}`, `URL:${origin}/${publicPage ? "public" : ""}?event=${event.id}`,
    `STATUS:${event.state === "cancelled" ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

function mimeType(path) {
  return {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".webmanifest": "application/manifest+json; charset=utf-8",
  }[extname(path).toLowerCase()] || "application/octet-stream";
}

function serveFile(res, root, relativePath, cache = "no-cache") {
  const safeRoot = resolve(root);
  const target = resolve(safeRoot, `.${sep}${relativePath.replace(/^[/\\]+/, "")}`);
  if (target !== safeRoot && !target.startsWith(`${safeRoot}${sep}`)) throw new HttpError(404, "Introuvable.");
  if (!existsSync(target) || !statSync(target).isFile()) throw new HttpError(404, "Introuvable.");
  const body = readFileSync(target);
  res.writeHead(200, { "Content-Type": mimeType(target), "Content-Length": body.length, "Cache-Control": cache });
  res.end(body);
}

function setupInfo(db) {
  const areaCount = Number(db.prepare("select count(*) as count from garden_areas").get().count);
  const parcName = db.prepare("select value from app_meta where key = 'parc_name'").get()?.value ?? "ParcOS";
  return { setupRequired: areaCount === 0, parcName };
}

function appMetaValue(db, key, fallback = "") {
  return db.prepare("select value from app_meta where key = ?").get(key)?.value ?? fallback;
}

function setAppMeta(db, key, value, timestamp = now()) {
  const normalized = String(value ?? "").trim();
  if (!normalized) {
    db.prepare("delete from app_meta where key = ?").run(key);
    return;
  }
  db.prepare(`insert into app_meta (key, value, updated_at) values (?, ?, ?)
    on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at`)
    .run(key, normalized, timestamp);
}

function ensureVapidDetails(db, configuredSubject = "") {
  let publicKey = appMetaValue(db, "push_vapid_public_key");
  let privateKey = appMetaValue(db, "push_vapid_private_key");
  if (Boolean(publicKey) !== Boolean(privateKey)) {
    throw new Error("Stored Web Push identity is incomplete. Restore both VAPID keys from backup before starting ParcOS.");
  }
  if (!publicKey) {
    const generated = generateVapidKeys();
    const timestamp = now();
    db.exec("begin immediate");
    try {
      setAppMeta(db, "push_vapid_public_key", generated.publicKey, timestamp);
      setAppMeta(db, "push_vapid_private_key", generated.privateKey, timestamp);
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
  }
  const subject = String(configuredSubject || "mailto:admin@parcos.local").trim();
  let parsedSubject;
  try {
    parsedSubject = new URL(subject);
  } catch {
    throw new Error("PARCOS_VAPID_SUBJECT must be a mailto or http(s) URL.");
  }
  if (!["mailto:", "http:", "https:"].includes(parsedSubject.protocol)) {
    throw new Error("PARCOS_VAPID_SUBJECT must be a mailto or http(s) URL.");
  }
  return { subject, publicKey, privateKey };
}

function localizedPublicText(db, key, locale) {
  const preferred = localeValue(locale);
  const values = Object.fromEntries(SUPPORTED_LOCALES.map((item) => [item, appMetaValue(db, `${key}_${item}`)]));
  return values[preferred] || values[DEFAULT_CONTENT_LOCALE] || Object.values(values).find(Boolean) || "";
}

function publicSiteSettings(db) {
  return {
    enabled: appMetaValue(db, "public_site_enabled") === "true",
    titles: Object.fromEntries(SUPPORTED_LOCALES.map((locale) => [locale, appMetaValue(db, `public_site_title_${locale}`)])),
    philosophies: Object.fromEntries(SUPPORTED_LOCALES.map((locale) => [locale, appMetaValue(db, `public_site_philosophy_${locale}`)])),
  };
}

function publicSiteJson(db, locale) {
  const enabled = appMetaValue(db, "public_site_enabled") === "true";
  if (!enabled) return { enabled: false };
  return {
    enabled: true,
    parcName: setupInfo(db).parcName,
    title: localizedPublicText(db, "public_site_title", locale),
    philosophy: localizedPublicText(db, "public_site_philosophy", locale),
    photoUrl: brandingJson(db).public,
  };
}

function publicEvents(db, locale) {
  if (appMetaValue(db, "public_site_enabled") !== "true") return [];
  return eventSelect(db, null)
    .filter((event) => event.state === "published" && event.audience === "public" && event.ends_at >= now())
    .sort((left, right) => left.starts_at.localeCompare(right.starts_at))
    .map((event) => publicEventJson(db, event, locale));
}

const brandingKinds = ["login", "today", "event", "public"];

function brandingJson(db) {
  const branding = Object.fromEntries(brandingKinds.map((kind) => [kind, null]));
  const rows = db.prepare("select key, value, updated_at from app_meta where key like 'branding_%'").all();
  for (const row of rows) {
    const kind = row.key.slice("branding_".length);
    if (brandingKinds.includes(kind)) branding[kind] = `/branding/${kind}?v=${encodeURIComponent(row.updated_at)}`;
  }
  return branding;
}

function publicBrandingJson(db) {
  const branding = brandingJson(db);
  return { login: branding.login, public: branding.public };
}

export function createApp(options = {}) {
  const dataDir = resolve(options.dataDir ?? env.PARCOS_DATA_DIR ?? join(moduleDir, "data"));
  const publicDir = resolve(options.publicDir ?? join(moduleDir, "public"));
  const assetsDir = resolve(options.assetsDir ?? join(moduleDir, "assets"));
  const dbPath = resolve(options.dbPath ?? join(dataDir, "parcos.db"));
  const uploadsDir = resolve(options.uploadsDir ?? join(dataDir, "uploads"));
  const secureCookies = options.secureCookies ?? env.PARCOS_COOKIE_SECURE === "true";
  const trustProxy = options.trustProxy ?? env.PARCOS_TRUST_PROXY === "true";
  const configuredBaseUrl = String(options.baseUrl ?? env.PARCOS_BASE_URL ?? "").trim().replace(/\/$/, "");
  const startedAtMs = Date.now();
  const rawVersion = options.appVersion ?? APP_VERSION;
  const buildVersion = typeof rawVersion === "string" && rawVersion.trim() ? rawVersion.trim() : null;
  const rawCommit = String(options.buildCommit ?? env.PARCOS_COMMIT ?? "").trim();
  const buildCommit = /^[0-9a-f]{7,40}$/i.test(rawCommit) ? rawCommit.toLowerCase() : null;
  const rawBuildTime = String(options.buildTime ?? env.PARCOS_BUILD_TIME ?? "").trim();
  const parsedBuildTime = rawBuildTime && !Number.isNaN(Date.parse(rawBuildTime)) ? new Date(rawBuildTime).toISOString() : null;
  const buildId = buildVersion && buildCommit
    ? `${buildVersion}+${buildCommit.slice(0, 12)}`
    : buildVersion ?? (buildCommit ? `commit-${buildCommit.slice(0, 12)}` : null);
  const swCacheSuffix = buildId ? buildId.replace(/[^a-zA-Z0-9._+-]/g, "") : "";
  let baseUrl = "";
  if (configuredBaseUrl) {
    const parsedBaseUrl = new URL(configuredBaseUrl);
    if (!["http:", "https:"].includes(parsedBaseUrl.protocol) || parsedBaseUrl.username || parsedBaseUrl.password || parsedBaseUrl.pathname !== "/") {
      throw new Error("PARCOS_BASE_URL must be an http(s) origin without credentials or a path.");
    }
    baseUrl = parsedBaseUrl.origin;
  }
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(uploadsDir, { recursive: true });
  for (const name of readdirSync(dataDir)) {
    if (name.startsWith(".parcos-backup-")) rmSync(join(dataDir, name), { recursive: true, force: true });
  }
  const runningMarkerPath = join(dataDir, RUNNING_MARKER);
  if (existsSync(runningMarkerPath)) throw new Error("ParcOS data directory appears to be in use.");
  writeFileSync(runningMarkerPath, `${JSON.stringify({ pid: runtime?.pid ?? null, startedAt: now() })}\n`, { flag: "wx", mode: 0o600 });

  let db;
  let vapidDetails;
  try {
    db = new DatabaseSync(dbPath);
    createSchema(db);
    seedDatabase(db, options.adminUsername ?? env.PARCOS_ADMIN_USERNAME, options.adminPassword ?? env.PARCOS_ADMIN_PASSWORD,
      options.seedDemoData ?? env.PARCOS_SEED_DEMO === "true");
    backfillBedNotes(db);
    backfillLocalizedContent(db);
    db.prepare("delete from sessions where expires_at <= ?").run(now());
    vapidDetails = ensureVapidDetails(db, options.vapidSubject ?? env.PARCOS_VAPID_SUBJECT);
  } catch (error) {
    try {
      db?.close();
    } catch {
      // Preserve the startup error.
    }
    rmSync(runningMarkerPath, { force: true });
    throw error;
  }

  const notificationSender = options.notificationSender ?? sendWebPush;
  const notificationClock = options.notificationClock ?? (() => new Date());
  const loginAttempts = new Map();
  let activeWrites = 0;
  let backupInProgress = false;
  let writesBlockedForBackup = false;
  let notificationTimer = null;
  let notificationCycleActive = false;

  async function runNotificationCycle(at = notificationClock()) {
    if (notificationCycleActive) return { processed: 0, sent: 0, removed: 0, skipped: true };
    const cycleDate = at instanceof Date ? at : new Date(at);
    if (Number.isNaN(cycleDate.getTime())) throw new Error("Notification cycle date is invalid.");
    notificationCycleActive = true;
    let processed = 0;
    let sent = 0;
    let removed = 0;
    try {
      const recipients = db.prepare(`select preference.*, member.preferred_locale
        from notification_preferences preference
        join members member on member.id = preference.member_id
        where preference.enabled = 1
          and exists (select 1 from push_subscriptions subscription where subscription.member_id = preference.member_id)`)
        .all();
      const cycleAt = cycleDate.toISOString();
      for (const preference of recipients) {
        const local = zonedDateAndTime(cycleDate, preference.time_zone);
        if (local.time < preference.delivery_time || preference.last_digest_date === local.date) continue;
        processed += 1;
        const feedReadAt = db.prepare("select last_read_at from feed_read_state where member_id = ?")
          .get(preference.member_id)?.last_read_at;
        const since = feedReadAt && feedReadAt > preference.last_digest_at ? feedReadAt : preference.last_digest_at;
        let count = 0;
        if (preference.include_feed_posts) {
          count += Number(db.prepare(`select count(*) as count from feed_posts
            where created_at > ? and (author_id is null or author_id != ?)`)
            .get(since, preference.member_id).count);
        }
        if (preference.include_feed_replies) {
          count += Number(db.prepare(`select count(*) as count from feed_replies
            where created_at > ? and (author_id is null or author_id != ?)`)
            .get(since, preference.member_id).count);
        }
        if (count > 0) {
          const payload = {
            title: "ParcOS",
            body: summaryBody(preference.preferred_locale, count),
            url: "/",
            count,
          };
          const subscriptions = db.prepare("select * from push_subscriptions where member_id = ? order by id")
            .all(preference.member_id);
          for (const subscription of subscriptions) {
            try {
              await notificationSender({
                endpoint: subscription.endpoint,
                expirationTime: subscription.expiration_time,
                keys: { p256dh: subscription.p256dh, auth: subscription.auth },
              }, payload, vapidDetails);
              sent += 1;
            } catch (error) {
              if (permanentPushFailure(error)) {
                db.prepare("delete from push_subscriptions where id = ?").run(subscription.id);
                removed += 1;
              } else {
                console.error("Web Push delivery failed:", error?.message ?? error);
              }
            }
          }
        }
        const remainingSubscriptions = Number(db.prepare("select count(*) as count from push_subscriptions where member_id = ?")
          .get(preference.member_id).count);
        db.prepare(`update notification_preferences
          set enabled = ?, last_digest_at = ?, last_digest_date = ?, updated_at = ? where member_id = ?`)
          .run(remainingSubscriptions ? 1 : 0, cycleAt, local.date, cycleAt, preference.member_id);
      }
      return { processed, sent, removed, skipped: false };
    } finally {
      notificationCycleActive = false;
    }
  }

  const server = createServer(async (req, res) => {
    securityHeaders(res);
    let countedWrite = false;
    try {
      const url = new URL(req.url, "http://parcos.local");
      const path = decodeURIComponent(url.pathname);
      const locale = requestLocale(req, url);
      const completeBackupRequest = req.method === "POST" && path === "/api/backups/complete";
      if (!["GET", "HEAD"].includes(req.method) && !completeBackupRequest) {
        if (writesBlockedForBackup) throw new HttpError(503, "Une sauvegarde est en cours. Réessayez dans un instant.");
        activeWrites += 1;
        countedWrite = true;
      }

      if (req.method === "GET" && path === "/health") {
        let probePath = null;
        try {
          db.prepare("select 1 as ok").get();
          accessSync(dataDir, fsConstants.R_OK);
          accessSync(uploadsDir, fsConstants.R_OK | fsConstants.W_OK);
          probePath = join(uploadsDir, `.health-${runtime?.pid ?? "node"}-${randomBytes(6).toString("hex")}`);
          writeFileSync(probePath, "", { flag: "wx", mode: 0o600 });
          rmSync(probePath, { force: true });
          return json(res, 200, { status: "ok" });
        } catch {
          if (probePath) rmSync(probePath, { force: true });
          return json(res, 503, { status: "unhealthy" });
        }
      }

      if (path.startsWith("/api/")) {
        if (req.method === "POST" && path === "/api/auth/login") {
          const body = await readJson(req);
          const username = cleanUsername(body.username);
          const ip = String(trustProxy ? (req.headers["x-forwarded-for"] ?? req.socket.remoteAddress) : req.socket.remoteAddress ?? "unknown").split(",")[0].trim();
          const attemptKey = `${ip}:${username}`;
          if (loginAttempts.size > 5000) {
            const timestamp = Date.now();
            for (const [key, value] of loginAttempts) if (value.until <= timestamp) loginAttempts.delete(key);
            if (loginAttempts.size > 5000) loginAttempts.clear();
          }
          const attempt = loginAttempts.get(attemptKey);
          if (attempt && attempt.until > Date.now() && attempt.count >= 6) {
            throw new HttpError(429, "Trop de tentatives. Réessayez dans quelques minutes.");
          }
          const row = db.prepare("select * from members where username = ?").get(username);
          if (!row || !passwordMatches(String(body.password ?? ""), row.password_hash)) {
            const next = attempt && attempt.until > Date.now() ? { count: attempt.count + 1, until: attempt.until } : { count: 1, until: Date.now() + 15 * 60_000 };
            loginAttempts.set(attemptKey, next);
            throw new HttpError(401, "Nom d’utilisateur ou mot de passe incorrect.");
          }
          loginAttempts.delete(attemptKey);
          const session = createSession(db, row.id);
          return json(res, 200, { member: memberJson(row), csrfToken: session.csrfToken, ...setupInfo(db) }, { "Set-Cookie": sessionCookie(session.token, req, secureCookies, trustProxy) });
        }

        if (req.method === "POST" && path === "/api/invites/redeem") {
          const body = await readJson(req);
          const token = String(body.token ?? "");
          const invite = db.prepare("select * from invites where token_hash = ?").get(sha256(token));
          if (!invite || invite.used_at || invite.expires_at <= now()) throw new HttpError(400, "Cette invitation est invalide ou expirée.");
          const username = cleanUsername(body.username);
          const displayName = cleanDisplayName(body.displayName);
          const password = validatePassword(body.password);
          const timestamp = now();
          db.exec("begin immediate");
          try {
            const result = db.prepare(`insert into members
              (username, display_name, password_hash, role, preferred_locale, created_at, updated_at)
              values (?, ?, ?, ?, 'fr', ?, ?)`)
              .run(username, displayName, passwordHash(password), invite.role, timestamp, timestamp);
            db.prepare("update invites set used_at = ?, used_by = ? where id = ?").run(timestamp, result.lastInsertRowid, invite.id);
            db.exec("commit");
            const row = db.prepare("select * from members where id = ?").get(result.lastInsertRowid);
            const session = createSession(db, row.id);
            return json(res, 201, { member: memberJson(row), csrfToken: session.csrfToken }, { "Set-Cookie": sessionCookie(session.token, req, secureCookies, trustProxy) });
          } catch (error) {
            db.exec("rollback");
            if (String(error.message).includes("UNIQUE constraint failed: members.username")) throw new HttpError(409, "Ce nom d’utilisateur est déjà pris.");
            throw error;
          }
        }

        if (req.method === "POST" && path === "/api/access/reset") {
          const body = await readJson(req);
          const token = String(body.token ?? "");
          const reset = db.prepare("select * from access_resets where token_hash = ?").get(sha256(token));
          if (!reset || reset.used_at || reset.expires_at <= now()) throw new HttpError(400, "Ce lien de récupération est invalide ou expiré.");
          const password = validatePassword(body.password);
          const timestamp = now();
          db.exec("begin immediate");
          try {
            db.prepare("update members set password_hash = ?, updated_at = ? where id = ?").run(passwordHash(password), timestamp, reset.member_id);
            db.prepare("update access_resets set used_at = ? where id = ?").run(timestamp, reset.id);
            db.prepare("delete from sessions where member_id = ?").run(reset.member_id);
            db.exec("commit");
            const row = db.prepare("select * from members where id = ?").get(reset.member_id);
            const session = createSession(db, row.id);
            return json(res, 200, { member: memberJson(row), csrfToken: session.csrfToken }, { "Set-Cookie": sessionCookie(session.token, req, secureCookies, trustProxy) });
          } catch (error) {
            db.exec("rollback");
            throw error;
          }
        }

        if (req.method === "GET" && path === "/api/public/site") {
          return json(res, 200, { site: publicSiteJson(db, locale), events: publicEvents(db, locale) });
        }

        const publicEventMatch = /^\/api\/public\/events\/(\d+)$/.exec(path);
        if (publicEventMatch && req.method === "GET") {
          const eventId = Number(publicEventMatch[1]);
          const event = findPublicEvent(db, eventId);
          return json(res, 200, { event: publicEventJson(db, event, locale) });
        }

        if (req.method === "GET" && path === "/api/public/branding") {
          return json(res, 200, { branding: publicBrandingJson(db) });
        }

        const publicEventCalendarMatch = /^\/api\/public\/events\/(\d+)\/calendar\.ics$/.exec(path);
        if (publicEventCalendarMatch && req.method === "GET") {
          const event = localizedRow(db, "event", findPublicEvent(db, Number(publicEventCalendarMatch[1])), locale);
          const body = eventCalendar(event, requestOrigin(req, baseUrl, trustProxy), true);
          return text(res, 200, body, "text/calendar; charset=utf-8", { "Content-Disposition": `attachment; filename=parcos-public-${event.id}.ics` });
        }

        const publicRegistrationMatch = /^\/api\/public\/events\/(\d+)\/registration$/.exec(path);
        if (publicRegistrationMatch && req.method === "POST") {
          const eventId = Number(publicRegistrationMatch[1]);
          const event = findPublicEvent(db, eventId);
          const values = publicRegistrationInput(await readJson(req));
          const occupied = occupiedSeats(db, eventId);
          const status = event.capacity !== null && occupied + values.partySize > event.capacity ? "waitlisted" : "going";
          const timestamp = now();
          const result = db.prepare(`insert into public_event_registrations
            (event_id, guest_name, guest_contact, adults, teenagers, children, young_children, status, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(eventId, values.guestName, values.guestContact, values.adults, values.teenagers, values.children, values.youngChildren, status, timestamp, timestamp);
          rebalanceWaitlist(db, eventId);
          return json(res, 201, {
            registrationId: result.lastInsertRowid,
            event: publicEventJson(db, findPublicEvent(db, eventId), locale),
            status,
          });
        }

        const session = requireSession(db, req);

        if (path === "/api/recipes" || path.startsWith("/api/recipes/")) {
          return await recipesRoute({
            db, req, path, url, session,
            readJson: () => readJson(req),
            requireCsrf: () => requireCsrf(req, session),
            json: (_r, status, payload) => json(res, status, payload),
            HttpError,
          });
        }

        if (path.startsWith("/api/agriculture/")) {
          return await agricultureRoute({
            db, req, path, url, session,
            localDay: agricultureDay(req.headers["x-parcos-time-zone"]),
            localizeCrop: (crop) => localizedCrop(db, crop),
            saveCropText: (record, before) => saveCropText(db, record, before, locale),
            bedAccess: (id) => requireBedAccess(findBed(db, id), session),
            requireWrite: () => requireCsrf(req, session),
            batchHarvests: (id) => selectHarvests(db, { batchId: id }, locale, session),
            canonicalBatchUrl: (id) => (configuredBaseUrl || requestOrigin(req, baseUrl, trustProxy)) + "/#/batches/" + id,
            createOperationTask: (body) => insertTask(db, taskInput(db, body), session, locale),
            operationTaskDescription(template) {
              return [
                [localeText(locale, "Sécurité", "Veiligheid", "Safety"), template.safety],
                [localeText(locale, "Critères de fin", "Afrondcriteria", "Completion criteria"), template.completion],
                [localeText(locale, "Instructions", "Instructies", "Instructions"), template.instructions],
                [localeText(locale, "Matériel", "Materialen", "Materials"), template.materials.join(", ")],
                [localeText(locale, "Outils", "Gereedschap", "Tools"), template.tools.join(", ")],
              ].filter(([, value]) => value).map(([label, value]) => label + " · " + value).join("\n");
            },
            recordBatchActivity(bedId, kind) {
              const body = localeText(locale, "Opération de culture enregistrée", "Teelthandeling vastgelegd", "Cultivation operation recorded");
              const result = db.prepare("insert into activities (bed_id, member_id, activity_type, note, created_at) values (?, ?, ?, ?, ?)")
                .run(bedId, session.member.id, `cultivation_${kind}`, body, now());
              registerLocalizedEntity(db, "activity", Number(result.lastInsertRowid), { note: body }, locale);
            },
            authorize() {
              requireCoordinator(session);
              if (req.method !== "GET") requireCsrf(req, session);
            },
            readJson: () => readJson(req),
            json: (status, value) => json(res, status, value),
            text: (status, body, type, headers) => text(res, status, body, type, headers),
          });
        }

        if (req.method === "GET" && path === "/api/me") {
          return json(res, 200, { member: session.member, csrfToken: session.csrfToken, branding: brandingJson(db), ...setupInfo(db) });
        }

        if (req.method === "GET" && path === "/api/notifications/preferences") {
          return json(res, 200, {
            preferences: notificationPreferenceJson(db, session.member.id),
            publicKey: vapidDetails.publicKey,
          });
        }

        if (req.method === "PATCH" && path === "/api/notifications/preferences") {
          requireCsrf(req, session);
          const values = notificationPreferenceInput(await readJson(req));
          const timestamp = now();
          db.prepare(`insert into notification_preferences
            (member_id, enabled, frequency, delivery_time, time_zone, include_feed_posts, include_feed_replies,
              last_digest_at, last_digest_date, created_at, updated_at)
            values (?, 0, 'daily', ?, ?, ?, ?, ?, null, ?, ?)
            on conflict(member_id) do update set delivery_time = excluded.delivery_time, time_zone = excluded.time_zone,
              include_feed_posts = excluded.include_feed_posts, include_feed_replies = excluded.include_feed_replies,
              updated_at = excluded.updated_at`)
            .run(session.member.id, values.deliveryTime, values.timeZone, Number(values.feedPosts), Number(values.feedReplies),
              timestamp, timestamp, timestamp);
          return json(res, 200, { preferences: notificationPreferenceJson(db, session.member.id) });
        }

        if (req.method === "POST" && path === "/api/notifications/subscriptions") {
          requireCsrf(req, session);
          const subscription = pushSubscriptionInput(await readJson(req));
          const existing = db.prepare("select member_id from push_subscriptions where endpoint = ?").get(subscription.endpoint);
          if (existing && existing.member_id !== session.member.id) {
            throw new HttpError(409, "Cet appareil est déjà lié à un autre profil ParcOS.");
          }
          const timestamp = now();
          db.exec("begin immediate");
          try {
            db.prepare(`insert into push_subscriptions
              (member_id, endpoint, p256dh, auth, expiration_time, created_at, updated_at)
              values (?, ?, ?, ?, ?, ?, ?)
              on conflict(endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth,
                expiration_time = excluded.expiration_time, updated_at = excluded.updated_at`)
              .run(session.member.id, subscription.endpoint, subscription.p256dh, subscription.auth,
                subscription.expirationTime, timestamp, timestamp);
            db.prepare(`insert into notification_preferences
              (member_id, enabled, frequency, delivery_time, time_zone, include_feed_posts, include_feed_replies,
                last_digest_at, last_digest_date, created_at, updated_at)
              values (?, 1, 'daily', ?, ?, 1, 1, ?, null, ?, ?)
              on conflict(member_id) do update set enabled = 1,
                last_digest_at = case when notification_preferences.enabled = 0 then excluded.last_digest_at else notification_preferences.last_digest_at end,
                last_digest_date = case when notification_preferences.enabled = 0 then null else notification_preferences.last_digest_date end,
                updated_at = excluded.updated_at`)
              .run(session.member.id, DEFAULT_NOTIFICATION_TIME, DEFAULT_NOTIFICATION_TIME_ZONE, timestamp, timestamp, timestamp);
            db.exec("commit");
          } catch (error) {
            db.exec("rollback");
            throw error;
          }
          return json(res, 201, {
            preferences: notificationPreferenceJson(db, session.member.id),
            subscriptionCount: Number(db.prepare("select count(*) as count from push_subscriptions where member_id = ?")
              .get(session.member.id).count),
          });
        }

        if (req.method === "DELETE" && path === "/api/notifications/subscriptions") {
          requireCsrf(req, session);
          await readJson(req);
          const timestamp = now();
          db.exec("begin immediate");
          try {
            db.prepare("delete from push_subscriptions where member_id = ?").run(session.member.id);
            db.prepare(`update notification_preferences
              set enabled = 0, last_digest_at = ?, last_digest_date = null, updated_at = ? where member_id = ?`)
              .run(timestamp, timestamp, session.member.id);
            db.exec("commit");
          } catch (error) {
            db.exec("rollback");
            throw error;
          }
          return json(res, 200, { preferences: notificationPreferenceJson(db, session.member.id), subscriptionCount: 0 });
        }

        if (req.method === "GET" && path === "/api/feed") {
          const rows = db.prepare(`select post.*, member.display_name as author_name, member.avatar_path as author_avatar_path
            from feed_posts post left join members member on member.id = post.author_id
            order by post.created_at desc, post.id desc limit 30`).all();
          return json(res, 200, { posts: rows.map((row) => feedPostJson(db, row, session)), unreadCount: feedUnreadCount(db, session) });
        }

        if (req.method === "POST" && path === "/api/feed/read") {
          requireCsrf(req, session);
          const timestamp = now();
          db.prepare(`insert into feed_read_state (member_id, last_read_at, updated_at) values (?, ?, ?)
            on conflict(member_id) do update set last_read_at = excluded.last_read_at, updated_at = excluded.updated_at`)
            .run(session.member.id, timestamp, timestamp);
          return json(res, 200, { unreadCount: 0, readAt: timestamp });
        }

        if (req.method === "POST" && path === "/api/feed") {
          requireCsrf(req, session);
          const body = await readJson(req);
          const postBody = feedText(body.body, 4000, "La publication");
          const postType = body.type ?? "update";
          if (!["update", "question", "announcement"].includes(postType)) throw new HttpError(400, "Type de publication invalide.");
          if (postType === "announcement" && !["coordinator", "admin"].includes(session.member.role)) {
            throw new HttpError(403, "Accès coordinateur requis pour publier une annonce.");
          }
          const photo = body.dataUrl ? photoData(body.dataUrl, FEED_PHOTO_BYTES) : null;
          const timestamp = now();
          const filename = photo ? `feed-${Date.now()}-${randomBytes(12).toString("hex")}.${photo.extension}` : null;
          const filePath = filename ? join(uploadsDir, filename) : null;
          if (filePath) writeFileSync(filePath, photo.bytes, { flag: "wx", mode: 0o600 });
          try {
            const result = db.prepare(`insert into feed_posts
              (post_type, body, image_path, image_content_type, author_id, created_at, updated_at)
              values (?, ?, ?, ?, ?, ?, ?)`).run(postType, postBody, filename, photo?.contentType ?? null,
              session.member.id, timestamp, timestamp);
            return json(res, 201, { post: feedPostJson(db, findFeedPost(db, Number(result.lastInsertRowid)), session) });
          } catch (error) {
            if (filePath) rmSync(filePath, { force: true });
            throw error;
          }
        }

        const feedReplyCreateMatch = /^\/api\/feed\/posts\/(\d+)\/replies$/.exec(path);
        if (feedReplyCreateMatch && req.method === "POST") {
          requireCsrf(req, session);
          const postId = Number(feedReplyCreateMatch[1]);
          findFeedPost(db, postId);
          const body = await readJson(req);
          const replyBody = feedText(body.body, 2000, "La réponse");
          const timestamp = now();
          db.prepare(`insert into feed_replies (post_id, body, author_id, created_at, updated_at)
            values (?, ?, ?, ?, ?)`).run(postId, replyBody, session.member.id, timestamp, timestamp);
          return json(res, 201, { post: feedPostJson(db, findFeedPost(db, postId), session) });
        }

        const feedPostMatch = /^\/api\/feed\/posts\/(\d+)$/.exec(path);
        if (feedPostMatch && ["PATCH", "DELETE"].includes(req.method)) {
          requireCsrf(req, session);
          const postId = Number(feedPostMatch[1]);
          const before = findFeedPost(db, postId);
          requireFeedManager(before, session);
          if (req.method === "DELETE") {
            db.prepare("delete from feed_posts where id = ?").run(postId);
            if (/^feed-\d+-[a-f0-9]{24}\.(?:jpg|png|webp)$/.test(before.image_path ?? "")) {
              rmSync(join(uploadsDir, before.image_path), { force: true });
            }
            return json(res, 200, { ok: true });
          }
          if (before.post_type === "announcement" && !["coordinator", "admin"].includes(session.member.role)) {
            throw new HttpError(403, "Accès coordinateur requis pour modifier une annonce.");
          }
          const body = await readJson(req);
          const postBody = feedText(body.body, 4000, "La publication");
          const postType = body.type ?? before.post_type;
          if (!["update", "question", "announcement"].includes(postType)) throw new HttpError(400, "Type de publication invalide.");
          if (postType === "announcement" && !["coordinator", "admin"].includes(session.member.role)) {
            throw new HttpError(403, "Accès coordinateur requis pour publier une annonce.");
          }
          db.prepare("update feed_posts set post_type = ?, body = ?, updated_at = ? where id = ?")
            .run(postType, postBody, now(), postId);
          return json(res, 200, { post: feedPostJson(db, findFeedPost(db, postId), session) });
        }

        const feedReplyMatch = /^\/api\/feed\/replies\/(\d+)$/.exec(path);
        if (feedReplyMatch && ["PATCH", "DELETE"].includes(req.method)) {
          requireCsrf(req, session);
          const replyId = Number(feedReplyMatch[1]);
          const before = findFeedReply(db, replyId);
          requireFeedManager(before, session);
          if (req.method === "DELETE") {
            db.prepare("delete from feed_replies where id = ?").run(replyId);
            return json(res, 200, { ok: true });
          }
          const body = await readJson(req);
          const replyBody = feedText(body.body, 2000, "La réponse");
          db.prepare("update feed_replies set body = ?, updated_at = ? where id = ?").run(replyBody, now(), replyId);
          return json(res, 200, { reply: feedReplyJson(findFeedReply(db, replyId), session) });
        }

        if (path === "/api/public-site-settings" && ["GET", "PATCH"].includes(req.method)) {
          if (session.member.role !== "admin") throw new HttpError(403, "Accès administrateur requis.");
          if (req.method === "GET") return json(res, 200, { settings: publicSiteSettings(db) });
          requireCsrf(req, session);
          const body = await readJson(req);
          const contentLocale = localeValue(body.locale ?? locale);
          const title = String(body.title ?? "").trim().slice(0, 180);
          const philosophy = String(body.philosophy ?? "").trim().slice(0, 5000);
          const timestamp = now();
          db.exec("begin immediate");
          try {
            setAppMeta(db, "public_site_enabled", body.enabled ? "true" : "false", timestamp);
            setAppMeta(db, `public_site_title_${contentLocale}`, title, timestamp);
            setAppMeta(db, `public_site_philosophy_${contentLocale}`, philosophy, timestamp);
            db.exec("commit");
          } catch (error) {
            db.exec("rollback");
            throw error;
          }
          return json(res, 200, { settings: publicSiteSettings(db), site: publicSiteJson(db, contentLocale) });
        }

        const brandingApiMatch = /^\/api\/branding\/(login|today|event|public)$/.exec(path);
        if (brandingApiMatch && ["POST", "DELETE"].includes(req.method)) {
          requireCsrf(req, session);
          if (session.member.role !== "admin") throw new HttpError(403, "Accès administrateur requis.");
          const kind = brandingApiMatch[1];
          const key = `branding_${kind}`;
          const previous = db.prepare("select value from app_meta where key = ?").get(key)?.value ?? null;
          if (req.method === "DELETE") {
            db.prepare("delete from app_meta where key = ?").run(key);
            if (previous) rmSync(join(uploadsDir, previous), { force: true });
            return json(res, 200, { branding: brandingJson(db) });
          }
          const body = await readJson(req);
          const photo = photoData(body.dataUrl);
          const filename = `branding-${kind}-${Date.now()}-${randomBytes(5).toString("hex")}.${photo.extension}`;
          const filePath = join(uploadsDir, filename);
          writeFileSync(filePath, photo.bytes, { flag: "wx" });
          try {
            db.prepare(`insert into app_meta (key, value, updated_at) values (?, ?, ?)
              on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at`).run(key, filename, now());
          } catch (error) {
            rmSync(filePath, { force: true });
            throw error;
          }
          if (previous && previous !== filename) rmSync(join(uploadsDir, previous), { force: true });
          return json(res, 200, { branding: brandingJson(db) });
        }

        if (req.method === "POST" && path === "/api/setup") {
          requireCsrf(req, session);
          if (session.member.role !== "admin") throw new HttpError(403, "Accès administrateur requis.");
          if (!setupInfo(db).setupRequired) throw new HttpError(409, "La configuration initiale est déjà terminée.");
          const body = await readJson(req);
          const parcName = String(body.parcName ?? "").trim().slice(0, 100);
          if (parcName.length < 2) throw new HttpError(400, "Le nom du parc est requis.");
          if (!Array.isArray(body.areas) || body.areas.length < 1 || body.areas.length > 20) {
            throw new HttpError(400, "Ajoutez entre 1 et 20 lieux à gérer.");
          }
          const areas = body.areas.map((area) => areaInput(area));
          if (new Set(areas.map((area) => area.slug)).size !== areas.length || new Set(areas.map((area) => area.codePrefix)).size !== areas.length) {
            throw new HttpError(400, "Chaque lieu doit avoir un nom et un préfixe uniques.");
          }
          const timestamp = now();
          db.exec("begin immediate");
          try {
            const insert = db.prepare(`insert into garden_areas
              (name, slug, code_prefix, description, location_hint, members_can_access, sort_order, created_at, updated_at)
              values (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
            areas.forEach((area, index) => {
              const created = insert.run(area.name, area.slug, area.codePrefix, area.description, area.locationHint,
                area.membersCanAccess ? 1 : 0, index + 1, timestamp, timestamp);
              registerLocalizedEntity(db, "area", Number(created.lastInsertRowid), {
                name: area.name, description: area.description, location_hint: area.locationHint,
              }, locale, timestamp);
            });
            db.prepare(`insert into app_meta (key, value, updated_at) values ('parc_name', ?, ?)
              on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at`).run(parcName, timestamp);
            db.exec("commit");
          } catch (error) {
            db.exec("rollback");
            if (String(error.message).includes("UNIQUE constraint failed")) throw new HttpError(409, "Les lieux doivent avoir des noms et préfixes uniques.");
            throw error;
          }
          return json(res, 201, { ...setupInfo(db) });
        }

        if (req.method === "POST" && path === "/api/auth/logout") {
          requireCsrf(req, session);
          db.prepare("delete from sessions where token_hash = ?").run(session.tokenHash);
          return json(res, 200, { ok: true }, { "Set-Cookie": clearSessionCookie(req, secureCookies, trustProxy), "Clear-Site-Data": '"cache", "storage"' });
        }

        if (req.method === "PATCH" && path === "/api/profile") {
          requireCsrf(req, session);
          const body = await readJson(req);
          const displayName = cleanDisplayName(body.displayName);
          const locale = ["fr", "nl", "en"].includes(body.preferredLocale) ? body.preferredLocale : "fr";
          const bio = String(body.bio ?? "").trim().slice(0, 400) || null;
          const timestamp = now();
          if (body.newPassword && !passwordMatches(String(body.currentPassword ?? ""),
            db.prepare("select password_hash from members where id = ?").get(session.member.id).password_hash)) {
            throw new HttpError(403, "Le mot de passe actuel est incorrect.");
          }
          db.prepare("update members set display_name = ?, preferred_locale = ?, bio = ?, updated_at = ? where id = ?")
            .run(displayName, locale, bio, timestamp, session.member.id);
          if (body.newPassword) {
            const password = validatePassword(body.newPassword);
            db.prepare("update members set password_hash = ?, updated_at = ? where id = ?")
              .run(passwordHash(password), timestamp, session.member.id);
          }
          const row = db.prepare("select * from members where id = ?").get(session.member.id);
          return json(res, 200, { member: memberJson(row) });
        }

        if (req.method === "POST" && path === "/api/profile/avatar") {
          requireCsrf(req, session);
          const body = await readJson(req);
          const photo = photoData(body.dataUrl, AVATAR_BYTES);
          const filename = `avatar-${session.member.id}-${randomBytes(12).toString("hex")}.${photo.extension}`;
          const filePath = join(uploadsDir, filename);
          const current = db.prepare("select avatar_path from members where id = ?").get(session.member.id);
          writeFileSync(filePath, photo.bytes, { flag: "wx", mode: 0o600 });
          try {
            db.prepare("update members set avatar_path = ?, updated_at = ? where id = ?")
              .run(filename, now(), session.member.id);
          } catch (error) {
            rmSync(filePath, { force: true });
            throw error;
          }
          if (current?.avatar_path && /^avatar-\d+-[a-f0-9]{24}\.(?:jpg|png|webp)$/.test(current.avatar_path)) {
            rmSync(join(uploadsDir, current.avatar_path), { force: true });
          }
          return json(res, 200, { member: memberJson(db.prepare("select * from members where id = ?").get(session.member.id)) });
        }

        if (req.method === "GET" && path === "/api/members") {
          requireCoordinator(session);
          const rows = db.prepare("select id, username, display_name, role, preferred_locale, bio, avatar_path, created_at from members order by display_name collate nocase").all();
          return json(res, 200, { members: rows.map(memberJson) });
        }

        if (req.method === "GET" && path === "/api/admin/system-info") {
          if (session.member.role !== "admin") throw new HttpError(403, "Accès administrateur requis.");
          const schemaRow = db.prepare("select max(version) as version from schema_migrations").get();
          const schemaVersion = Number.isInteger(schemaRow?.version) ? schemaRow.version : null;
          const uptimeSeconds = Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
          return json(res, 200, {
            system: {
              version: buildVersion,
              commit: buildCommit,
              builtAt: parsedBuildTime,
              buildId,
              schemaVersion,
              uptimeSeconds,
            },
          });
        }

        if (req.method === "POST" && path === "/api/backups/complete") {
          requireCsrf(req, session);
          if (session.member.role !== "admin") throw new HttpError(403, "Accès administrateur requis.");
          const body = await readJson(req);
          const member = db.prepare("select password_hash from members where id = ?").get(session.member.id);
          if (!passwordMatches(String(body.currentPassword ?? ""), member?.password_hash)) {
            throw new HttpError(403, "Le mot de passe actuel est incorrect.");
          }
          if (backupInProgress || activeWrites > 0) throw new HttpError(409, "Une autre sauvegarde ou écriture est déjà en cours.");
          backupInProgress = true;
          writesBlockedForBackup = true;
          let completedBackup = null;
          try {
            completedBackup = await createCompleteBackup({
              db,
              dataDir,
              uploadsDir,
              appVersion: APP_VERSION,
              onStaged() {
                writesBlockedForBackup = false;
              },
            });
            const size = statSync(completedBackup.archivePath).size;
            res.writeHead(200, {
              "Content-Type": "application/gzip",
              "Content-Length": size,
              "Content-Disposition": `attachment; filename="${completedBackup.filename}"`,
              "Cache-Control": "no-store",
            });
            await pipeline(createReadStream(completedBackup.archivePath), res);
            return;
          } finally {
            writesBlockedForBackup = false;
            backupInProgress = false;
            if (completedBackup?.workDir) rmSync(completedBackup.workDir, { recursive: true, force: true });
          }
        }

        if (req.method === "GET" && path === "/api/translations/export") {
          requireCoordinator(session);
          const payload = pendingTranslationExport(db);
          const body = `${JSON.stringify(payload, null, 2)}\n`;
          const stamp = payload.exportedAt.replace(/[:.]/g, "-");
          return text(res, 200, body, "application/json; charset=utf-8", {
            "Content-Disposition": `attachment; filename=parcos-translations-${stamp}.json`,
          });
        }

        if (req.method === "POST" && path === "/api/translations/import") {
          requireCsrf(req, session);
          requireCoordinator(session);
          return json(res, 200, importTranslations(db, await readJson(req)));
        }

        if (req.method === "POST" && path === "/api/import") {
          requireCsrf(req, session);
          if (session.member.role !== "admin") throw new HttpError(403, "Accès administrateur requis.");
          const body = await readJson(req);
          return json(res, 200, importRows(db, body.rows, session.member.id, locale));
        }

        if (req.method === "POST" && path === "/api/invites") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const body = await readJson(req);
          const requestedRole = body.role === "coordinator" ? "coordinator" : "member";
          if (requestedRole === "coordinator" && session.member.role !== "admin") throw new HttpError(403, "Seul un administrateur peut inviter un coordinateur.");
          const token = randomBytes(24).toString("base64url");
          const expiresAt = new Date(Date.now() + 7 * 86400_000).toISOString();
          db.prepare("insert into invites (token_hash, role, created_by, expires_at, created_at) values (?, ?, ?, ?, ?)")
            .run(sha256(token), requestedRole, session.member.id, expiresAt, now());
          return json(res, 201, { inviteUrl: `${requestOrigin(req, baseUrl, trustProxy)}/?invite=${encodeURIComponent(token)}`, expiresAt });
        }

        const memberRoleMatch = /^\/api\/members\/(\d+)\/role$/.exec(path);
        if (memberRoleMatch && req.method === "PATCH") {
          requireCsrf(req, session);
          if (session.member.role !== "admin") throw new HttpError(403, "Accès administrateur requis.");
          const memberId = Number(memberRoleMatch[1]);
          const target = db.prepare("select * from members where id = ?").get(memberId);
          if (!target) throw new HttpError(404, "Membre introuvable.");
          if (target.role === "admin") throw new HttpError(400, "Le rôle administrateur ne peut pas être modifié ici.");
          const body = await readJson(req);
          const role = String(body.role ?? "");
          if (!("member" === role || "coordinator" === role)) throw new HttpError(400, "Type de membre invalide.");
          db.prepare("update members set role = ?, updated_at = ? where id = ?").run(role, now(), memberId);
          return json(res, 200, { member: memberJson(db.prepare("select * from members where id = ?").get(memberId)) });
        }

        const resetMatch = /^\/api\/members\/(\d+)\/reset-link$/.exec(path);
        if (resetMatch && req.method === "POST") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const memberId = Number(resetMatch[1]);
          const target = db.prepare("select * from members where id = ?").get(memberId);
          if (!target) throw new HttpError(404, "Membre introuvable.");
          if (target.role !== "member" && session.member.role !== "admin") throw new HttpError(403, "Seul un administrateur peut renouveler cet accès.");
          const token = randomBytes(24).toString("base64url");
          const expiresAt = new Date(Date.now() + 24 * 3600_000).toISOString();
          db.prepare("insert into access_resets (token_hash, member_id, created_by, expires_at, created_at) values (?, ?, ?, ?, ?)")
            .run(sha256(token), memberId, session.member.id, expiresAt, now());
          return json(res, 201, { resetUrl: `${requestOrigin(req, baseUrl, trustProxy)}/?reset=${encodeURIComponent(token)}`, expiresAt });
        }

        if (req.method === "GET" && path === "/api/events") {
          const coordinator = ["coordinator", "admin"].includes(session.member.role);
          const events = eventSelect(db, session.member.id)
            .filter((event) => coordinator || (event.state !== "draft" && ["members", "public"].includes(event.audience)))
            .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
            .map((event) => localizedEventJson(db, event, eventAttendees(db, event.id), locale));
          return json(res, 200, { events });
        }

        if (req.method === "POST" && path === "/api/events") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const values = eventInput(await readJson(req));
          const timestamp = now();
          const result = db.prepare(`insert into events
            (title, description, location, event_type, state, audience, starts_at, ends_at, capacity, accessibility_note, preparation_note, created_by, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(values.title, values.description, values.location, values.type, values.state, values.audience, values.startsAt, values.endsAt,
              values.capacity, values.accessibilityNote, values.preparationNote, session.member.id, timestamp, timestamp);
          const eventId = Number(result.lastInsertRowid);
          registerLocalizedEntity(db, "event", eventId, {
            title: values.title, description: values.description, location: values.location,
            accessibility_note: values.accessibilityNote, preparation_note: values.preparationNote,
          }, locale, timestamp);
          return json(res, 201, { event: localizedEventJson(db, findEvent(db, eventId, session.member.id), eventAttendees(db, eventId), locale) });
        }

        const eventCalendarMatch = /^\/api\/events\/(\d+)\/calendar\.ics$/.exec(path);
        if (eventCalendarMatch && req.method === "GET") {
          const event = localizedRow(db, "event", findEvent(db, Number(eventCalendarMatch[1]), session.member.id), locale);
          if ((event.state === "draft" || event.audience === "coordinators") && !["coordinator", "admin"].includes(session.member.role)) throw new HttpError(404, "Événement introuvable.");
          const body = eventCalendar(event, requestOrigin(req, baseUrl, trustProxy));
          return text(res, 200, body, "text/calendar; charset=utf-8", { "Content-Disposition": `attachment; filename=parcos-${event.id}.ics` });
        }

        const eventRegistrationMatch = /^\/api\/events\/(\d+)\/registration$/.exec(path);
        if (eventRegistrationMatch && req.method === "POST") {
          requireCsrf(req, session);
          const eventId = Number(eventRegistrationMatch[1]);
          const event = findEvent(db, eventId, session.member.id);
          if (event.state !== "published") throw new HttpError(409, "Les inscriptions ne sont pas ouvertes pour cet événement.");
          if (event.audience === "coordinators" && !["coordinator", "admin"].includes(session.member.role)) throw new HttpError(403, "Cet événement est réservé aux coordinateurs.");
          const counts = registrationCounts(await readJson(req));
          const occupied = occupiedSeats(db, eventId, session.member.id);
          const status = event.capacity !== null && occupied + counts.partySize > event.capacity ? "waitlisted" : "going";
          const timestamp = now();
          db.prepare(`insert into event_registrations
            (event_id, member_id, adults, teenagers, children, young_children, status, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?)
            on conflict(event_id, member_id) do update set adults = excluded.adults, teenagers = excluded.teenagers,
              children = excluded.children, young_children = excluded.young_children, status = excluded.status, updated_at = excluded.updated_at`)
            .run(eventId, session.member.id, counts.adults, counts.teenagers, counts.children, counts.youngChildren, status, timestamp, timestamp);
          rebalanceWaitlist(db, eventId);
          return json(res, 200, { event: localizedEventJson(db, findEvent(db, eventId, session.member.id), eventAttendees(db, eventId), locale) });
        }

        if (eventRegistrationMatch && req.method === "DELETE") {
          requireCsrf(req, session);
          const eventId = Number(eventRegistrationMatch[1]);
          findEvent(db, eventId, session.member.id);
          db.prepare("update event_registrations set status = 'cancelled', updated_at = ? where event_id = ? and member_id = ?")
            .run(now(), eventId, session.member.id);
          rebalanceWaitlist(db, eventId);
          return json(res, 200, { event: localizedEventJson(db, findEvent(db, eventId, session.member.id), eventAttendees(db, eventId), locale) });
        }

        const eventMatch = /^\/api\/events\/(\d+)$/.exec(path);
        if (eventMatch && req.method === "GET") {
          const eventId = Number(eventMatch[1]);
          const event = findEvent(db, eventId, session.member.id);
          const coordinator = ["coordinator", "admin"].includes(session.member.role);
          if (!coordinator && (event.state === "draft" || event.audience === "coordinators")) throw new HttpError(404, "Événement introuvable.");
          const registrations = eventAttendees(db, eventId);
          return json(res, 200, { event: localizedEventJson(db, event, registrations, locale), registrations });
        }

        if (eventMatch && req.method === "PATCH") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const eventId = Number(eventMatch[1]);
          const before = findEvent(db, eventId, session.member.id);
          const values = eventInput(await readJson(req), localizedRow(db, "event", before, locale));
          const timestamp = now();
          const submitted = {
            title: values.title, description: values.description, location: values.location,
            accessibility_note: values.accessibilityNote, preparation_note: values.preparationNote,
          };
          db.exec("begin immediate");
          try {
            const canonical = localizedUpdateValues(db, "event", eventId, before, submitted, locale, timestamp);
            db.prepare(`update events set title = ?, description = ?, location = ?, event_type = ?, state = ?, audience = ?,
              starts_at = ?, ends_at = ?, capacity = ?, accessibility_note = ?, preparation_note = ?, updated_at = ? where id = ?`)
              .run(canonical.title, canonical.description, canonical.location, values.type, values.state, values.audience, values.startsAt, values.endsAt,
                values.capacity, canonical.accessibility_note, canonical.preparation_note, timestamp, eventId);
            db.exec("commit");
          } catch (error) {
            db.exec("rollback");
            throw error;
          }
          rebalanceWaitlist(db, eventId);
          return json(res, 200, { event: localizedEventJson(db, findEvent(db, eventId, session.member.id), eventAttendees(db, eventId), locale) });
        }

        if (req.method === "GET" && path === "/api/tasks") {
          const tasks = taskSelect(db)
            .filter((task) => taskIsVisible(db, task, session))
            .sort((a, b) => {
              const activeA = ["open", "claimed"].includes(a.status) ? 0 : 1;
              const activeB = ["open", "claimed"].includes(b.status) ? 0 : 1;
              if (activeA !== activeB) return activeA - activeB;
              if (a.priority !== b.priority) return a.priority === "urgent" ? -1 : 1;
              if (a.claimed_by === session.member.id && b.claimed_by !== session.member.id) return -1;
              if (b.claimed_by === session.member.id && a.claimed_by !== session.member.id) return 1;
              return (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999") || b.created_at.localeCompare(a.created_at);
            })
            .map((task) => localizedTaskJson(db, task, locale));
          return json(res, 200, { tasks });
        }

        if (req.method === "POST" && path === "/api/tasks") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const values = taskInput(db, await readJson(req));
          db.exec("begin immediate");
          try {
            const taskId = insertTask(db, values, session, locale);
            db.exec("commit");
            return json(res, 201, { task: localizedTaskJson(db, findTask(db, taskId, session), locale) });
          } catch (error) {
            db.exec("rollback");
            throw error;
          }
        }

        const taskActionMatch = /^\/api\/tasks\/(\d+)\/(claim|complete)$/.exec(path);
        if (taskActionMatch && req.method === "POST") {
          requireCsrf(req, session);
          const taskId = Number(taskActionMatch[1]);
          const action = taskActionMatch[2];
          const before = findTask(db, taskId, session);
          const coordinator = ["coordinator", "admin"].includes(session.member.role);
          const timestamp = now();
          if (action === "claim") {
            if (before.status === "claimed" && before.claimed_by === session.member.id) {
              return json(res, 200, { task: localizedTaskJson(db, before, locale) });
            }
            if (before.status !== "open") throw new HttpError(409, "Cette tâche n’est plus disponible.");
            const result = db.prepare(`update tasks set status = 'claimed', claimed_by = ?, claimed_at = ?,
              completed_by = null, completed_at = null, updated_at = ? where id = ? and status = 'open'`)
              .run(session.member.id, timestamp, timestamp, taskId);
            if (result.changes !== 1) throw new HttpError(409, "Cette tâche vient d’être réclamée.");
          } else {
            if (before.status === "done") return json(res, 200, { task: localizedTaskJson(db, before, locale) });
            if (!["open", "claimed"].includes(before.status)) throw new HttpError(409, "Cette tâche ne peut pas être terminée.");
            if (before.status === "claimed" && before.claimed_by !== session.member.id && !coordinator) {
              throw new HttpError(409, "Cette tâche est attribuée à un autre membre.");
            }
            db.prepare(`update tasks set status = 'done', claimed_by = coalesce(claimed_by, ?),
              claimed_at = coalesce(claimed_at, ?), completed_by = ?, completed_at = ?, updated_at = ? where id = ?`)
              .run(session.member.id, timestamp, session.member.id, timestamp, timestamp, taskId);
          }
          return json(res, 200, { task: localizedTaskJson(db, findTask(db, taskId, session), locale) });
        }

        const taskMatch = /^\/api\/tasks\/(\d+)$/.exec(path);
        if (taskMatch && req.method === "PATCH") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const taskId = Number(taskMatch[1]);
          const before = findTask(db, taskId, session);
          const body = await readJson(req);
          const values = taskInput(db, body, before);
          let claimedBy = before.claimed_by ?? null;
          let claimedAt = before.claimed_at ?? null;
          let completedBy = before.completed_by ?? null;
          let completedAt = before.completed_at ?? null;
          const timestamp = now();
          if (values.status === "open") {
            claimedBy = null; claimedAt = null; completedBy = null; completedAt = null;
          } else if (values.status === "claimed") {
            claimedBy = body.claimedById === undefined ? (claimedBy ?? session.member.id) : Number(body.claimedById);
            if (!Number.isInteger(claimedBy) || !db.prepare("select id from members where id = ?").get(claimedBy)) {
              throw new HttpError(400, "Membre attribué invalide.");
            }
            claimedAt ||= timestamp; completedBy = null; completedAt = null;
          } else if (values.status === "done") {
            claimedBy ||= session.member.id; claimedAt ||= timestamp; completedBy ||= session.member.id; completedAt ||= timestamp;
          } else {
            claimedBy = null; claimedAt = null; completedBy = null; completedAt = null;
          }
          db.exec("begin immediate");
          try {
            const canonical = localizedUpdateValues(db, "task", taskId, before,
              { title: values.title, description: values.description }, locale, timestamp);
            db.prepare(`update tasks set title = ?, description = ?, status = ?, priority = ?, due_at = ?,
              area_id = ?, bed_id = ?, event_id = ?, claimed_by = ?, completed_by = ?, claimed_at = ?, completed_at = ?, updated_at = ?
              where id = ?`).run(canonical.title, canonical.description, values.status, values.priority, values.dueAt,
              values.areaId, values.bedId, values.eventId, claimedBy, completedBy, claimedAt, completedAt, timestamp, taskId);
            db.exec("commit");
          } catch (error) {
            db.exec("rollback");
            throw error;
          }
          return json(res, 200, { task: localizedTaskJson(db, findTask(db, taskId, session), locale) });
        }

        if (req.method === "GET" && path === "/api/areas") {
          const coordinator = ["coordinator", "admin"].includes(session.member.role);
          const rows = db.prepare(`select a.*, (select count(*) from beds b where b.area_id = a.id) as bed_count
            from garden_areas a where ? = 1 or a.members_can_access = 1 order by a.sort_order, a.name collate nocase`).all(coordinator ? 1 : 0);
          return json(res, 200, { areas: rows.map((row) => localizedAreaJson(db, row, locale)) });
        }

        if (req.method === "POST" && path === "/api/areas") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const values = areaInput(await readJson(req));
          const timestamp = now();
          const sortOrder = Number(db.prepare("select coalesce(max(sort_order), 0) + 1 as next from garden_areas").get().next);
          try {
            const result = db.prepare(`insert into garden_areas
              (name, slug, code_prefix, description, location_hint, members_can_access, sort_order, created_at, updated_at)
              values (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
              .run(values.name, values.slug, values.codePrefix, values.description, values.locationHint, values.membersCanAccess ? 1 : 0, sortOrder, timestamp, timestamp);
            const areaId = Number(result.lastInsertRowid);
            registerLocalizedEntity(db, "area", areaId, {
              name: values.name, description: values.description, location_hint: values.locationHint,
            }, locale, timestamp);
            return json(res, 201, { area: localizedAreaJson(db, findArea(db, areaId), locale) });
          } catch (error) {
            if (String(error.message).includes("UNIQUE constraint failed")) throw new HttpError(409, "Ce nom ou ce préfixe est déjà utilisé.");
            throw error;
          }
        }

        const areaMatch = /^\/api\/areas\/(\d+)$/.exec(path);
        if (areaMatch && req.method === "PATCH") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const areaId = Number(areaMatch[1]);
          const before = findArea(db, areaId);
          const values = areaInput(await readJson(req), localizedRow(db, "area", before, locale));
          const timestamp = now();
          db.exec("begin immediate");
          try {
            const canonical = localizedUpdateValues(db, "area", areaId, before, {
              name: values.name, description: values.description, location_hint: values.locationHint,
            }, locale, timestamp);
            const sourceEdit = localeValue(locale) === db.prepare(`select source_locale from localized_content
              where entity_type = 'area' and entity_id = ? and field = 'name'`).get(areaId)?.source_locale;
            db.prepare(`update garden_areas set name = ?, slug = ?, code_prefix = ?, description = ?, location_hint = ?,
              members_can_access = ?, updated_at = ? where id = ?`)
              .run(canonical.name, sourceEdit ? values.slug : before.slug, values.codePrefix, canonical.description, canonical.location_hint,
                values.membersCanAccess ? 1 : 0, timestamp, areaId);
            if (canonical.name !== before.name) db.prepare("update beds set garden = ?, updated_at = ? where area_id = ?").run(canonical.name, timestamp, areaId);
            db.exec("commit");
          } catch (error) {
            db.exec("rollback");
            if (String(error.message).includes("UNIQUE constraint failed")) throw new HttpError(409, "Ce nom ou ce préfixe est déjà utilisé.");
            throw error;
          }
          return json(res, 200, { area: localizedAreaJson(db, findArea(db, areaId), locale) });
        }

        const areaBedsMatch = /^\/api\/areas\/(\d+)\/beds$/.exec(path);
        if (areaBedsMatch && req.method === "POST") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const areaId = Number(areaBedsMatch[1]);
          const area = findArea(db, areaId);
          const body = await readJson(req);
          const suggestedNumber = Number(db.prepare("select coalesce(max(display_number), 0) + 1 as next from beds where area_id = ?").get(areaId).next);
          const number = body.number === undefined || body.number === "" ? suggestedNumber : Number(body.number);
          if (!Number.isInteger(number) || number < 1 || number > 999) throw new HttpError(400, "Le numéro de planche doit être compris entre 1 et 999.");
          const code = String(body.code || `${area.code_prefix}-${String(number).padStart(2, "0")}`).trim().toUpperCase();
          if (!/^[A-Z0-9][A-Z0-9-]{1,15}$/.test(code)) throw new HttpError(400, "Le code de planche est invalide.");
          const status = ["unknown", "ready", "growing", "harvest", "clear", "winter"].includes(body.status) ? body.status : "unknown";
          const value = (key, max) => String(body[key] ?? "").trim().slice(0, max) || null;
          const timestamp = now();
          const sortOrder = Number(db.prepare("select coalesce(max(sort_order), 0) + 1 as next from beds").get().next);
          try {
            const result = db.prepare(`insert into beds
              (area_id, code, display_number, garden, section, location_hint, sort_order, crop, variety, status, note, harvest_note, updated_at)
              values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
              .run(areaId, code, number, area.name, value("section", 120) || area.name, value("locationHint", 240), sortOrder,
                value("crop", 120), value("variety", 120), status, value("note", 1000), value("harvestNote", 1000), timestamp);
            const bedId = Number(result.lastInsertRowid);
            insertBedNote(db, bedId, session.member.id, "garden", body.note, timestamp, locale);
            insertBedNote(db, bedId, session.member.id, "harvest", body.harvestNote, timestamp, locale);
            registerLocalizedEntity(db, "bed", bedId, {
              section: value("section", 120) || area.name, location_hint: value("locationHint", 240), crop: value("crop", 120),
              variety: value("variety", 120), note: value("note", 1000), harvest_note: value("harvestNote", 1000),
            }, locale, timestamp);
            return json(res, 201, { bed: localizedBedJson(db, findBed(db, bedId), locale) });
          } catch (error) {
            if (String(error.message).includes("UNIQUE constraint failed")) throw new HttpError(409, "Ce numéro ou ce code de planche existe déjà dans ce lieu.");
            throw error;
          }
        }

        if (req.method === "GET" && path === "/api/beds") {
          const coordinator = ["coordinator", "admin"].includes(session.member.role);
          const rows = db.prepare(`select b.*, p.path as photo_path, a.members_can_access from beds b
            join garden_areas a on a.id = b.area_id
            left join bed_photos p on p.bed_id = b.id and p.is_cover = 1
            where ? = 1 or a.members_can_access = 1 order by a.sort_order, b.sort_order, b.display_number`).all(coordinator ? 1 : 0);
          return json(res, 200, { beds: rows.map((row) => localizedBedJson(db, row, locale)) });
        }

        if (req.method === "GET" && path === "/api/activities") {
          const coordinator = ["coordinator", "admin"].includes(session.member.role);
          const rows = db.prepare(`select activity.*, member.display_name as member_name,
            bed.code as bed_code, bed.crop as bed_crop
            from activities activity
            join beds bed on bed.id = activity.bed_id
            join garden_areas area on area.id = bed.area_id
            left join members member on member.id = activity.member_id
            where ? = 1 or area.members_can_access = 1
            order by activity.created_at desc, activity.id desc limit 20`).all(coordinator ? 1 : 0);
          return json(res, 200, { activities: rows.map((row) => localizedActivityJson(db, row, locale)) });
        }

        const bedMatch = /^\/api\/beds\/(\d+)$/.exec(path);
        if (bedMatch && req.method === "GET") {
          const bedId = Number(bedMatch[1]);
          const bed = requireBedAccess(findBed(db, bedId), session);
          const photos = db.prepare("select id, path, caption, created_at from bed_photos where bed_id = ? order by is_cover desc, created_at desc").all(bedId)
            .map((photo) => {
              const localized = localizedRow(db, "bed_photo", photo, locale);
              return { id: localized.id, url: `/media/${localized.path}`, caption: localized.caption, createdAt: localized.created_at };
            });
          const harvests = selectHarvests(db, { bedId }, locale, session);
          const notes = db.prepare(`select n.*, m.display_name as member_name
            from bed_notes n left join members m on m.id = n.member_id
            where n.bed_id = ? order by n.created_at desc, n.id desc limit 50`).all(bedId).map((row) => localizedBedNoteJson(db, row, locale));
          const howToVideos = db.prepare("select * from how_to_videos where bed_id = ? order by created_at desc, id desc").all(bedId).map((row) => localizedHowToJson(db, row, locale));
          const activities = db.prepare(`select a.id, a.activity_type, a.note, a.created_at, m.display_name
            from activities a left join members m on m.id = a.member_id where a.bed_id = ? order by a.created_at desc limit 30`).all(bedId)
            .map((activity) => {
              const localized = localizedRow(db, "activity", activity, locale);
              return { id: localized.id, type: localized.activity_type, note: localized.note, createdAt: localized.created_at, memberName: localized.display_name };
            });
          return json(res, 200, { bed: localizedBedJson(db, bed, locale), photos, notes, harvests, howToVideos, activities });
        }

        if (bedMatch && req.method === "PATCH") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const bedId = Number(bedMatch[1]);
          const before = findBed(db, bedId);
          const displayedBefore = localizedRow(db, "bed", before, locale);
          const body = await readJson(req);
          const status = ["unknown", "ready", "growing", "harvest", "clear", "winter"].includes(body.status) ? body.status : before.status;
          const value = (key, fallback, max = 500) => body[key] === undefined ? fallback : (String(body[key] ?? "").trim().slice(0, max) || null);
          const after = {
            crop: value("crop", displayedBefore.crop, 120),
            variety: value("variety", displayedBefore.variety, 120),
            status,
            note: value("note", displayedBefore.note, 1000),
            harvestNote: value("harvestNote", displayedBefore.harvest_note, 1000),
            section: value("section", displayedBefore.section, 120) || displayedBefore.section,
            locationHint: value("locationHint", displayedBefore.location_hint, 240),
          };
          const timestamp = now();
          db.exec("begin immediate");
          try {
            const canonical = localizedUpdateValues(db, "bed", bedId, before, {
              crop: after.crop, variety: after.variety, note: after.note, harvest_note: after.harvestNote,
              section: after.section, location_hint: after.locationHint,
            }, locale, timestamp);
            db.prepare(`update beds set crop = ?, variety = ?, status = ?, note = ?, harvest_note = ?, section = ?, location_hint = ?, updated_at = ? where id = ?`)
              .run(canonical.crop, canonical.variety, after.status, canonical.note, canonical.harvest_note, canonical.section, canonical.location_hint, timestamp, bedId);
            if (canonical.note && canonical.note !== before.note) insertBedNote(db, bedId, session.member.id, "garden", canonical.note, timestamp, locale);
            if (canonical.harvest_note && canonical.harvest_note !== before.harvest_note) insertBedNote(db, bedId, session.member.id, "harvest", canonical.harvest_note, timestamp, locale);
            const summary = String(body.activityNote ?? "").trim().slice(0, 500)
              || localeText(locale, `Mise à jour de ${before.code}`, `Update van ${before.code}`, `Update to ${before.code}`);
            const activity = db.prepare(`insert into activities (bed_id, member_id, activity_type, note, before_json, after_json, created_at)
              values (?, ?, 'bed_updated', ?, ?, ?, ?)`)
              .run(bedId, session.member.id, summary, JSON.stringify(bedJson(before)), JSON.stringify(after), timestamp);
            registerLocalizedEntity(db, "activity", Number(activity.lastInsertRowid), { note: summary }, locale, timestamp);
            db.exec("commit");
          } catch (error) {
            db.exec("rollback");
            throw error;
          }
          return json(res, 200, { bed: localizedBedJson(db, findBed(db, bedId), locale) });
        }

        const logMatch = /^\/api\/beds\/(\d+)\/logs$/.exec(path);
        if (logMatch && req.method === "POST") {
          requireCsrf(req, session);
          const bedId = Number(logMatch[1]);
          const bed = requireBedAccess(findBed(db, bedId), session);
          const body = await readJson(req);
          const type = String(body.type ?? "");
          if (!["work", "watering", "weeding", "clearing", "planting", "mulching", "pruning", "observation", "problem", "harvest", "photo"].includes(type)) {
            throw new HttpError(400, "Type de journal invalide.");
          }
          const note = String(body.note ?? "").trim().slice(0, 600);
          if (!note) throw new HttpError(400, "Ajoutez une courte description.");
          if (type === "photo" && !body.dataUrl) throw new HttpError(400, "Ajoutez une photo.");
          const photo = body.dataUrl ? photoData(body.dataUrl) : null;
          const filename = photo ? `bed-${bedId}-${Date.now()}-${randomBytes(5).toString("hex")}.${photo.extension}` : null;
          const filePath = filename ? join(uploadsDir, filename) : null;
          const timestamp = now();
          if (photo) writeFileSync(filePath, photo.bytes, { flag: "wx" });
          try {
            db.exec("begin immediate");
            if (photo) {
              db.prepare("update bed_photos set is_cover = 0 where bed_id = ?").run(bedId);
              db.prepare(`insert into bed_photos (bed_id, path, content_type, caption, uploaded_by, is_cover, created_at)
                values (?, ?, ?, ?, ?, 1, ?)`).run(bedId, filename, photo.contentType, note.slice(0, 200), session.member.id, timestamp);
            }
            const result = db.prepare(`insert into activities (bed_id, member_id, activity_type, note, created_at)
              values (?, ?, ?, ?, ?)`).run(bedId, session.member.id, `log_${type}`, note, timestamp);
            registerLocalizedEntity(db, "activity", Number(result.lastInsertRowid), { note }, locale, timestamp);
            if (photo) {
              const photoRow = db.prepare("select id from bed_photos where path = ?").get(filename);
              if (photoRow) registerLocalizedEntity(db, "bed_photo", photoRow.id, { caption: note.slice(0, 200) }, locale, timestamp);
            }
            db.prepare("update beds set updated_at = ? where id = ?").run(timestamp, bedId);
            db.exec("commit");
            const activity = db.prepare(`select activity.*, member.display_name as member_name,
              bed.code as bed_code, bed.crop as bed_crop
              from activities activity join beds bed on bed.id = activity.bed_id
              left join members member on member.id = activity.member_id where activity.id = ?`).get(result.lastInsertRowid);
            return json(res, 201, { activity: localizedActivityJson(db, activity, locale), bed: localizedBedJson(db, findBed(db, bedId), locale) });
          } catch (error) {
            db.exec("rollback");
            if (filePath) rmSync(filePath, { force: true });
            throw error;
          }
        }

        const photoMatch = /^\/api\/beds\/(\d+)\/photos$/.exec(path);
        if (photoMatch && req.method === "POST") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const bedId = Number(photoMatch[1]);
          const bed = findBed(db, bedId);
          const body = await readJson(req);
          const photo = photoData(body.dataUrl);
          const filename = `bed-${bedId}-${Date.now()}-${randomBytes(5).toString("hex")}.${photo.extension}`;
          const filePath = join(uploadsDir, filename);
          writeFileSync(filePath, photo.bytes, { flag: "wx" });
          const timestamp = now();
          try {
            db.exec("begin immediate");
            db.prepare("update bed_photos set is_cover = 0 where bed_id = ?").run(bedId);
            const photoResult = db.prepare(`insert into bed_photos (bed_id, path, content_type, caption, uploaded_by, is_cover, created_at)
              values (?, ?, ?, ?, ?, 1, ?)`)
              .run(bedId, filename, photo.contentType, String(body.caption ?? "").trim().slice(0, 200) || null, session.member.id, timestamp);
            registerLocalizedEntity(db, "bed_photo", Number(photoResult.lastInsertRowid), { caption: String(body.caption ?? "").trim().slice(0, 200) || null }, locale, timestamp);
            db.prepare("update beds set updated_at = ? where id = ?").run(timestamp, bedId);
            const activityNote = localeText(locale, `Nouvelle photo pour ${bed.code}`, `Nieuwe foto voor ${bed.code}`, `New photo for ${bed.code}`);
            const activity = db.prepare(`insert into activities (bed_id, member_id, activity_type, note, created_at)
              values (?, ?, 'photo_added', ?, ?)`)
              .run(bedId, session.member.id, activityNote, timestamp);
            registerLocalizedEntity(db, "activity", Number(activity.lastInsertRowid), { note: activityNote }, locale, timestamp);
            db.exec("commit");
          } catch (error) {
            db.exec("rollback");
            rmSync(filePath, { force: true });
            throw error;
          }
          return json(res, 201, { bed: localizedBedJson(db, findBed(db, bedId), locale) });
        }

        const harvestMatch = /^\/api\/beds\/(\d+)\/harvests$/.exec(path);
        if (harvestMatch && req.method === "POST") {
          requireCsrf(req, session);
          const bedId = Number(harvestMatch[1]);
          const body = await readJson(req);
          const bed = requireBedAccess(findBed(db, bedId), session);
          const measured = harvestInput(db, body, bedId, ["coordinator", "admin"].includes(session.member.role),
            agricultureDay(req.headers["x-parcos-time-zone"]));
          const photo = body.dataUrl || !measured ? photoData(body.dataUrl) : null;
          const filename = photo ? `harvest-${bedId}-${Date.now()}-${randomBytes(5).toString("hex")}.${photo.extension}` : null;
          const filePath = filename ? join(uploadsDir, filename) : null;
          const timestamp = now();
          const note = String(body.note ?? "").trim().slice(0, 600) || null;
          const quantity = measured ? null : String(body.quantity ?? "").trim().slice(0, 120) || null;
          const requestId = measured && body.requestId != null ? agricultureKey(body.requestId, "requestId") : null;
          const fingerprint = requestId ? sha256(JSON.stringify([bedId, session.member.id, measured.batchId, measured.harvestedOn,
            measured.amount, measured.unit, note, body.dataUrl || null, body.caption ?? null])) : null;
          const previous = requestId && db.prepare("select fingerprint from harvest_submission_keys where id = ?").get(requestId);
          if (previous) {
            if (previous.fingerprint !== fingerprint) throw new AgricultureError("conflict", "requestId", 409);
            return json(res, 200, { bed: localizedBedJson(db, bed, locale), harvests: selectHarvests(db, { bedId }, locale, session) });
          }
          if (photo) writeFileSync(filePath, photo.bytes, { flag: "wx" });
          try {
            db.exec("begin immediate");
            const result = db.prepare(`insert into harvests (bed_id, member_id, quantity, note, created_at, updated_at)
              values (?, ?, ?, ?, ?, ?)`)
              .run(bedId, session.member.id, quantity, note, timestamp, timestamp);
            registerLocalizedEntity(db, "harvest", Number(result.lastInsertRowid), { quantity, note }, locale, timestamp);
            if (measured) {
              db.prepare("insert into harvest_measurements values (?, ?, ?, ?, ?, ?)")
                .run(result.lastInsertRowid, measured.batchId, measured.footprintId, measured.amount, measured.unit, measured.harvestedOn);
              if (requestId) db.prepare("insert into harvest_submission_keys values (?, ?, ?)").run(requestId, result.lastInsertRowid, fingerprint);
            } else {
              db.prepare("update beds set status = 'harvest', updated_at = ? where id = ?").run(timestamp, bedId);
            }
            if (photo) {
              const caption = String(body.caption ?? "").trim().slice(0, 200) || null;
              const harvestPhoto = db.prepare(`insert into harvest_photos (harvest_id, path, content_type, caption, uploaded_by, created_at)
                values (?, ?, ?, ?, ?, ?)`)
                .run(result.lastInsertRowid, filename, photo.contentType, caption, session.member.id, timestamp);
              registerLocalizedEntity(db, "harvest_photo", Number(harvestPhoto.lastInsertRowid), { caption }, locale, timestamp);
            }
            const activityNote = localeText(locale, `Récolte ajoutée pour ${bed.code}`, `Oogst toegevoegd voor ${bed.code}`, `Harvest added for ${bed.code}`);
            const activity = db.prepare(`insert into activities (bed_id, member_id, activity_type, note, created_at)
              values (?, ?, 'harvest_added', ?, ?)`)
              .run(bedId, session.member.id, activityNote, timestamp);
            registerLocalizedEntity(db, "activity", Number(activity.lastInsertRowid), { note: activityNote }, locale, timestamp);
            db.exec("commit");
          } catch (error) {
            db.exec("rollback");
            if (filePath) rmSync(filePath, { force: true });
            if (String(error.message).includes("UNIQUE constraint failed")) throw new HttpError(409, "Cette photo de recolte existe deja.");
            throw error;
          }
          const harvests = selectHarvests(db, { bedId }, locale, session);
          return json(res, 201, { bed: localizedBedJson(db, findBed(db, bedId), locale), harvests });
        }

        const howToMatch = /^\/api\/beds\/(\d+)\/how-tos$/.exec(path);
        if (howToMatch && req.method === "POST") {
          requireCsrf(req, session);
          requireCoordinator(session);
          const bedId = Number(howToMatch[1]);
          const bed = findBed(db, bedId);
          const body = await readJson(req);
          const videoId = youtubeVideoId(body.url ?? body.youtubeUrl ?? body.youtubeVideoId);
          const title = String(body.title ?? "").trim().slice(0, 140) || "Tutoriel video";
          const note = String(body.note ?? "").trim().slice(0, 600) || null;
          const sourceUrl = `https://www.youtube.com/watch?v=${videoId}`;
          const timestamp = now();
          try {
            const result = db.prepare(`insert into how_to_videos (bed_id, title, youtube_video_id, source_url, note, created_by, created_at, updated_at)
              values (?, ?, ?, ?, ?, ?, ?, ?)`)
              .run(bedId, title, videoId, sourceUrl, note, session.member.id, timestamp, timestamp);
            registerLocalizedEntity(db, "how_to", Number(result.lastInsertRowid), { title, note }, locale, timestamp);
          } catch (error) {
            if (String(error.message).includes("UNIQUE constraint failed")) throw new HttpError(409, "Cette video est deja liee a cette planche.");
            throw error;
          }
          const activityNote = localeText(locale, `Tutoriel ajouté pour ${bed.code}`, `Tutorial toegevoegd voor ${bed.code}`, `Tutorial added for ${bed.code}`);
          const activity = db.prepare(`insert into activities (bed_id, member_id, activity_type, note, created_at)
            values (?, ?, 'how_to_added', ?, ?)`)
            .run(bedId, session.member.id, activityNote, timestamp);
          registerLocalizedEntity(db, "activity", Number(activity.lastInsertRowid), { note: activityNote }, locale, timestamp);
          const howToVideos = db.prepare("select * from how_to_videos where bed_id = ? order by created_at desc, id desc").all(bedId).map((row) => localizedHowToJson(db, row, locale));
          return json(res, 201, { howToVideos });
        }

        throw new HttpError(404, "API introuvable.");
      }

      if (path.startsWith("/media/")) {
        const mediaSession = requireSession(db, req);
        const filename = path.slice("/media/".length);
        const avatar = db.prepare("select id from members where avatar_path = ?").get(filename);
        if (avatar) return serveFile(res, uploadsDir, filename, "private, no-store");
        const feedImage = db.prepare("select id from feed_posts where image_path = ?").get(filename);
        if (feedImage) return serveFile(res, uploadsDir, filename, "private, no-store");
        const photo = db.prepare(`select a.members_can_access from bed_photos p
          join beds b on b.id = p.bed_id join garden_areas a on a.id = b.area_id where p.path = ?`).get(filename);
        const harvestPhoto = photo ? null : db.prepare(`select a.members_can_access from harvest_photos hp
          join harvests h on h.id = hp.harvest_id
          join beds b on b.id = h.bed_id join garden_areas a on a.id = b.area_id where hp.path = ?`).get(filename);
        const media = photo ?? harvestPhoto;
        if (!media || (!media.members_can_access && !["coordinator", "admin"].includes(mediaSession.member.role))) {
          throw new HttpError(404, "Photo introuvable.");
        }
        res.setHeader("Cache-Control", "private, no-store");
        return serveFile(res, uploadsDir, filename, "private, no-store");
      }

      const brandingMediaMatch = /^\/branding\/(login|today|event|public)$/.exec(path);
      if (brandingMediaMatch && req.method === "GET") {
        const filename = db.prepare("select value from app_meta where key = ?").get(`branding_${brandingMediaMatch[1]}`)?.value;
        if (!filename) throw new HttpError(404, "Image introuvable.");
        return serveFile(res, uploadsDir, filename, "public, no-cache");
      }

      if (path.startsWith("/assets/")) {
        return serveFile(res, assetsDir, path.slice("/assets/".length), "public, max-age=86400");
      }

      if (path === "/icon.svg") return serveFile(res, moduleDir, "icon.svg", "public, max-age=86400");
      const staticPath = ["/", "/public"].includes(path) ? "index.html" : path.slice(1);
      if (staticPath === "index.html") {
        const html = readFileSync(join(publicDir, "index.html"), "utf8");
        const metaTag = `    <meta name="parcos-build" content="${(buildId ?? "").replaceAll('"', "&quot;")}" />\n  </head>`;
        const withBuild = html.includes("</head>") ? html.replace("</head>", metaTag) : html;
        return text(res, 200, withBuild, "text/html; charset=utf-8", { "Cache-Control": "no-cache" });
      }
      if (staticPath === "sw.js" && swCacheSuffix) {
        const swSource = readFileSync(join(publicDir, "sw.js"), "utf8");
        const coordinated = swSource.replace(
          /const CACHE = "([^"]+)";/,
          (_, base) => `const CACHE = "${base}-${swCacheSuffix}";`,
        );
        return text(res, 200, coordinated, "application/javascript; charset=utf-8", { "Cache-Control": "no-cache" });
      }
      return serveFile(res, publicDir, staticPath, "no-cache");
    } catch (error) {
      if (!res.headersSent && error instanceof AgricultureError) {
        return json(res, error.status, { error: error.message, code: error.code, field: error.field });
      }
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error(error);
      if (!res.headersSent) return json(res, status, { error: status === 500 ? "Erreur interne du serveur." : error.message });
      res.end();
    } finally {
      if (countedWrite) activeWrites -= 1;
    }
  });

  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 100;
  if (options.notificationScheduler !== false) {
    const intervalMs = Math.max(15_000, Number(options.notificationIntervalMs) || 60_000);
    server.once("listening", () => {
      notificationTimer = setInterval(() => {
        runNotificationCycle().catch((error) => console.error("Notification cycle failed:", error));
      }, intervalMs);
      notificationTimer.unref();
    });
  }

  return {
    server,
    db,
    dataDir,
    runNotificationCycle,
    close() {
      if (notificationTimer) clearInterval(notificationTimer);
      server.close();
      try {
        db.close();
      } catch {
        // The database may already be closed by a degraded-health test.
      }
      rmSync(runningMarkerPath, { force: true });
    },
  };
}

const entry = runtime?.argv?.[1];
if (entry && import.meta.url === pathToFileURL(resolve(entry)).href) {
  const port = Number(env.PORT || 3000);
  const app = createApp();
  app.server.listen(port, "0.0.0.0", () => {
    console.log(`ParcOS listening on http://0.0.0.0:${port}`);
  });
  const shutdown = () => app.close();
  runtime.once("SIGTERM", shutdown);
  runtime.once("SIGINT", shutdown);
}
