/** Participant avatars, shared by both modes and checked again by each engine. */
export const avatarEmojis = [
  "fox",
  "bear",
  "panda",
  "koala",
  "lion",
  "tiger",
  "frog",
  "owl",
  "octopus",
  "unicorn",
  "whale",
  "turtle",
] as const;
export const avatarColors = [
  "sun",
  "coral",
  "sky",
  "mint",
  "violet",
  "rose",
] as const;
export type AvatarEmoji = (typeof avatarEmojis)[number];
export type AvatarColor = (typeof avatarColors)[number];
export interface AvatarValue {
  emoji: AvatarEmoji;
  color: AvatarColor;
}

export function isAvatar(value: unknown): value is AvatarValue {
  return (
    typeof value === "object" &&
    value !== null &&
    "emoji" in value &&
    avatarEmojis.some((id) => id === value.emoji) &&
    "color" in value &&
    avatarColors.some((id) => id === value.color)
  );
}

/** A different starting point for each person, so a room does not fill with lions. */
export function randomAvatar(): AvatarValue {
  const bytes = crypto.getRandomValues(new Uint8Array(2));
  return {
    emoji: avatarEmojis[bytes[0] % avatarEmojis.length],
    color: avatarColors[bytes[1] % avatarColors.length],
  };
}
