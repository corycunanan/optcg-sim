import { describe, expect, it } from "vitest";
import type { PlayerChoicePrompt, PlayerState } from "@shared/game-types";
import { buildDonPickModel, donPickSpec, matchingDonIdentityChoice } from "./don-pick";

const don = (id: string, state: "ACTIVE" | "RESTED" = "ACTIVE", attachedTo: string | null = null) => ({
  instanceId: id,
  state,
  attachedTo,
});

const me = {
  leader: { instanceId: "leader", attachedDon: [don("a1", "ACTIVE", "leader"), don("a2", "ACTIVE", "leader")] },
  characters: [{ instanceId: "char", attachedDon: [don("c1", "ACTIVE", "char")] }, null, null, null, null],
  donCostArea: [don("d1"), don("d2"), don("r1", "RESTED")],
} as unknown as PlayerState;

describe("identity returns (DON!! −N, don-return-ids)", () => {
  const groups = [
    { donIds: ["d1", "d2"], label: "Active in cost area" },
    { donIds: ["a1", "a2"], label: "Attached to Leader" },
  ];
  const ids = (list: string[]) => `don-return-ids:${JSON.stringify(list)}`;
  const prompt: PlayerChoicePrompt = {
    promptType: "PLAYER_CHOICE",
    effectDescription: "Choose which DON!! to return",
    choices: [ids(["d1", "d2"]), ids(["d1", "a1"]), ids(["a1", "a2"])].map((id) => ({ id, label: id })),
    donIdentityReturn: { countMin: 2, countMax: 2, groups },
  };

  it("offers every DON!! of every group, with the spec copy", () => {
    const spec = donPickSpec(prompt, me)!;
    expect(spec.kind).toBe("identity-return");
    expect(spec.candidateIds).toEqual(["d1", "d2", "a1", "a2"]);
    expect(spec.headline).toBe("Return 2 DON!! to your DON!! deck");
    expect(spec.helper).toBe("Select 2 from your DON!! cards");
    expect(spec.skippable).toBe(false);
  });

  it("maps any DON!! of a group onto the group's count", () => {
    const spec = donPickSpec(prompt, me)!;
    // The second active and second attached DON!! still name d1 + a1.
    const model = buildDonPickModel(spec, new Set(["d2", "a2"]));
    expect(model.choiceId).toBe(ids(["d1", "a1"]));
    expect(model.canConfirm).toBe(true);
  });

  it("caps the selection and refuses a plan the server did not offer", () => {
    const spec = donPickSpec(prompt, me)!;
    const model = buildDonPickModel(spec, new Set(["d1"]));
    expect(model.canConfirm).toBe(false);
    const full = buildDonPickModel(spec, new Set(["d1", "d2"]));
    expect(full.byId.get("a1")?.disabledReason).toBe("Selection limit reached");
    expect(full.byId.get("d1")?.selected).toBe(true);
    expect(matchingDonIdentityChoice(prompt.choices, ["d2", "a2"])).toBeNull();
  });

  it("reads 1 or more for a variable return", () => {
    const spec = donPickSpec(
      { ...prompt, donIdentityReturn: { countMin: 1, countMax: 4, groups } },
      me,
    )!;
    expect(spec.headline).toBe("Return 1 or more DON!! to your DON!! deck");
    expect(spec.helper).toBe("Select 1 or more from your DON!! cards");
  });
});

describe("field returns (FORCE_OPPONENT_DON_RETURN, don-return:)", () => {
  const prompt: PlayerChoicePrompt = {
    promptType: "PLAYER_CHOICE",
    effectDescription: "Choose which DON!! to return to your DON!! deck (2)",
    choices: [
      { id: "don-return:2:2", label: "2 active" },
      { id: "don-return:1:2:leader=1", label: "1 active + 1 Leader" },
      { id: "don-return:0:2:leader=1", label: "1 rested + 1 Leader" },
    ],
    donReturn: {
      count: 2,
      sources: [
        { id: "cost-active", label: "Active", max: 2, kind: "COST_ACTIVE" },
        { id: "cost-rested", label: "Rested", max: 1, kind: "COST_RESTED" },
        { id: "leader", label: "Leader", max: 2, kind: "ATTACHED" },
      ],
    },
  };

  it("offers the owner's cost-area and given DON!! by bucket", () => {
    const spec = donPickSpec(prompt, me)!;
    expect(spec.kind).toBe("field-return");
    expect(spec.candidateIds).toEqual(["d1", "d2", "r1", "a1", "a2"]);
  });

  it("builds the bucket choice id from the clicked DON!!", () => {
    const spec = donPickSpec(prompt, me)!;
    expect(buildDonPickModel(spec, new Set(["d2", "a2"])).choiceId).toBe("don-return:1:2:leader=1");
    expect(buildDonPickModel(spec, new Set(["r1", "a1"])).choiceId).toBe("don-return:0:2:leader=1");
    expect(buildDonPickModel(spec, new Set(["a1", "a2"])).choiceId).toBeNull();
  });
});

describe("rest any number (don-rest:N)", () => {
  const prompt: PlayerChoicePrompt = {
    promptType: "PLAYER_CHOICE",
    effectDescription: "Choose how many DON!! cards to rest",
    choices: [
      { id: "don-rest:1", label: "Rest 1" },
      { id: "don-rest:2", label: "Rest 2" },
    ],
    confirmOrSkip: true,
  };

  it("picks active cost-area DON!! and sends the count", () => {
    const spec = donPickSpec(prompt, me)!;
    expect(spec.kind).toBe("rest-count");
    expect(spec.candidateIds).toEqual(["d1", "d2"]);
    expect(spec.skippable).toBe(true);
    expect(spec.helper).toBe("Select any number from your active DON!! cards");
    expect(buildDonPickModel(spec, new Set(["d2"])).choiceId).toBe("don-rest:1");
  });

  it("leaves other choices alone", () => {
    expect(
      donPickSpec({ ...prompt, choices: [{ id: "0", label: "Top" }, { id: "1", label: "Bottom" }] }, me),
    ).toBeNull();
  });
});
