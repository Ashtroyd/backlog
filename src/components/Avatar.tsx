import type { Profile } from "@/lib/types";

/** A person's picture, or their initial on neutral grey. */
export function Avatar({
  profile,
  size = 40,
}: {
  profile: Pick<Profile, "username" | "display_name"> & {
    avatar_url?: string | null;
  };
  size?: number;
}) {
  const label = profile.display_name || profile.username;
  const initial = label.trim().charAt(0).toUpperCase() || "?";

  if (profile.avatar_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={profile.avatar_url}
        alt=""
        aria-hidden
        width={size}
        height={size}
        className="inline-block shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-avatar font-semibold tracking-normal text-white select-none"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
      }}
    >
      {initial}
    </span>
  );
}
