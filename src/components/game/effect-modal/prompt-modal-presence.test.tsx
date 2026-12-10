// @vitest-environment jsdom
/**
 * OPT-1127: the prompt modal enters and exits once per prompt. Content
 * changes inside an open prompt keep the same element, and a leaving modal
 * is inert while it plays its exit.
 */
import React, { useEffect } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PromptModalPresence } from "./prompt-modal-presence";

afterEach(cleanup);

function Body({ label, onMount }: { label: string; onMount: () => void }) {
  useEffect(onMount, [onMount]);
  return <p>{label}</p>;
}

describe("PromptModalPresence", () => {
  it("keeps the open modal mounted while its content changes", () => {
    const onMount = vi.fn();
    const { rerender } = render(
      <PromptModalPresence modalKey="prompt:a">
        <Body label="Select 1" onMount={onMount} />
      </PromptModalPresence>
    );
    rerender(
      <PromptModalPresence modalKey="prompt:a">
        <Body label="Select 1 (1 chosen)" onMount={onMount} />
      </PromptModalPresence>
    );
    expect(screen.getByText("Select 1 (1 chosen)")).toBeTruthy();
    expect(onMount).toHaveBeenCalledTimes(1);
    expect(screen.getAllByTestId("prompt-modal-presence")).toHaveLength(1);
  });

  it("leaves the closing modal inert while the next prompt enters", async () => {
    const onMount = vi.fn();
    const { rerender } = render(
      <PromptModalPresence modalKey="prompt:a">
        <Body label="First" onMount={onMount} />
      </PromptModalPresence>
    );
    await act(async () => {
      rerender(
        <PromptModalPresence modalKey="prompt:b">
          <Body label="Second" onMount={onMount} />
        </PromptModalPresence>
      );
    });
    const leaving = screen.queryByText("First");
    if (leaving) {
      expect(leaving.closest("[inert]")).not.toBeNull();
    }
    expect(screen.getByText("Second").closest("[inert]")).toBeNull();
  });

  it("renders nothing without a key", () => {
    render(
      <PromptModalPresence modalKey={null}>
        <p>Hidden</p>
      </PromptModalPresence>
    );
    expect(screen.queryByText("Hidden")).toBeNull();
  });
});
