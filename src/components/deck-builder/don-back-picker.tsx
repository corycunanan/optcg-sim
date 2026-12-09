"use client";

import { DON_BACK_OPTIONS } from "@/lib/deck-builder/customization";
import { CustomizationPicker } from "./customization-picker";

interface DonBackPickerProps {
  selectedUrl: string | null;
  onSelect: (url: string | null) => void;
}

export function DonBackPicker({ selectedUrl, onSelect }: DonBackPickerProps) {
  return (
    <CustomizationPicker
      heading="DON!! Card Backs"
      defaultLabel="DON!!"
      defaultAriaLabel="Use default DON!! card back"
      optionAriaLabel={(index) => `Use DON!! card back option ${index + 1}`}
      options={DON_BACK_OPTIONS}
      selectedUrl={selectedUrl}
      onSelect={onSelect}
    />
  );
}
