"use client";

import { useState, type KeyboardEvent } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowUpDown, GripVertical, Plus, Trash2, X } from "lucide-react";
import { NumberBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SORT_FIELDS,
  type SortField,
  type SortRule,
} from "@/lib/cards/cards-query";
import { cn } from "@/lib/utils";

const FIELD_LABELS: Record<SortField, string> = {
  id: "Set number",
  cost: "Cost",
  power: "Power",
  counter: "Counter",
  name: "Name",
};
const DIRECTION_LABELS: Record<SortRule["direction"], string> = {
  asc: "Ascending",
  desc: "Descending",
};

/** dnd-kit narrates drags by row ID; the menu announces its own moves. */
const SILENT = {
  onDragStart: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

/** Sort rules, first one first (docs/design/CARDS-AND-DECKS-SPEC.md §5.2). */
export function SortMenu({
  rules,
  onChange,
}: {
  rules: SortRule[];
  onChange: (rules: SortRule[]) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="md"
          elevation="flat"
          className={cn(
            "data-[state=open]:bg-secondary gap-3",
            rules.length > 0 && "border-gold-500 bg-accent-soft"
          )}
        >
          <ArrowUpDown aria-hidden />
          Sort
          <NumberBadge
            value={rules.length}
            label={rules.length === 1 ? "rule" : "rules"}
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Sort"
        className="border-border-strong w-110 max-w-(--radix-popover-content-available-width) gap-2 p-2"
      >
        <SortRules rules={rules} onChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}

type SortRow = SortRule & { id: number };

function toRows(rules: readonly SortRule[], before: readonly SortRow[]) {
  const rows: SortRow[] = [];
  for (const rule of rules) {
    const known = before.find(({ field }) => field === rule.field);
    const newest = Math.max(0, ...[...before, ...rows].map(({ id }) => id));
    rows.push({ ...rule, id: known?.id ?? newest + 1 });
  }
  return rows;
}

function isSame(a: readonly SortRule[], b: readonly SortRule[]) {
  return (
    a.length === b.length &&
    a.every(
      ({ field, direction }, i) =>
        field === b[i].field && direction === b[i].direction
    )
  );
}

function SortRules({
  rules,
  onChange,
}: {
  rules: SortRule[];
  onChange: (rules: SortRule[]) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor));
  const [moved, setMoved] = useState("");
  // The menu's own copy: it moves at once, while the address takes a moment,
  // and a row keeps its focus when its field changes.
  const [rows, setRows] = useState(() => toRows(rules, []));
  const [seen, setSeen] = useState(rules);
  if (!isSame(seen, rules)) {
    setSeen(rules);
    // Not this menu's change, such as Back.
    if (!isSame(rows, rules)) setRows(toRows(rules, rows));
  }
  const change = (next: SortRow[]) => {
    setRows(next);
    onChange(next.map(({ field, direction }) => ({ field, direction })));
  };

  const unused = SORT_FIELDS.filter(
    (field) => !rows.some((row) => row.field === field)
  );
  const move = (from: number, to: number) => {
    if (from === to || !rows[from] || !rows[to]) return;
    change(arrayMove(rows, from, to));
    setMoved(
      `${FIELD_LABELS[rows[from].field]} is now rule ${to + 1} of ${rows.length}`
    );
  };

  return (
    <>
      {rows.length > 0 && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{ announcements: SILENT }}
          onDragEnd={({ active, over }) => {
            const indexOf = (id: unknown) =>
              rows.findIndex((row) => row.id === id);
            move(indexOf(active.id), indexOf(over?.id));
          }}
        >
          <SortableContext items={rows} strategy={verticalListSortingStrategy}>
            <ol className="flex flex-col">
              {rows.map((row, index) => (
                <SortRuleRow
                  key={row.id}
                  row={row}
                  fields={SORT_FIELDS.filter(
                    (field) => field === row.field || unused.includes(field)
                  )}
                  onChange={(next) =>
                    change(rows.map((other) => (other === row ? next : other)))
                  }
                  onMove={(step) => move(index, index + step)}
                  onRemove={() => change(rows.filter((other) => other !== row))}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
      <p role="status" className="sr-only">
        {moved}
      </p>
      {rows.length > 0 && <hr className="border-border -mx-2" />}
      <div className="flex flex-col">
        {unused.length > 0 && (
          <MenuButton
            onClick={() =>
              change(
                toRows([...rows, { field: unused[0], direction: "asc" }], rows)
              )
            }
          >
            <Plus aria-hidden />
            Add sort
          </MenuButton>
        )}
        {rows.length > 0 && (
          <MenuButton onClick={() => change([])}>
            <Trash2 aria-hidden />
            Delete sort
          </MenuButton>
        )}
      </div>
    </>
  );
}

function MenuButton(props: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className="hover:bg-surface-2 focus-visible:outline-border-focus flex h-9 cursor-pointer items-center gap-2 rounded-md px-3 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 [&_svg]:size-4"
    />
  );
}

const ICON_BUTTON =
  "text-content-tertiary hover:text-content-primary focus-visible:outline-border-focus relative flex h-8 shrink-0 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:-outline-offset-2 [@media(hover:none)]:after:absolute [@media(hover:none)]:after:-inset-1";

function SortRuleRow({
  row,
  fields,
  onChange,
  onMove,
  onRemove,
}: {
  row: SortRow;
  fields: SortField[];
  onChange: (row: SortRow) => void;
  onMove: (step: 1 | -1) => void;
  onRemove: () => void;
}) {
  const { field, direction } = row;
  const {
    setNodeRef,
    setActivatorNodeRef,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: row.id });
  const label = FIELD_LABELS[field];

  const onHandleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    onMove(event.key === "ArrowUp" ? -1 : 1);
  };

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={cn(
        "flex h-11 items-center gap-2 rounded-md",
        transition && "transition-transform",
        isDragging && "bg-surface-2 relative z-10 opacity-60"
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...listeners}
        onKeyDown={onHandleKeyDown}
        aria-label={`Move ${label}, up and down arrow keys`}
        className={cn(ICON_BUTTON, "w-6 cursor-grab touch-none")}
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <Select
        value={field}
        onValueChange={(value) =>
          onChange({ ...row, field: value as SortField })
        }
      >
        <SelectTrigger aria-label="Sort by" className="min-w-0 flex-1">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {fields.map((option) => (
            <SelectItem key={option} value={option}>
              {FIELD_LABELS[option]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={direction}
        onValueChange={(value) =>
          onChange({ ...row, direction: value as SortRule["direction"] })
        }
      >
        <SelectTrigger aria-label={`${label} direction`} className="w-34">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {(["asc", "desc"] as const).map((option) => (
            <SelectItem key={option} value={option}>
              {DIRECTION_LABELS[option]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <button
        type="button"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        className={cn(ICON_BUTTON, "w-8 cursor-pointer")}
      >
        <X className="size-4" aria-hidden />
      </button>
    </li>
  );
}
