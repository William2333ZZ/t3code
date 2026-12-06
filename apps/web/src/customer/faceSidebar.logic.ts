export type UiFace = "customer" | "operator";

export type SidebarItemId = "home" | "attention" | "projects" | "team" | "shelf";

/**
 * The sidebar's navigation, the same in both faces: nothing in either waits on a person's
 * decision. A project's documents are a tab of the project itself, not a place of their own.
 */
export const SIDEBAR_ITEMS: ReadonlyArray<SidebarItemId> = ["home", "projects", "team", "shelf"];

function segmentsOf(pathname: string): ReadonlyArray<string> {
  return pathname.split("/").filter((segment) => segment.length > 0);
}

/** The project a /c path is about, if any. */
export function projectOfPath(
  pathname: string,
): { readonly environmentId: string; readonly projectId: string } | null {
  const segments = segmentsOf(pathname).map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });
  if (segments[0] !== "c" || segments.length !== 3 || segments[1] === "docs") return null;
  return { environmentId: segments[1]!, projectId: segments[2]! };
}

/** Which item a /c path belongs to; a project's workspace belongs to none. */
export function activeSidebarItem(pathname: string): SidebarItemId | null {
  const segments = segmentsOf(pathname);
  if (segments[0] !== "c") return null;
  if (segments.length === 1) return "home";
  switch (segments[1]) {
    case "attention":
      return "attention";
    case "projects":
      return "projects";
    case "team":
      return "team";
    case "shelf":
      return "shelf";
    default:
      return null;
  }
}

/** Inside a project the sidebar folds to an icon rail, unless the person opened it there. */
export function sidebarCollapsed(
  inProject: boolean,
  toggledIn: "project" | "page" | null,
): boolean {
  return inProject ? toggledIn !== "project" : toggledIn === "page";
}
