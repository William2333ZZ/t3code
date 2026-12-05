import { T, useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { useEffect, useState } from "react";

import { useStableCallback } from "../hooks/useStableCallback";

import { cn } from "../lib/utils";
import { button, FIELD } from "./looks";
import {
  listOpsCharacters,
  OpsPeopleError,
  opsAddress,
  setOpsCharacter,
  type OpsCharacter,
} from "./opsSource";

type Kind = "creature" | "object" | "character" | "";

type Listing =
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly total: number;
      readonly characters: ReadonlyArray<OpsCharacter>;
      readonly more: boolean;
    }
  | { readonly status: "failed"; readonly reason: string };

/** The characters of the team's service, to pick the one an employee is shown as. One character, one employee. */
export function CharacterPicker(props: {
  base: string;
  employee: { readonly id: string; readonly name: string };
  /** Each employee's name by id, to say whose a taken character is. */
  names: ReadonlyMap<string, string>;
  onDone: () => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind>("creature");
  const [listing, setListing] = useState<Listing | null>(null);
  const [changing, setChanging] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const refused = Schema.is(OpsPeopleError);
  const reason = (error: unknown) =>
    !refused(error)
      ? gt("The team's service did not answer.")
      : error.reason === "signed-out"
        ? gt("The console sign-in ran out. Paste a new console link.")
        : error.reason;

  const load = useStableCallback(
    (asked: { query: string; kind: Kind }, known: ReadonlyArray<OpsCharacter>) => {
      if (known.length === 0) setListing({ status: "loading" });
      listOpsCharacters({ ...asked, offset: known.length }).then(
        (answer) => {
          const characters = [...known, ...answer.characters];
          setListing({
            status: "ready",
            total: answer.total,
            characters,
            more: characters.length < answer.total && answer.characters.length > 0,
          });
        },
        (error: unknown) => setListing({ status: "failed", reason: reason(error) }),
      );
    },
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the first screenful comes from the team's service when the picker opens
  useEffect(() => {
    load({ query: "", kind: "creature" }, []);
  }, [load]);

  const choose = (character: OpsCharacter) => {
    setChanging(character.slug);
    setRefusal(null);
    setOpsCharacter(props.employee.id, character.slug).then(props.onDone, (error: unknown) => {
      setChanging(null);
      setRefusal(reason(error));
    });
  };

  const kinds: ReadonlyArray<{ readonly kind: Kind; readonly label: string }> = [
    { kind: "creature", label: gt("Creatures", { $context: "filter: animal-like characters" }) },
    { kind: "object", label: gt("Objects", { $context: "filter: characters that are things" }) },
    {
      kind: "character",
      label: gt("Fan characters", {
        $context: "filter: characters drawn after existing films, games or shows",
      }),
    },
    { kind: "", label: gt("All", { $context: "filter: every kind of character" }) },
  ];

  return (
    <div className="flex flex-col gap-2.5" data-testid="character-picker">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-(length:--customer-note) font-semibold">
          {gt("A character for {name}", { name: props.employee.name })}
        </span>
        <button type="button" onClick={props.onDone} className={button("bare", "small")}>
          <T context="button: close the character picker without changing anything">Cancel</T>
        </button>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          load({ query, kind }, []);
        }}
      >
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={gt("Search by name")}
          aria-label={gt("Search by name")}
          className={cn(FIELD, "h-7 flex-1 text-(length:--customer-note)")}
        />
        <button type="submit" className={button("lined", "small")}>
          <T context="button: run the character search">Search</T>
        </button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {kinds.map((entry) => (
          <button
            key={entry.kind}
            type="button"
            aria-pressed={kind === entry.kind}
            onClick={() => {
              setKind(entry.kind);
              load({ query, kind: entry.kind }, []);
            }}
            className={cn(
              "cursor-pointer rounded-full px-2.5 py-0.5 text-xs font-medium",
              kind === entry.kind
                ? "bg-primary text-primary-foreground"
                : "bg-muted hover:bg-(--customer-fill-2)",
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>
      {kind === "character" || kind === "" ? (
        <div className="text-xs text-muted-foreground">
          <T>
            Fan characters are drawn after existing films, games and shows. Check that you may use
            one before showing it to customers.
          </T>
        </div>
      ) : null}
      {refusal !== null ? <div className="text-xs text-error-foreground">{refusal}</div> : null}
      {listing === null || listing.status === "loading" ? (
        <div className="text-(length:--customer-note) text-muted-foreground">
          <T>Loading characters…</T>
        </div>
      ) : listing.status === "failed" ? (
        <div className="text-(length:--customer-note) text-error-foreground">{listing.reason}</div>
      ) : listing.characters.length === 0 ? (
        <div className="text-(length:--customer-note) text-muted-foreground">
          <T>No character has that name.</T>
        </div>
      ) : (
        <>
          <ul className="grid max-h-80 grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-1.5 overflow-y-auto pr-1">
            {listing.characters.map((character) => {
              const mine = character.taken_by === props.employee.id;
              const taken = character.taken_by !== null && !mine;
              return (
                <li key={character.slug}>
                  <button
                    type="button"
                    disabled={taken || mine || changing !== null}
                    onClick={() => choose(character)}
                    className={cn(
                      "flex w-full flex-col items-center gap-0.5 rounded-lg p-1.5 text-center enabled:cursor-pointer",
                      mine
                        ? "bg-muted ring-2 ring-foreground ring-inset"
                        : "enabled:hover:bg-muted",
                      taken ? "opacity-45" : null,
                      changing === character.slug ? "animate-pulse" : null,
                    )}
                  >
                    <img
                      src={opsAddress(props.base, `/ops/pets/library/thumbs/${character.slug}.png`)}
                      alt=""
                      loading="lazy"
                      width={72}
                      height={78}
                      className="h-[78px] w-[72px] [image-rendering:pixelated]"
                      draggable={false}
                    />
                    <span className="w-full truncate text-xs font-medium">{character.name}</span>
                    {mine ? (
                      <span className="text-2xs text-muted-foreground">
                        <T context="label: this is the employee's character now">Now</T>
                      </span>
                    ) : taken ? (
                      <span className="w-full truncate text-2xs text-muted-foreground">
                        {props.names.get(character.taken_by ?? "") ?? character.taken_by}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>
              {gt("{shown} of {total}", {
                shown: listing.characters.length,
                total: listing.total,
              })}
            </span>
            {listing.more ? (
              <button
                type="button"
                onClick={() => load({ query, kind }, listing.characters)}
                className={cn(button("lined", "small"), "h-6 text-xs text-foreground")}
              >
                <T context="button: show the next screenful of characters">More</T>
              </button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
