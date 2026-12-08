import type { OpsShared } from "@t3tools/client-runtime/supersteward/teamOverview";
import * as Schema from "effect/Schema";
import { T, useGT, useMessages } from "gt-react";
import { EllipsisIcon, StarIcon } from "lucide-react";
import { useState } from "react";

import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/menu";
import { cn } from "../lib/utils";
import { formatRelativeTimeLabel } from "../timestampFormat";
import { useCustomerFace } from "./customerFace";
import { PROJECT_SHELF } from "./CustomerProjectCard";
import { button, EMPTY, FIELD, LIST, PAGE, PAGE_TITLE } from "./looks";
import { OpsPeopleError, pickOpsShared, removeOpsShared, useOpsOverview } from "./opsSource";
import { PageThumbnail } from "./ProjectCover";
import {
  ownShareable,
  pickable,
  SHARE_NOTE_LENGTH,
  SHARE_TITLE_LENGTH,
  shelfMatches,
  shelfRows,
  type Shareable,
} from "./shelf.logic";
import {
  shareTeamProject,
  unshareTeamProject,
  useDeskEnvironmentId,
  useTeamOverview,
} from "./teamSource";
import { useFaceProjects, useNowMs } from "./useFaceData";

const FRAME = "relative aspect-16/10 overflow-hidden rounded-lg shadow-(--customer-shadow-card)";

/** What one card lets the person looking do; null leaves the control out. */
interface CardActions {
  readonly pick: ((picked: boolean) => void) | null;
  readonly remove: (() => void) | null;
}

function ShelfCard(props: {
  entry: OpsShared;
  nowMs: number;
  busy: boolean;
  actions: CardActions;
}) {
  const gt = useGT();
  const messages = useMessages();
  const { entry, actions } = props;
  const cover =
    entry.address === null ? (
      <div className={cn(FRAME, "flex items-center justify-center bg-muted px-6 text-center")}>
        <span className="text-(length:--customer-note) text-muted-foreground">
          <T>Its page is not up right now.</T>
        </span>
      </div>
    ) : (
      <a
        href={entry.address}
        target="_blank"
        rel="noreferrer"
        aria-label={gt("Open {title}", { title: entry.title })}
        className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <PageThumbnail
          key={`${entry.address}@${entry.published_at ?? ""}`}
          src={entry.address}
          title={entry.title}
        />
      </a>
    );
  return (
    <article className="group flex min-w-0 flex-col gap-2.5" data-testid="shelf-card">
      {cover}
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <h3 className="flex min-w-0 flex-1 items-center gap-1.5 font-medium">
            {entry.picked ? (
              <StarIcon
                aria-label={gt("Picked by a manager")}
                className="size-3.5 shrink-0 fill-current"
              />
            ) : null}
            <span className="truncate">{entry.title}</span>
          </h3>
          {actions.pick === null && actions.remove === null ? null : (
            <Menu>
              <MenuTrigger
                render={
                  <button
                    type="button"
                    aria-label={gt("More for {title}", { title: entry.title })}
                    disabled={props.busy}
                    className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-popup-open:bg-muted [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100 [@media(hover:hover)]:data-popup-open:opacity-100"
                  />
                }
              >
                <EllipsisIcon aria-hidden className="size-4" />
              </MenuTrigger>
              <MenuPopup align="end">
                {actions.pick === null ? null : (
                  <MenuItem onClick={() => actions.pick?.(!entry.picked)}>
                    {entry.picked ? (
                      <T context="menu: stop showing this project first">Unpick</T>
                    ) : (
                      <T context="menu: show this project first to everyone">Pick</T>
                    )}
                  </MenuItem>
                )}
                {actions.remove === null ? null : (
                  <MenuItem variant="destructive" onClick={actions.remove}>
                    <T context="menu: take this project out of the recommended projects; its page stays online">
                      Stop sharing
                    </T>
                  </MenuItem>
                )}
              </MenuPopup>
            </Menu>
          )}
        </div>
        {entry.note === "" ? null : (
          <p className="line-clamp-2 text-(length:--customer-note)/4.5 text-muted-foreground">
            {entry.note}
          </p>
        )}
        <p className="text-(length:--customer-note) text-muted-foreground">
          {gt("{name} · {when}", {
            name: entry.by_name,
            when: formatRelativeTimeLabel(entry.shared_at, props.nowMs, messages),
            $context: "who shared a project with the team, and how long ago",
          })}
        </p>
      </div>
    </article>
  );
}

/** Asks before a project leaves the recommended projects; null shows nothing. */
function StopSharingDialog(props: {
  entry: OpsShared | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const gt = useGT();
  return (
    <Dialog
      open={props.entry !== null}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogPopup className="sm:max-w-md" data-testid="stop-sharing">
        <DialogHeader>
          <DialogTitle>
            {gt("Stop sharing {title}?", { title: props.entry?.title ?? "" })}
          </DialogTitle>
          <DialogDescription>
            <T>
              It leaves the recommended projects. Its page stays online, and it can be shared again
              later.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <button type="button" className={button("lined")} onClick={props.onClose}>
            <T>Cancel</T>
          </button>
          <button type="button" className={button("ink")} onClick={props.onConfirm}>
            <T context="button: confirm taking this project out of the recommended projects">
              Stop sharing
            </T>
          </button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

/** A person puts one of their own live projects out for the team, in their own words. */
function ShareDialog(props: {
  open: boolean;
  choices: ReadonlyArray<Shareable>;
  onShare: (shared: { project: string; title: string; note: string }) => Promise<boolean>;
  onClose: () => void;
}) {
  const gt = useGT();
  const [chosen, setChosen] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  const project = props.choices.find((choice) => choice.id === chosen) ?? props.choices[0] ?? null;
  const said = title ?? project?.title ?? "";
  const close = () => {
    setChosen(null);
    setTitle(null);
    setNote("");
    setRefused(false);
    props.onClose();
  };
  const submit = () => {
    if (project === null) return;
    setBusy(true);
    setRefused(false);
    void props
      .onShare({ project: project.id, title: said.trim(), note: note.trim() })
      .then((taken) => {
        setBusy(false);
        if (taken) close();
        else setRefused(true);
      });
  };
  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup className="sm:max-w-md" data-testid="share-project">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <T>Share a project</T>
            </DialogTitle>
            <DialogDescription>
              <T>
                It joins the recommended projects, where everyone can open its page. Your
                conversation about it stays yours.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              {project === null ? (
                <p className="text-muted-foreground">
                  <T>
                    Nothing to share yet. A project can be shared once its page is live and it is
                    not here already.
                  </T>
                </p>
              ) : (
                <>
                  {props.choices.length > 1 ? (
                    <label className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium">
                        <T>Project</T>
                      </span>
                      <select
                        className={FIELD}
                        value={project.id}
                        onChange={(event) => {
                          setChosen(event.target.value);
                          setTitle(null);
                        }}
                      >
                        {props.choices.map((choice) => (
                          <option key={choice.id} value={choice.id}>
                            {choice.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <label className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">
                      <T context="label: the name a shared project is shown under">Title</T>
                    </span>
                    <input
                      className={FIELD}
                      value={said}
                      maxLength={SHARE_TITLE_LENGTH}
                      onChange={(event) => setTitle(event.target.value)}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">
                      <T>A line about it</T>
                    </span>
                    <textarea
                      className={cn(FIELD, "h-20 resize-none py-2")}
                      value={note}
                      maxLength={SHARE_NOTE_LENGTH}
                      placeholder={gt("What it is and who it is for")}
                      onChange={(event) => setNote(event.target.value)}
                    />
                  </label>
                </>
              )}
              {refused ? (
                <p className="text-sm text-error-foreground" role="alert">
                  <T>The team's service did not take it. Try again in a moment.</T>
                </p>
              ) : null}
            </div>
          </DialogPanel>
          <DialogFooter>
            <button type="button" className={button("lined")} disabled={busy} onClick={close}>
              <T>Cancel</T>
            </button>
            <button
              type="submit"
              className={button("ink")}
              disabled={busy || project === null || said.trim() === ""}
            >
              <T context="button: put this project among the recommended ones">Share</T>
            </button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

/** A manager chooses which live projects the whole team is shown first. */
function PickDialog(props: {
  open: boolean;
  choices: ReadonlyArray<Shareable>;
  busy: boolean;
  onPick: (project: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogPopup className="sm:max-w-md" data-testid="pick-project">
        <DialogHeader>
          <DialogTitle>
            <T>Recommend projects</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              A pick is shown first to everyone. Picking a project nobody shared puts it out too.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {props.choices.length === 0 ? (
            <p className="text-muted-foreground">
              <T>Every live project is picked already.</T>
            </p>
          ) : (
            <ul className={LIST}>
              {props.choices.map((choice) => (
                <li key={choice.id} className="flex min-w-0 items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1 truncate">{choice.title}</span>
                  <button
                    type="button"
                    className={button("lined", "small")}
                    disabled={props.busy}
                    onClick={() => props.onPick(choice.id)}
                  >
                    <T context="button: show this project first to everyone">Pick</T>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogPanel>
        <DialogFooter>
          <button type="button" className={button("lined")} onClick={props.onClose}>
            <T>Done</T>
          </button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

/** What the team put out for each other: the managers' picks first, then everything else shared. */
export function FaceShelfPage() {
  const gt = useGT();
  const operator = useCustomerFace().face === "operator";
  const nowMs = useNowMs();
  const desk = useDeskEnvironmentId();
  const team = useTeamOverview();
  const ops = useOpsOverview();
  const { projects } = useFaceProjects();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<OpsShared | null>(null);
  const [query, setQuery] = useState("");
  // A manager changes the shelf through the console, so what they see is the console's own answer.
  const managed = operator && ops.status === "ready" ? ops.overview : null;
  const overview =
    managed ?? (team.status === "ready" || team.status === "lost" ? team.overview : null);
  const showcase = overview?.showcase ?? [];
  const rows = shelfRows(shelfMatches(showcase, query));
  const isRefusal = Schema.is(OpsPeopleError);
  const asManager = (change: Promise<void>) => {
    setBusy(true);
    setRefusal(null);
    change.then(
      () => setBusy(false),
      (error: unknown) => {
        setBusy(false);
        setRefusal(
          !isRefusal(error)
            ? gt("The team's service did not answer.")
            : error.reason === "signed-out"
              ? gt("The console sign-in ran out. Paste a new console link.")
              : error.reason,
        );
      },
    );
  };
  const asOwner = (project: string) => {
    if (desk === null) return;
    setBusy(true);
    setRefusal(null);
    void unshareTeamProject(desk, project).then((taken) => {
      setBusy(false);
      if (!taken) setRefusal(gt("The team's service did not take it. Try again in a moment."));
    });
  };
  const actionsOf = (entry: OpsShared): CardActions =>
    managed !== null
      ? {
          pick: (picked) => asManager(pickOpsShared(entry.id, picked)),
          remove: () => setLeaving(entry),
        }
      : { pick: null, remove: entry.mine && desk !== null ? () => setLeaving(entry) : null };
  const stopSharing = () => {
    if (leaving === null) return;
    if (managed !== null) asManager(removeOpsShared(leaving.id));
    else asOwner(leaving.id);
    setLeaving(null);
  };
  const grid = (entries: ReadonlyArray<OpsShared>) => (
    <div className={PROJECT_SHELF}>
      {entries.map((entry) => (
        <ShelfCard
          key={entry.id}
          entry={entry}
          nowMs={nowMs}
          busy={busy}
          actions={actionsOf(entry)}
        />
      ))}
    </div>
  );
  const canAdd = managed !== null || desk !== null;
  return (
    <main className={PAGE}>
      <div className="flex items-center gap-3">
        <h1 className={cn(PAGE_TITLE, "flex-1")}>
          <T>Recommended projects</T>
        </h1>
        {canAdd ? (
          <button type="button" className={button("ink")} onClick={() => setAdding(true)}>
            {managed !== null ? <T>Pick projects</T> : <T>Share a project</T>}
          </button>
        ) : null}
      </div>
      {refusal === null ? null : (
        <p className="text-sm text-error-foreground" role="alert">
          {refusal}
        </p>
      )}
      {overview === null ? (
        <div className={EMPTY}>
          <T>Join a team to see its recommended projects.</T>
        </div>
      ) : showcase.length === 0 ? (
        <div className={EMPTY}>
          <T>Nothing here yet. Share a project whose page is live and everyone will see it.</T>
        </div>
      ) : (
        <>
          <input
            type="search"
            className={cn(FIELD, "max-w-sm")}
            value={query}
            aria-label={gt("Search recommended projects")}
            placeholder={gt("Search by title, introduction or maker")}
            onChange={(event) => setQuery(event.target.value)}
          />
          {rows.picked.length + rows.rest.length === 0 ? (
            <div className={EMPTY}>
              <T>No project matches that search.</T>
            </div>
          ) : null}
          {rows.picked.length === 0 ? null : (
            <section className="flex flex-col gap-3.5">
              <h2 className="text-base font-semibold">
                <T context="heading: projects a manager chose to show first">Picks</T>
              </h2>
              {grid(rows.picked)}
            </section>
          )}
          {rows.rest.length === 0 ? null : (
            <section className="flex flex-col gap-3.5">
              <h2 className="text-base font-semibold">
                <T>Shared by others</T>
              </h2>
              {grid(rows.rest)}
            </section>
          )}
        </>
      )}
      <StopSharingDialog entry={leaving} onConfirm={stopSharing} onClose={() => setLeaving(null)} />
      {managed !== null ? (
        <PickDialog
          open={adding}
          choices={pickable(managed.projects, showcase)}
          busy={busy}
          onPick={(project) => asManager(pickOpsShared(project, true))}
          onClose={() => setAdding(false)}
        />
      ) : (
        <ShareDialog
          open={adding}
          choices={ownShareable(projects, showcase)}
          onShare={(shared) =>
            desk === null ? Promise.resolve(false) : shareTeamProject(desk, shared)
          }
          onClose={() => setAdding(false)}
        />
      )}
    </main>
  );
}
