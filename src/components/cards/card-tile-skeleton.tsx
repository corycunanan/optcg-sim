/** A blank card while the real one loads. */
export function CardTileSkeleton() {
  return (
    <div
      aria-hidden
      className="bg-card aspect-card rounded-card motion-safe:animate-blank-card w-full"
    />
  );
}
