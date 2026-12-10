"use client";

interface DeckBuilderDonBacksProps {
  donBackUrl: string | null;
}

/**
 * Read-only preview of the DON!! deck's backs: ten cards, the same grid as
 * the DON!! art tab. With no choice it shows the default DON!! back, the
 * dark face with the gold DON!! mark that the game board draws.
 */
export function DeckBuilderDonBacks({ donBackUrl }: DeckBuilderDonBacksProps) {
  return (
    <div className="flex flex-1 items-center justify-center p-5">
      <div className="flex flex-wrap justify-center gap-3">
        {Array.from({ length: 10 }, (_, i) => (
          <div
            key={`don-back-${i}`}
            className="w-card-thumb rounded-card overflow-hidden border border-border shadow-sm aspect-card"
          >
            {donBackUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={donBackUrl}
                alt={`DON!! card back ${i + 1}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                role="img"
                aria-label={`DON!! card back ${i + 1}`}
                className="font-display text-gold-600 flex h-full w-full items-center justify-center bg-navy-900 text-base"
              >
                DON!!
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
