/** Server-issued technical participant identities. They never confer organizer rights. */
export interface Actor {
  id: string;
  kind: "organizer" | "participant";
}
export const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const normalizedUuid = (value: unknown) =>
  typeof value === "string" && uuid.test(value)
    ? value.toLowerCase()
    : undefined;
const bytes = (value: string) => new TextEncoder().encode(value);
const encode = (value: Uint8Array) =>
  btoa(String.fromCharCode(...value))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const decode = (value: string) =>
  Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
async function key(secret: string) {
  if (secret.length < 43) throw new Error("service_unavailable");
  return crypto.subtle.importKey(
    "raw",
    bytes(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
export async function digest(value: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes(value))),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function issueGuest(
  secret: string,
  environment: string,
  now = Date.now(),
) {
  const payload = encode(
    bytes(
      JSON.stringify({
        sub: crypto.randomUUID(),
        aud: "joumble-participant",
        env: environment,
        exp: Math.floor(now / 1000) + 7 * 86400,
        v: 1,
      }),
    ),
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    await key(secret),
    bytes("jg." + payload),
  );
  return "jg." + payload + "." + encode(new Uint8Array(signature));
}
export async function verifyGuest(
  token: string,
  secret: string,
  environment: string,
  now = Date.now(),
): Promise<Actor | null> {
  try {
    if (token.length > 1024) return null;
    const parts = token.split(".");
    if (parts.length !== 3 || parts[0] !== "jg") return null;
    if (
      !(await crypto.subtle.verify(
        "HMAC",
        await key(secret),
        decode(parts[2]),
        bytes(parts[0] + "." + parts[1]),
      ))
    )
      return null;
    const claims = JSON.parse(new TextDecoder().decode(decode(parts[1])));
    if (
      !uuid.test(claims.sub) ||
      claims.aud !== "joumble-participant" ||
      claims.env !== environment ||
      claims.v !== 1 ||
      !Number.isInteger(claims.exp) ||
      claims.exp <= Math.floor(now / 1000) ||
      claims.exp > Math.floor(now / 1000) + 7 * 86400 + 60
    )
      return null;
    return { id: claims.sub, kind: "participant" };
  } catch {
    return null;
  }
}

export interface VerifiedOrganizerUser {
  id: string;
  is_anonymous?: boolean;
  email?: string;
  email_confirmed_at?: string;
}
export interface OrganizerSecurityPolicy {
  version: 1;
  userId: string;
  emailSha256: string;
  issuedAfter: number;
}
export function parseOrganizerSecurityPolicy(
  raw: string | undefined,
  blockedEmailDigest: string | undefined,
  blockedUserId: string | undefined,
): OrganizerSecurityPolicy | undefined {
  if (raw === undefined) return undefined;
  try {
    const policy = JSON.parse(raw);
    const policyId = normalizedUuid(policy?.userId);
    const incidentId = normalizedUuid(blockedUserId);
    if (
      !policy ||
      policy.version !== 1 ||
      !policyId ||
      !incidentId ||
      policyId !== incidentId ||
      !/^[a-f0-9]{64}$/.test(policy.emailSha256) ||
      policy.emailSha256 !== blockedEmailDigest ||
      !Number.isSafeInteger(policy.issuedAfter) ||
      policy.issuedAfter <= 0
    )
      throw new Error();
    return {
      version: 1,
      userId: policyId,
      emailSha256: policy.emailSha256,
      issuedAfter: policy.issuedAfter,
    };
  } catch {
    throw new Error("service_unavailable");
  }
}
export async function organizerIdentity(
  user: VerifiedOrganizerUser | null,
  blockedEmailDigest: string,
  blockedUserId: string | undefined,
  policy?: OrganizerSecurityPolicy,
  issuedAt?: unknown,
  now = Date.now(),
): Promise<Actor | null> {
  const userId = normalizedUuid(user?.id);
  const incidentId = normalizedUuid(blockedUserId);
  if (
    !user ||
    !userId ||
    user.is_anonymous ||
    !user.email ||
    !user.email_confirmed_at
  )
    return null;
  // Missing immutable incident identity disables organizer access, never guest/public access.
  if (!incidentId) throw new Error("forbidden_account_security");
  const emailHash = await digest(user.email.trim().toLowerCase());
  if (emailHash === blockedEmailDigest || userId === incidentId) {
    if (
      !policy ||
      policy.version !== 1 ||
      normalizedUuid(policy.userId) !== incidentId ||
      policy.emailSha256 !== blockedEmailDigest ||
      userId !== normalizedUuid(policy.userId) ||
      emailHash !== policy.emailSha256 ||
      typeof issuedAt !== "number" ||
      !Number.isSafeInteger(issuedAt) ||
      issuedAt <= policy.issuedAfter ||
      issuedAt > Math.floor(now / 1000) + 60
    )
      throw new Error("forbidden_account_security");
  }
  return { id: userId, kind: "organizer" };
}
/** Claims are interpreted only after the authoritative Supabase lookup accepts this exact token. */
export async function verifiedOrganizer(
  token: string,
  lookup: (token: string) => Promise<VerifiedOrganizerUser | null>,
  blockedEmailDigest: string,
  blockedUserId: string | undefined,
  policy?: OrganizerSecurityPolicy,
) {
  const user = await lookup(token);
  if (!user) return null;
  let claims: { sub?: unknown; iat?: unknown };
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const decoded = JSON.parse(new TextDecoder().decode(decode(parts[1])));
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded))
      return null;
    claims = decoded;
  } catch {
    return null;
  }
  if (
    !normalizedUuid(user.id) ||
    normalizedUuid(claims.sub) !== normalizedUuid(user.id)
  )
    return null;
  return organizerIdentity(
    user,
    blockedEmailDigest,
    blockedUserId,
    policy,
    claims.iat,
  );
}
