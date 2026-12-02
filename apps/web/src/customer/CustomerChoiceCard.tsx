import {
  type DeskChoiceAnswer,
  type DeskChoiceQuestion,
  deskChoiceReply,
  isDeskChoiceAnswered,
} from "@t3tools/client-runtime/supersteward/deskChoices";
import { T, useGT } from "gt-react";
import { useState } from "react";

import { cn } from "../lib/utils";

const NOTHING: DeskChoiceAnswer = { picked: [], typed: "" };

/** The front desk's questions, answered by picking options or typing; the picks go back as a message. */
export function CustomerChoiceCard(props: {
  questions: ReadonlyArray<DeskChoiceQuestion>;
  busy: boolean;
  onSend: (text: string) => Promise<boolean>;
  onSkip: () => void;
}) {
  const gt = useGT();
  const [answers, setAnswers] = useState<ReadonlyArray<DeskChoiceAnswer>>(() =>
    props.questions.map(() => NOTHING),
  );
  const [sent, setSent] = useState(false);
  const disabled = props.busy || sent;
  // One question with one pick is answered by the click itself.
  const quick = props.questions.length === 1 && !props.questions[0]!.multi;
  const send = (next: ReadonlyArray<DeskChoiceAnswer>) => {
    const text = deskChoiceReply(props.questions, next);
    if (text === "") return;
    setSent(true);
    void props.onSend(text).then((delivered) => {
      if (!delivered) setSent(false);
    });
  };
  // Through the latest state, so two quick picks both count.
  const change = (index: number, to: (answer: DeskChoiceAnswer) => DeskChoiceAnswer) => {
    const apply = (all: ReadonlyArray<DeskChoiceAnswer>) =>
      all.map((entry, at) => (at === index ? to(entry) : entry));
    setAnswers(apply);
    return apply(answers);
  };

  return (
    <div
      className="flex flex-col gap-3 rounded-2xl bg-card px-4 py-3 shadow-(--customer-shadow-line)"
      data-testid="customer-choices"
    >
      {props.questions.map((question, index) => {
        const answer = answers[index]!;
        return (
          <div key={question.question + question.options[0]?.label} className="flex flex-col gap-2">
            {question.question === "" ? null : (
              <div className="font-medium">
                {question.question}
                {question.multi ? (
                  <span className="ml-2 text-(length:--customer-note) font-normal text-muted-foreground">
                    <T>Pick any</T>
                  </span>
                ) : null}
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              {question.options.map((option) => {
                const selected = answer.picked.includes(option.label);
                return (
                  <button
                    key={option.label}
                    type="button"
                    role={question.multi ? "checkbox" : "radio"}
                    aria-checked={selected}
                    disabled={disabled}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-left disabled:cursor-default disabled:opacity-60",
                      selected ? "border-primary bg-primary/10" : "border-border hover:bg-muted",
                    )}
                    onClick={() => {
                      const next = change(index, (was) =>
                        question.multi
                          ? {
                              ...was,
                              picked: was.picked.includes(option.label)
                                ? was.picked.filter((label) => label !== option.label)
                                : [...was.picked, option.label],
                            }
                          : { picked: [option.label], typed: "" },
                      );
                      if (quick) send(next);
                    }}
                  >
                    <span className="min-w-0 flex-1 wrap-anywhere">{option.label}</span>
                    {option.recommended ? (
                      <span className="shrink-0 rounded-md bg-primary/12 px-1.5 text-xs text-primary">
                        <T>Recommended</T>
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            <input
              value={answer.typed}
              disabled={disabled}
              aria-label={gt("Your own answer")}
              placeholder={gt("Or type your own answer")}
              className="rounded-sm bg-background px-3 py-1.5 outline-none placeholder:text-(--placeholder) focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              onChange={(event) =>
                change(index, (was) => ({
                  picked: question.multi ? was.picked : [],
                  typed: event.target.value,
                }))
              }
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                send(answers);
              }}
            />
          </div>
        );
      })}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={disabled}
          className="cursor-pointer rounded-full px-3 py-1 text-muted-foreground hover:bg-muted disabled:cursor-default disabled:opacity-40"
          onClick={props.onSkip}
        >
          <T>Skip</T>
        </button>
        <button
          type="button"
          disabled={disabled || !answers.some(isDeskChoiceAnswered)}
          className="cursor-pointer rounded-full bg-primary px-4 py-1 font-medium text-primary-foreground disabled:cursor-default disabled:opacity-40"
          onClick={() => send(answers)}
        >
          <T>Send answer</T>
        </button>
      </div>
    </div>
  );
}

/** Questions that can no longer be answered here, kept so the conversation still reads whole. */
export function ClosedChoices(props: { questions: ReadonlyArray<DeskChoiceQuestion> }) {
  return (
    <div
      className="flex flex-col gap-2 text-muted-foreground"
      data-testid="customer-choices-closed"
    >
      {props.questions.map((question) => (
        <div key={question.question + question.options[0]?.label} className="flex flex-col gap-1">
          {question.question === "" ? null : <div>{question.question}</div>}
          <div className="flex flex-wrap gap-1.5">
            {question.options.map((option) => (
              <span key={option.label} className="rounded-lg border border-border px-2.5 py-0.5">
                {option.label}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
