"use client";

import { useState } from "react";
import type { DeckCardEntry, DeckLeaderEntry } from "@/lib/deck-builder/state";
import { deckListText } from "@/lib/deck-builder/deck-list-text";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface ExportModalProps {
  name: string;
  leader: DeckLeaderEntry | null;
  cards: DeckCardEntry[];
  onClose: () => void;
}

export function ExportModal({ name, leader, cards, onClose }: ExportModalProps) {
  const [copied, setCopied] = useState(false);

  const deckText = deckListText({ name, leader, cards });

  const handleCopy = async () => {
    await navigator.clipboard.writeText(deckText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([deckText], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name.replace(/[^a-zA-Z0-9]/g, "_")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined} size="md">
        <DialogHeader>
          <DialogTitle>Export Deck</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <textarea
            readOnly
            value={deckText}
            rows={Math.min(20, deckText.split("\n").length + 2)}
            className="w-full resize-none rounded-md border border-border bg-secondary p-3 font-mono text-sm text-content-primary focus:outline-none"
          />
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button elevation="flat" onClick={handleDownload}>
            Download .txt
          </Button>
          <Button
            elevation="flat"
            onClick={handleCopy}
          >
            {copied ? "Copied!" : "Copy to Clipboard"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
