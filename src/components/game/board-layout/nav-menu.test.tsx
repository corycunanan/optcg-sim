import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui", () => {
  const Wrapper = ({ children }: { children: React.ReactNode }) => children;
  const Button = ({ children, ...props }: React.ComponentProps<"button">) => (
    <button {...props}>{children}</button>
  );
  return {
    AlertDialog: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="concede-dialog-root">{children}</div>
    ),
    AlertDialogAction: Button,
    AlertDialogCancel: Button,
    AlertDialogContent: Wrapper,
    AlertDialogDescription: Wrapper,
    AlertDialogFooter: Wrapper,
    AlertDialogHeader: Wrapper,
    AlertDialogTitle: Wrapper,
    DropdownMenu: Wrapper,
    DropdownMenuTrigger: Wrapper,
    DropdownMenuContent: Wrapper,
    DropdownMenuItem: Button,
    DropdownMenuLabel: Wrapper,
    DropdownMenuSeparator: () => null,
    DropdownMenuRadioGroup: ({
      children,
      value,
    }: {
      children: React.ReactNode;
      value: string;
    }) => <div data-radio-value={value}>{children}</div>,
    DropdownMenuRadioItem: ({
      children,
      value,
    }: {
      children: React.ReactNode;
      value: string;
    }) => <span data-radio-item={value}>{children}</span>,
  };
});

import { NavMenu } from "./nav-menu";

let renderer: ReactTestRenderer | null = null;

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

describe("NavMenu animation speed (OPT-1126)", () => {
  it("offers the four speed steps with Normal chosen by default", () => {
    act(() => {
      renderer = create(<NavMenu onLeave={vi.fn()} matchClosed={false} />);
    });
    const items = renderer!.root
      .findAll((node) => node.props["data-radio-item"] !== undefined)
      .map((node) => node.props["data-radio-item"]);
    expect(items.slice(0, 4)).toEqual(["0.75", "1", "1.5", "2"]);
    expect(
      renderer!.root.findAll((node) => node.props["data-radio-value"] !== undefined)[0]
        .props["data-radio-value"]
    ).toBe("1");
  });

  it("offers board ambience with Leaves chosen by default (OPT-1175)", () => {
    act(() => {
      renderer = create(<NavMenu onLeave={vi.fn()} matchClosed={false} />);
    });
    const items = renderer!.root
      .findAll((node) => node.props["data-radio-item"] !== undefined)
      .map((node) => node.props["data-radio-item"]);
    expect(items.slice(4, 7)).toEqual(["leaves", "petals", "off"]);
    expect(
      renderer!.root.findAll((node) => node.props["data-radio-value"] !== undefined)[1]
        .props["data-radio-value"]
    ).toBe("leaves");
  });
});

describe("NavMenu playmat colour", () => {
  it("offers the eight playmat presets with Navy chosen by default", () => {
    act(() => {
      renderer = create(<NavMenu onLeave={vi.fn()} matchClosed={false} />);
    });
    const items = renderer!.root
      .findAll((node) => node.props["data-radio-item"] !== undefined)
      .map((node) => node.props["data-radio-item"]);
    expect(items.slice(7)).toEqual([
      "navy",
      "charcoal",
      "forest",
      "oxblood",
      "teal",
      "meadow",
      "hills",
      "slate",
    ]);
    expect(
      renderer!.root.findAll((node) => node.props["data-radio-value"] !== undefined)[2]
        .props["data-radio-value"]
    ).toBe("navy");
  });
});

describe("NavMenu spectator-safe actions", () => {
  it("keeps leave available without rendering a concede affordance", () => {
    act(() => {
      renderer = create(<NavMenu onLeave={vi.fn()} matchClosed={false} />);
    });

    const buttonText = renderer!.root
      .findAllByType("button")
      .map((button) => button.children.join(""));
    expect(buttonText).toContain("← Back to Lobbies");
    expect(buttonText).not.toContain("Concede");
    expect(
      renderer!.root.findAllByProps({
        "data-testid": "concede-dialog-root",
      })
    ).toHaveLength(0);
  });

  it("labels the spectator action as Stop spectating", () => {
    act(() => {
      renderer = create(
        <NavMenu onLeave={vi.fn()} matchClosed={false} spectator />
      );
    });

    const buttonText = renderer!.root
      .findAllByType("button")
      .map((button) => button.children.join(""));
    expect(buttonText).toContain("Stop spectating");
    expect(buttonText).not.toContain("← Back to Lobbies");
  });

  it("disables Stop spectating while the leave is in flight", () => {
    const onLeave = vi.fn();
    act(() => {
      renderer = create(
        <NavMenu onLeave={onLeave} matchClosed={false} spectator leaving />
      );
    });

    const action = renderer!.root
      .findAllByType("button")
      .find((button) => button.children.join("") === "Stopping…");
    expect(action?.props.disabled).toBe(true);
  });

  it("mounts the concede dialog policy only when concession is available", () => {
    act(() => {
      renderer = create(
        <NavMenu onLeave={vi.fn()} onConcede={vi.fn()} matchClosed={false} />
      );
    });

    expect(
      renderer!.root.findAllByProps({
        "data-testid": "concede-dialog-root",
      })
    ).toHaveLength(1);
  });
});
