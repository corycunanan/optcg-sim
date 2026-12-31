import { Button, Skeleton } from "@/components/ui";

/** Blank cards while a list loads. */
export function CardGridSkeleton({
  count,
  className,
  label,
}: {
  count: number;
  className: string;
  label: string;
}) {
  return (
    <div role="status" aria-busy aria-label={label} className={className}>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton
          key={index}
          className="aspect-card rounded-card bg-card w-full motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

/** What stands in for a list that is empty or didn't load. */
export function ListMessage({
  title,
  text,
  action,
  onAction,
}: {
  title: string;
  text?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <p className="text-xl font-semibold">{title}</p>
      {text && <p className="text-content-secondary text-base">{text}</p>}
      {action && (
        <Button size="md" onClick={onAction}>
          {action}
        </Button>
      )}
    </div>
  );
}
