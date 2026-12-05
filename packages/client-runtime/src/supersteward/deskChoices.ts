export interface DeskChoiceOption {
  readonly label: string;
  readonly recommended: boolean;
}

export interface DeskChoiceQuestion {
  readonly question: string;
  /** True when the customer may pick several. */
  readonly multi: boolean;
  readonly options: ReadonlyArray<DeskChoiceOption>;
}

export interface DeskChoices {
  /** The reply without its questions and their options. */
  readonly text: string;
  readonly questions: ReadonlyArray<DeskChoiceQuestion>;
}

// The front desk lists what a customer may pick as `- ( ) one of these` or `- [ ] any of these`,
// under a line that asks the question. A client that knows nothing of this still shows a list.
const OPTION = /^\s*[-*]\s+(\( \)|\[ \])\s+(\S.*)$/;
const RECOMMENDED = /\s*[（(]\s*(?:推荐|recommended)\s*[）)]\s*$/i;

function plain(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s+/, "")
    .replace(/^\d+[.、)]\s*/, "")
    .replace(/\*\*|__/g, "")
    .trim();
}

/** Takes the front desk's questions out of its reply. */
export function readDeskChoices(text: string): DeskChoices {
  const lines = text.split("\n");
  const kept: string[] = [];
  const questions: DeskChoiceQuestion[] = [];
  for (let index = 0; index < lines.length;) {
    if (!OPTION.test(lines[index]!)) {
      kept.push(lines[index]!);
      index += 1;
      continue;
    }
    const options: DeskChoiceOption[] = [];
    let multi = false;
    for (let match; (match = OPTION.exec(lines[index] ?? "")) !== null; index += 1) {
      multi ||= match[1] === "[ ]";
      const label = plain(match[2]!);
      options.push({
        label: label.replace(RECOMMENDED, ""),
        recommended: RECOMMENDED.test(label),
      });
    }
    while (kept.length > 0 && kept.at(-1)!.trim() === "") kept.pop();
    const asked = kept.length > 0 && !OPTION.test(kept.at(-1)!) ? plain(kept.pop()!) : "";
    questions.push({ question: asked, multi, options });
  }
  return questions.length === 0
    ? { text, questions }
    : { text: kept.join("\n").trimEnd(), questions };
}

/**
 * The reply whose questions the customer can still answer: the front desk's last one, once it is
 * whole, unless the customer has said something since. Null when there is none.
 */
export function openDeskChoices<Row extends { readonly kind: string; readonly id: string }>(
  rows: ReadonlyArray<Row>,
  read: (row: Row) => { readonly text: string; readonly streaming: boolean } | null,
): { readonly id: string; readonly questions: ReadonlyArray<DeskChoiceQuestion> } | null {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index]!;
    if (row.kind === "user") return null;
    const reply = read(row);
    if (reply === null) continue;
    if (reply.streaming) return null;
    const { questions } = readDeskChoices(reply.text);
    return questions.length === 0 ? null : { id: row.id, questions };
  }
  return null;
}

/** One question's answer: the options picked, and what the customer typed instead or besides. */
export interface DeskChoiceAnswer {
  readonly picked: ReadonlyArray<string>;
  readonly typed: string;
}

export function isDeskChoiceAnswered(answer: DeskChoiceAnswer | undefined): boolean {
  return answer !== undefined && (answer.picked.length > 0 || answer.typed.trim() !== "");
}

/** What the customer's picks say to the front desk, as the message sent for them. */
export function deskChoiceReply(
  questions: ReadonlyArray<DeskChoiceQuestion>,
  answers: ReadonlyArray<DeskChoiceAnswer | undefined>,
): string {
  const lines = questions.flatMap((question, index) => {
    const answer = answers[index];
    if (answer === undefined || !isDeskChoiceAnswered(answer)) return [];
    const said = [...answer.picked, answer.typed.trim()].filter((part) => part !== "").join("、");
    return [
      questions.length > 1 && question.question !== ""
        ? `「${question.question}」已选:${said}`
        : `已选:${said}`,
    ];
  });
  return lines.join("\n");
}

/**
 * The answer that takes the front desk's advice: the options it marked, or `otherwise`, a sentence
 * leaving it the choice, when a question has none marked.
 */
export function deskRecommendedReply(
  questions: ReadonlyArray<DeskChoiceQuestion>,
  otherwise: string,
): string {
  const picks = questions.map((question) => {
    const labels = question.options.filter((option) => option.recommended).map((o) => o.label);
    return question.multi ? labels : labels.slice(0, 1);
  });
  return picks.every((labels) => labels.length > 0)
    ? deskChoiceReply(
        questions,
        picks.map((picked) => ({ picked, typed: "" })),
      )
    : otherwise;
}
