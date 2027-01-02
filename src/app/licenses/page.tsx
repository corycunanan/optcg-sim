import {
  BOARD_TEXTURES,
  textureThumbUrl,
  type BoardTexture,
} from "@/lib/board-theme/textures";

export const metadata = {
  title: "Licenses — OPTCG Simulator",
};

/** Artists with more textures than this get their own block. */
const OWN_BLOCK_MIN = 3;

const OTHER_ART = [
  {
    work: "Fabric 086 (playmat felt)",
    author: "ambientCG",
    license: "CC0",
    href: "https://ambientcg.com/view?id=Fabric086",
  },
  {
    work: "Mare del Sud (sea chart)",
    author: "Vincenzo Coronelli",
    license: "Public domain",
    href: "https://commons.wikimedia.org/wiki/Category:Maps_by_Vincenzo_Coronelli",
  },
  {
    work: "Under the Wave off Kanagawa (Great wave theme)",
    author: "Katsushika Hokusai",
    license: "Public domain",
    href: "https://www.metmuseum.org/art/collection/search/45434",
  },
];

const FONTS = [
  {
    work: "Erode",
    author: "Indian Type Foundry",
    license: "ITF Free Font License",
    href: "https://www.fontshare.com/fonts/erode",
  },
  {
    work: "Public Sans",
    author: "USWDS",
    license: "SIL Open Font License 1.1",
    href: "https://github.com/uswds/public-sans",
  },
  {
    work: "Geist Mono",
    author: "Vercel",
    license: "SIL Open Font License 1.1",
    href: "https://github.com/vercel/geist-font",
  },
];

const linkStyles =
  "text-link underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-border-focus";

function byAuthor(): [string, BoardTexture[]][] {
  const authors = new Map<string, BoardTexture[]>();
  for (const texture of BOARD_TEXTURES) {
    const list = authors.get(texture.author) ?? [];
    list.push(texture);
    authors.set(texture.author, list);
  }
  return [...authors].sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])
  );
}

function TextureCredit({ texture }: { texture: BoardTexture }) {
  return (
    <li className="flex items-start gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={textureThumbUrl(texture.id)}
        alt=""
        loading="lazy"
        className="size-12 shrink-0 rounded-md object-cover"
      />
      <div className="min-w-0 text-sm">
        <a className={linkStyles} href={texture.sourceUrl}>
          {texture.title}
        </a>
        <p className="text-content-secondary">
          {texture.author} ·{" "}
          <a className={linkStyles} href={texture.licenseUrl}>
            {texture.license}
          </a>
        </p>
      </div>
    </li>
  );
}

function CreditList({
  title,
  entries,
}: {
  title: string;
  entries: typeof OTHER_ART;
}) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-display text-xl">{title}</h2>
      <ul className="flex flex-col gap-2">
        {entries.map((entry) => (
          <li key={entry.work} className="text-sm">
            <a className={linkStyles} href={entry.href}>
              {entry.work}
            </a>
            <span className="text-content-secondary">
              {" "}
              by {entry.author} · {entry.license}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function LicensesPage() {
  const authors = byAuthor();
  const major = authors.filter(([, list]) => list.length >= OWN_BLOCK_MIN);
  const others = authors
    .filter(([, list]) => list.length < OWN_BLOCK_MIN)
    .flatMap(([, list]) => list);
  const grid = "grid gap-4 sm:grid-cols-2 lg:grid-cols-4";

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-3xl">Licenses</h1>
        <p className="text-content-secondary max-w-2xl text-base">
          These artists made the art on your game board. We resized their
          textures, and board themes can change the colors.
        </p>
      </div>
      {major.map(([author, textures]) => (
        <section key={author} className="flex flex-col gap-4">
          <h2 className="font-display text-xl">{author}</h2>
          <ul className={grid}>
            {textures.map((texture) => (
              <TextureCredit key={texture.id} texture={texture} />
            ))}
          </ul>
        </section>
      ))}
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-xl">More artists</h2>
        <ul className={grid}>
          {others.map((texture) => (
            <TextureCredit key={texture.id} texture={texture} />
          ))}
        </ul>
      </section>
      <CreditList title="Playmat and themes" entries={OTHER_ART} />
      <CreditList title="Fonts" entries={FONTS} />
    </main>
  );
}
