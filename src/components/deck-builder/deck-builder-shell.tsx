"use client";

import { useReducer, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  deckBuilderReducer,
  createInitialState,
  type DeckCardEntry,
  type DeckLeaderEntry,
} from "@/lib/deck-builder/state";
import {
  validateDeck,
  type DeckCard,
  type DeckLeader,
} from "@/lib/deck-builder/validation";
import { DeckBuilderSearch } from "./deck-builder-search";
import { DeckBuilderList } from "./deck-builder-list";
import { DeckBuilderBacks } from "./deck-builder-backs";
import { DeckBuilderDon } from "./deck-builder-don";
import { DeckBuilderDonBacks } from "./deck-builder-don-backs";
import { DeckBuilderHeader } from "./deck-builder-header";
import { useRegisterDeckNavigationGuard } from "./deck-navigation-guard";
import { DeckBuilderValidation } from "./deck-builder-validation";
import { SleevePicker } from "./sleeve-picker";
import { DonPicker } from "./don-picker";
import { DonBackPicker } from "./don-back-picker";
import { ImportModal } from "./import-modal";
import { ExportModal } from "./export-modal";
import { TestOrderEditor } from "./test-order-editor";
import {
  TabsRoot,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import { toast } from "sonner";
import { ApiError, apiGet, apiPatch, apiPost } from "@/lib/api-client";
import {
  DeckDetailResponseSchema,
  SaveDeckResponseSchema,
} from "@/lib/validators/cards";

interface DeckBuilderShellProps {
  deckId: string | null;
}

export function DeckBuilderShell({ deckId }: DeckBuilderShellProps) {
  const router = useRouter();
  const [state, dispatch] = useReducer(
    deckBuilderReducer,
    createInitialState()
  );
  const [activeTab, setActiveTab] = useState("cards");
  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [isLoading, setIsLoading] = useState(!!deckId);
  const [leaderSelectedArtUrl, setLeaderSelectedArtUrl] = useState<
    string | null
  >(null);

  useRegisterDeckNavigationGuard(state.isDirty, state.name, {
    state,
    dispatch,
    deckId,
  });

  // Load existing deck
  useEffect(() => {
    if (!deckId) return;

    async function loadDeck() {
      try {
        const { data } = await apiGet(
          `/api/decks/${deckId}`,
          DeckDetailResponseSchema
        );

        const cardsMap = new Map<string, DeckCardEntry>();
        for (const dc of data.cards) {
          cardsMap.set(dc.cardId, {
            cardId: dc.cardId,
            quantity: dc.quantity,
            selectedArtUrl: dc.selectedArtUrl ?? null,
            card: dc.card,
          });
        }

        dispatch({
          type: "LOAD_DECK",
          state: {
            id: data.id,
            name: data.name,
            format: data.format ?? "Standard",
            leader: data.leader,
            cards: cardsMap,
            sleeveUrl: data.sleeveUrl ?? null,
            donArtUrl: data.donArtUrl ?? null,
            donBackUrl: data.donBackUrl ?? null,
            testOrder: data.testOrder,
            lastSavedAt: new Date(data.updatedAt),
          },
        });

        if (data.leaderArtUrl) {
          setLeaderSelectedArtUrl(data.leaderArtUrl);
        }
      } catch {
        toast.error("Couldn't load that deck. Returning to your deck list.");
        router.push("/decks");
      } finally {
        setIsLoading(false);
      }
    }

    loadDeck();
  }, [deckId, router]);

  // Keep the browser-native warning for refresh, tab close, and external nav.
  useEffect(() => {
    if (!state.isDirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state.isDirty]);

  // Validation — walks every card and parses effect schemas, so only rerun
  // when the deck actually changes
  const validation = useMemo(() => {
    const cardsArray: DeckCard[] = Array.from(state.cards.values());
    const leaderForValidation: DeckLeader | null = state.leader
      ? {
          ...state.leader,
          effectText: state.leader.effectText || "",
        }
      : null;
    return validateDeck(leaderForValidation, cardsArray);
  }, [state.leader, state.cards]);

  // Save deck
  const saveDeck = useCallback(async () => {
    if (!state.leader) return;

    dispatch({ type: "SAVE_START" });

    const payload = {
      name: state.name,
      leaderId: state.leader.id,
      leaderArtUrl: leaderSelectedArtUrl ?? null,
      sleeveUrl: state.sleeveUrl ?? null,
      donArtUrl: state.donArtUrl ?? null,
      donBackUrl: state.donBackUrl ?? null,
      testOrder: state.testOrder ?? null,
      format: state.format,
      cards: Array.from(state.cards.values()).map((c) => ({
        cardId: c.cardId,
        quantity: c.quantity,
        selectedArtUrl: c.selectedArtUrl ?? null,
      })),
    };

    try {
      const { data } = state.id
        ? await apiPatch(
            `/api/decks/${state.id}`,
            payload,
            SaveDeckResponseSchema
          )
        : await apiPost("/api/decks", payload, SaveDeckResponseSchema);

      dispatch({ type: "SAVE_SUCCESS", id: data.id });

      if (!state.id) {
        router.replace(`/decks/${data.id}/edit`);
      }
      // The deck page and Your Decks may be cached; Back must show this save.
      router.refresh();
    } catch (err) {
      dispatch({ type: "SAVE_ERROR" });
      toast.error(
        err instanceof ApiError
          ? `Save failed: ${err.message}`
          : "Save failed. Your changes are still here — try again."
      );
    }
  }, [state, leaderSelectedArtUrl, router]);

  // Add card handler
  const addCard = useCallback((card: DeckCardEntry["card"]) => {
    if (card.type === "Leader") {
      dispatch({
        type: "SET_LEADER",
        leader: {
          id: card.id,
          name: card.name,
          color: card.color,
          type: card.type,
          life: card.life ?? null,
          power: card.power,
          imageUrl: card.imageUrl,
          traits: card.traits,
          effectText: card.effectText || "",
          attribute: card.attribute || [],
          effectSchema: card.effectSchema ?? null,
        },
      });
    } else {
      dispatch({ type: "ADD_CARD", card });
    }
  }, []);

  const removeCard = useCallback((cardId: string) => {
    dispatch({ type: "DECREMENT_CARD", cardId });
  }, []);

  const setArtVariant = useCallback((cardId: string, artUrl: string | null) => {
    dispatch({ type: "SET_ART_VARIANT", cardId, artUrl });
  }, []);

  const handleImport = useCallback(
    (leader: DeckLeaderEntry | null, cards: DeckCardEntry[]) => {
      dispatch({ type: "IMPORT_CARDS", leader, cards });
      setShowImport(false);
    },
    []
  );

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <div className="text-content-tertiary">Loading deck…</div>
      </div>
    );
  }

  return (
    <div className="bg-background text-content-primary flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Header bar */}
      <DeckBuilderHeader
        name={state.name}
        isDirty={state.isDirty}
        isSaving={state.isSaving}
        hasLeader={!!state.leader}
        lastSavedAt={state.lastSavedAt}
        onNameChange={(name) => dispatch({ type: "SET_NAME", name })}
        onSave={saveDeck}
        onClear={() => dispatch({ type: "CLEAR_DECK" })}
      />

      {/* Main split layout */}
      <div className="flex min-h-0 flex-1">
        {/* Left column: context-dependent */}
        <div className="border-border flex w-[420px] shrink-0 flex-col overflow-hidden border-r">
          {activeTab === "cards" && (
            <DeckBuilderSearch
              onAddCard={addCard}
              onRemoveCard={removeCard}
              onSetArtVariant={setArtVariant}
              deckCards={state.cards}
              leader={state.leader}
            />
          )}
          {activeTab === "backs" && (
            <div className="flex-1 overflow-y-auto">
              <SleevePicker
                selectedUrl={state.sleeveUrl}
                onSelect={(url) =>
                  dispatch({ type: "SET_SLEEVE", sleeveUrl: url })
                }
              />
            </div>
          )}
          {activeTab === "don" && (
            <div className="flex-1 overflow-y-auto">
              <DonPicker
                selectedUrl={state.donArtUrl}
                onSelect={(url) =>
                  dispatch({ type: "SET_DON_ART", donArtUrl: url })
                }
              />
            </div>
          )}
          {activeTab === "don-backs" && (
            <div className="flex-1 overflow-y-auto">
              <DonBackPicker
                selectedUrl={state.donBackUrl}
                onSelect={(url) =>
                  dispatch({ type: "SET_DON_BACK", donBackUrl: url })
                }
              />
            </div>
          )}
        </div>

        {/* Right: Deck editor with tabs */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <TabsRoot
            defaultValue="cards"
            className="flex min-h-0 flex-1 flex-col"
            onValueChange={setActiveTab}
          >
            {/* Tab bar */}
            <div className="flex items-center justify-between px-5 pt-4">
              <TabsList>
                <TabsTrigger value="cards">Cards</TabsTrigger>
                <TabsTrigger value="backs">Backs</TabsTrigger>
                <TabsTrigger value="don">DON</TabsTrigger>
                <TabsTrigger value="don-backs">DON Backs</TabsTrigger>
                <TabsTrigger value="test-order">Test Order</TabsTrigger>
              </TabsList>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowImport(true)}
                  className="border-border text-content-secondary hover:bg-secondary hover:text-content-primary rounded-md border px-3 py-1 text-sm font-medium transition-colors"
                >
                  Import
                </button>
                <button
                  onClick={() => setShowExport(true)}
                  className="border-border text-content-secondary hover:bg-secondary hover:text-content-primary rounded-md border px-3 py-1 text-sm font-medium transition-colors"
                >
                  Export
                </button>
              </div>
            </div>

            {/* Cards tab */}
            <TabsContent value="cards" className="flex min-h-0 flex-1">
              <div className="flex-1 overflow-y-auto p-5">
                <DeckBuilderList
                  cards={Array.from(state.cards.values())}
                  leader={state.leader}
                  leaderArtUrl={leaderSelectedArtUrl}
                  onIncrement={(id) =>
                    dispatch({ type: "INCREMENT_CARD", cardId: id })
                  }
                  onDecrement={(id) =>
                    dispatch({ type: "DECREMENT_CARD", cardId: id })
                  }
                  onSetArtVariant={setArtVariant}
                  onAddCard={addCard}
                  onRemoveLeader={() => {
                    dispatch({ type: "REMOVE_LEADER" });
                    setLeaderSelectedArtUrl(null);
                  }}
                  onSetLeaderArt={setLeaderSelectedArtUrl}
                  totalCards={validation.stats.totalCards}
                />

                {/* Validation */}
                <div className="mt-6">
                  <DeckBuilderValidation
                    results={validation.results}
                    totalCards={validation.stats.totalCards}
                  />
                </div>
              </div>
            </TabsContent>

            {/* Backs tab */}
            <TabsContent value="backs" className="flex min-h-0 flex-1">
              <div className="flex-1 overflow-y-auto p-5">
                <DeckBuilderBacks
                  cards={Array.from(state.cards.values())}
                  leader={state.leader}
                  sleeveUrl={state.sleeveUrl}
                />
              </div>
            </TabsContent>

            {/* DON tab */}
            <TabsContent value="don" className="flex min-h-0 flex-1">
              <DeckBuilderDon donArtUrl={state.donArtUrl} />
            </TabsContent>

            {/* DON!! backs tab */}
            <TabsContent value="don-backs" className="flex min-h-0 flex-1">
              <DeckBuilderDonBacks donBackUrl={state.donBackUrl} />
            </TabsContent>

            {/* Test Order tab */}
            <TabsContent value="test-order" className="flex min-h-0 flex-1">
              <div className="flex-1 overflow-y-auto p-5">
                <TestOrderEditor
                  leader={state.leader}
                  cards={state.cards}
                  testOrder={state.testOrder}
                  onChangeTestOrder={(testOrder) =>
                    dispatch({ type: "SET_TEST_ORDER", testOrder })
                  }
                />
              </div>
            </TabsContent>
          </TabsRoot>
        </div>
      </div>

      {/* Modals */}
      {showImport && (
        <ImportModal
          onImport={handleImport}
          onClose={() => setShowImport(false)}
        />
      )}
      {showExport && (
        <ExportModal
          name={state.name}
          leader={state.leader}
          cards={Array.from(state.cards.values())}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
}
