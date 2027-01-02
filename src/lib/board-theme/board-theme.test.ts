import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BoardThemeConfigSchema } from "./config";
import { BUILTIN_IMAGE_URLS, STARTER_THEMES } from "./starters";
import {
  BOARD_TEXTURES,
  boardTexture,
  textureThumbUrl,
  textureUrl,
} from "./textures";

const inPublic = (url: string) => existsSync(join(process.cwd(), "public", url));

describe("board textures", () => {
  it("has unique ids and a file and thumbnail for each", () => {
    expect(new Set(BOARD_TEXTURES.map((t) => t.id)).size).toBe(
      BOARD_TEXTURES.length
    );
    for (const texture of BOARD_TEXTURES) {
      expect(inPublic(textureUrl(texture.id)), texture.id).toBe(true);
      expect(inPublic(textureThumbUrl(texture.id)), texture.id).toBe(true);
      expect(texture.author).not.toBe("");
    }
  });
});

describe("starter themes", () => {
  it("are valid themes that use textures and images which exist", () => {
    for (const { id, config } of STARTER_THEMES) {
      expect(BoardThemeConfigSchema.safeParse(config).success, id).toBe(true);
      expect(boardTexture(config.background.textureId!), id).toBeDefined();
      if (config.mat.imageId) {
        expect(inPublic(BUILTIN_IMAGE_URLS[config.mat.imageId]), id).toBe(true);
      }
    }
  });
});
