import type { ProjectEntry } from "@t3tools/contracts";

export const DOCS_DIRECTORY = "docs";

/** Whether a listing of the project's root holds a docs/ folder. */
export function hasDocsFolder(entries: ReadonlyArray<ProjectEntry>): boolean {
  return entries.some((entry) => entry.kind === "directory" && entry.path === DOCS_DIRECTORY);
}

/** The folders directly inside a listed folder of docs/, by path. */
export function projectDocFolders(entries: ReadonlyArray<ProjectEntry>): ReadonlyArray<string> {
  return entries
    .filter((entry) => entry.kind === "directory" && entry.path.startsWith(`${DOCS_DIRECTORY}/`))
    .map((entry) => entry.path)
    .sort((left, right) => left.localeCompare(right));
}

const DOC_IMAGE = /\.(png|jpe?g|gif|webp)$/i;

/** Whether a document is a picture, shown as itself rather than read as text. */
export function isDocImage(path: string): boolean {
  return DOC_IMAGE.test(path);
}

const DOC_PAGE = /\.html?$/i;

/** Whether a document is a web page, shown as the page rather than as its source. */
export function isDocPage(path: string): boolean {
  return DOC_PAGE.test(path);
}

/** The Markdown files, web pages and pictures of a listed folder of docs/, a README first, then by path. */
export function projectDocFiles(entries: ReadonlyArray<ProjectEntry>): ReadonlyArray<string> {
  return readmeFirst(
    entries
      .filter(
        (entry) =>
          entry.kind === "file" &&
          entry.path.startsWith(`${DOCS_DIRECTORY}/`) &&
          (/\.(md|markdown)$/i.test(entry.path) || isDocPage(entry.path) || isDocImage(entry.path)),
      )
      .map((entry) => entry.path),
  );
}

function readmeFirst(paths: ReadonlyArray<string>): ReadonlyArray<string> {
  const isReadme = (path: string) => /(^|\/)readme\.(md|markdown)$/i.test(path);
  return [...paths].sort(
    (left, right) => Number(isReadme(right)) - Number(isReadme(left)) || left.localeCompare(right),
  );
}

export type DocNode =
  | {
      readonly kind: "folder";
      readonly path: string;
      readonly name: string;
      readonly children: ReadonlyArray<DocNode>;
    }
  | { readonly kind: "file"; readonly path: string; readonly name: string };

/** Paths under docs/ as a folder tree: in each folder its folders first, then its files, a README first. */
export function docTree(paths: ReadonlyArray<string>): ReadonlyArray<DocNode> {
  type Folder = { folders: Map<string, Folder>; files: string[] };
  const root: Folder = { folders: new Map(), files: [] };
  for (const path of paths) {
    const parts = path.split("/").slice(path.startsWith(`${DOCS_DIRECTORY}/`) ? 1 : 0);
    let at = root;
    for (const part of parts.slice(0, -1)) {
      const next = at.folders.get(part) ?? { folders: new Map(), files: [] };
      at.folders.set(part, next);
      at = next;
    }
    at.files.push(path);
  }
  const build = (folder: Folder, prefix: string): ReadonlyArray<DocNode> => [
    ...[...folder.folders.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, inner]): DocNode => {
        const path = `${prefix}/${name}`;
        return { kind: "folder", path, name, children: build(inner, path) };
      }),
    ...readmeFirst(folder.files).map((path): DocNode => ({
      kind: "file",
      path,
      name: docTitle(path),
    })),
  ];
  return build(root, DOCS_DIRECTORY);
}

/** A file's or folder's name for a list: its last path segment, without a Markdown or page extension. */
export function docTitle(path: string): string {
  return (path.split("/").at(-1) ?? path).replace(/\.(md|markdown|html?)$/i, "");
}

/** What the team keeps under docs/ for itself: the proof a verifier collects, and the engineers' own pages. */
const TEAM_FOLDERS = ["设计/", "验证/", "evidence", "screenshots/", "截图/", "videos/"];
const TEAM_PAGES = new Set(["README.md", "上线.md", "决定.md", "验收记录.md"]);

/**
 * The documents a team project shows a customer: what was asked for, how the product stands, the
 * references looked up before building, and any page the team delivered (a report, a guide).
 * The proof a verifier collects and the engineers' own pages are theirs; an operator sees every one.
 */
export function customerDocPaths(paths: ReadonlyArray<string>): ReadonlyArray<string> {
  return paths.filter((path) => {
    const inside = path.slice(DOCS_DIRECTORY.length + 1);
    if (inside === "设计/产品现状.md") return true;
    const name = inside.split("/").at(-1) ?? inside;
    if (name === "README.md" || name.startsWith("_")) return false;
    if (["需求/", "参考/"].some((shown) => inside.startsWith(shown))) return true;
    if (TEAM_PAGES.has(inside) || TEAM_FOLDERS.some((kept) => inside.startsWith(kept)))
      return false;
    return /\.(md|markdown|html?)$/i.test(name);
  });
}
