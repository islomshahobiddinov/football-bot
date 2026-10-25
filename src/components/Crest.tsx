/** Jamoa gerbi; rasm bo'lmasa — bo'sh doira. */
export function Crest({ src, size = 20 }: { src: string | null; size?: number }) {
  if (!src) {
    return <span className="inline-block shrink-0 rounded-full bg-line" style={{ width: size, height: size }} />;
  }
  return (
    // Gerblar tashqi saytdan (crests.football-data.org) keladi, optimizatsiya shart emas.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
    />
  );
}
