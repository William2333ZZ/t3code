interface Owned {
  readonly updatedAt: string;
  readonly latestThread: { readonly owner: string | null };
  /** Every conversation behind a card; a team card's lead may be a workstation's, which no person owns. */
  readonly members?: ReadonlyArray<{ readonly latestThread: { readonly owner: string | null } }>;
}

export interface PersonGroup<Card> {
  /** Null for work no person asked for, such as what a workstation holds on its own. */
  readonly person: string | null;
  readonly cards: ReadonlyArray<Card>;
}

/** The person a card's work is for: the owner of its own conversation, else of any conversation behind it. */
export function cardOwner(card: Owned): string | null {
  return (
    card.latestThread.owner ??
    card.members?.find((member) => member.latestThread.owner !== null)?.latestThread.owner ??
    null
  );
}

/**
 * Cards by the person they are for, the person with the newest work first and work nobody asked
 * for last. Within a person the cards keep the order they came in.
 */
export function groupByPerson<Card extends Owned>(
  cards: ReadonlyArray<Card>,
): ReadonlyArray<PersonGroup<Card>> {
  const groups = new Map<string | null, Card[]>();
  for (const card of cards) {
    const person = cardOwner(card);
    const group = groups.get(person) ?? [];
    group.push(card);
    groups.set(person, group);
  }
  const newest = (group: ReadonlyArray<Card>) =>
    group.reduce((latest, card) => (card.updatedAt > latest ? card.updatedAt : latest), "");
  return [...groups]
    .map(([person, group]) => ({ person, cards: group }))
    .toSorted(
      (left, right) =>
        (left.person === null ? 1 : 0) - (right.person === null ? 1 : 0) ||
        newest(right.cards).localeCompare(newest(left.cards)),
    );
}
