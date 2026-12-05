import type { EnvironmentId } from "@t3tools/contracts";
import type { ReviewRecord } from "@t3tools/client-runtime/supersteward/taskProgress";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { cn } from "../lib/utils";
import { readTeamReview } from "./teamSource";

export interface ReviewAsked {
  readonly project: string;
  readonly task: string;
  readonly title: string;
  readonly round: number;
}

/** How one round of a request's verification went: what the reviewer ran, then what it wrote. */
export function ReviewRecordDialog(props: {
  readonly desk: EnvironmentId;
  readonly asked: ReviewAsked | null;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { asked, desk } = props;
  const [read, setRead] = useState<{ readonly record: ReviewRecord | null } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the team for the round's record each time the dialog opens on one
  useEffect(() => {
    if (asked === null) return;
    let current = true;
    void readTeamReview(desk, asked.project, asked.task, asked.round).then((record) => {
      if (current) setRead({ record });
    });
    return () => {
      current = false;
      setRead(null);
    };
  }, [asked, desk]);
  const record = read?.record ?? null;
  return (
    <Dialog
      open={asked !== null}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {asked === null ? null : gt("Verification, round {round}", { round: asked.round })}
          </DialogTitle>
          <DialogDescription>{asked?.title}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {read === null ? (
            <p className="text-muted-foreground">
              <T>Loading…</T>
            </p>
          ) : record === null ? (
            <p className="text-muted-foreground">
              <T>There is no record of this round yet. It is kept once the round has ended.</T>
            </p>
          ) : (
            <div className="flex flex-col gap-4" data-testid="review-record">
              {record.steps.length > 0 ? (
                <section className="flex flex-col gap-2">
                  <h3 className="font-medium">
                    <T>What the reviewer ran</T>
                  </h3>
                  <ol className="flex flex-col gap-2">
                    {record.steps.map((step, index) => (
                      // oxlint-disable-next-line react/no-array-index-key -- a fixed list read once; the same command can be run twice
                      <li key={index} className="flex gap-2">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "mt-2 size-1.5 shrink-0 rounded-full",
                            step.ok ? "bg-success" : "bg-muted-foreground/70",
                          )}
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          {step.what === "" ? null : <span>{step.what}</span>}
                          {step.command === "" ? null : (
                            <code className="rounded-md bg-muted px-2 py-1 font-mono text-xs break-all whitespace-pre-wrap text-muted-foreground">
                              {step.command}
                            </code>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
              {record.said.length > 0 ? (
                <section className="flex flex-col gap-2">
                  <h3 className="font-medium">
                    <T>What the reviewer said</T>
                  </h3>
                  {record.said.map((text, index) => (
                    // oxlint-disable-next-line react/no-array-index-key -- a fixed list read once
                    <ChatMarkdown key={index} appearance="light" text={text} cwd={undefined} />
                  ))}
                </section>
              ) : null}
              {record.steps.length === 0 && record.said.length === 0 ? (
                <p className="text-muted-foreground">
                  <T>The reviewer stopped before it ran or said anything.</T>
                </p>
              ) : null}
            </div>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
