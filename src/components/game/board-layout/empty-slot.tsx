"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { SQUARE } from "./constants";

/**
 * Invisible square placeholder for a zone that currently has no card (empty
 * leader / opponent character / etc). The field has no zone chrome
 * (BOARD-LAYOUT-SPEC §3), so it only keeps the slot's footprint; the label is
 * for assistive tech.
 */
export const EmptySlot = React.memo(function EmptySlot({
  label,
  style,
  className,
}: {
  label: string;
  style?: React.CSSProperties;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={`Empty ${label} slot`}
      style={{ ...style, width: SQUARE, height: SQUARE }}
      className={cn("rounded-md", className)}
    />
  );
});
