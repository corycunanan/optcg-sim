-- OPT-1136: card search matches effect text, Trigger text and traits as well as
-- names. Additive indexes only; pg_trgm is already installed (OPT-380).
CREATE INDEX "cards_effectText_trgm_idx"
  ON "cards" USING GIN ("effectText" gin_trgm_ops);

CREATE INDEX "cards_triggerText_trgm_idx"
  ON "cards" USING GIN ("triggerText" gin_trgm_ops);

CREATE INDEX "cards_traits_idx" ON "cards" USING GIN ("traits");
