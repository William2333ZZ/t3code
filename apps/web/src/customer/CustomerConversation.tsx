import type { ScopedThreadRef } from "@t3tools/contracts";
import { T } from "gt-react";
import { useEffect, useImperativeHandle, useRef, type ReactNode, type Ref } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { observeResize } from "../lib/observeResize";
import { useAssistantMessageText } from "../state/entities";
import { readDeskChoices } from "@t3tools/client-runtime/supersteward/deskChoices";
import { ClosedChoices } from "./CustomerChoiceCard";
import { blockNonWebLinks } from "./customerLinks";
import { CustomerWorkingLine } from "./CustomerProgressCard";
import { MessageAttachments } from "./MessageAttachments";
import type { CustomerRow } from "./customerTimeline.logic";

const STICK_TO_END_PX = 48;

/** Puts a scroller at its end, and says where that is. */
function scrollToEnd(scroller: HTMLElement): number {
  scroller.scrollTop = scroller.scrollHeight;
  return scroller.scrollTop;
}

function AssistantRow(props: {
  threadRef: ScopedThreadRef;
  row: Extract<CustomerRow, { kind: "assistant" }>;
  /** True while this reply's questions are the card under the conversation. */
  choicesOpen: boolean;
  onDocument: (path: string) => void;
}) {
  // A streaming reply's row holds still while its text grows; the text comes from its own atom.
  const liveText = useAssistantMessageText(
    props.row.streaming ? props.threadRef : null,
    props.row.itemId,
  );
  const full = liveText ?? props.row.text;
  if (full === "") return null;
  const { text, questions } = readDeskChoices(full);
  return (
    <div
      className="flex flex-col gap-2"
      onClickCapture={(event) => blockNonWebLinks(event, props.onDocument)}
    >
      {text === "" ? null : (
        <ChatMarkdown
          appearance="light"
          text={text}
          cwd={undefined}
          isStreaming={props.row.streaming}
        />
      )}
      {questions.length > 0 && !props.choicesOpen ? <ClosedChoices questions={questions} /> : null}
    </div>
  );
}

export interface ConversationHandle {
  /** Shows the newest words, wherever the reader had scrolled to, and follows them from there. */
  readonly toEnd: () => void;
}

/** The left column's scrolling part: the conversation, then whatever the workspace adds below. */
export function CustomerConversation({
  ref,
  ...props
}: {
  ref?: Ref<ConversationHandle>;
  threadRef: ScopedThreadRef;
  rows: ReadonlyArray<CustomerRow>;
  /** False when a progress card already says the team is working. */
  showWorkingLine: boolean;
  workStartedAt: string | null;
  /** The reply whose questions are being asked in a card below, if any. */
  openChoicesId: string | null;
  /** Opens a document the assistant linked to. */
  onDocument: (path: string) => void;
  children: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const stickToEnd = useRef(true);
  // Where the conversation was last put or seen: a move back up is one that ends above it.
  const lastTop = useRef(0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the scroll position at the end as the content grows, which streamed text does without a render here, and as the room for it shrinks
  useEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (scroller === null || content === null) return;
    const follow = () => {
      if (stickToEnd.current) lastTop.current = scrollToEnd(scroller);
    };
    follow();
    // The scroller too: a card opening above it or a taller message box takes its room from the
    // end, where the newest words are, and neither scrolls it nor resizes what is in it.
    return observeResize([content, scroller], follow);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      toEnd: () => {
        stickToEnd.current = true;
        if (scrollRef.current !== null) lastTop.current = scrollToEnd(scrollRef.current);
      },
    }),
    [],
  );

  return (
    <div
      ref={scrollRef}
      className="min-h-0 flex-1 overflow-y-auto px-2 py-3"
      onScroll={(event) => {
        const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
        // Only moving back up lets go of the end. Being short of it proves nothing: this event can
        // arrive after words were added below, which moved nothing and are about to be followed.
        if (scrollHeight - scrollTop - clientHeight < STICK_TO_END_PX) stickToEnd.current = true;
        else if (scrollTop < lastTop.current) stickToEnd.current = false;
        lastTop.current = scrollTop;
      }}
    >
      <div ref={contentRef} className="flex flex-col gap-3.5">
        {props.rows.map((row) => {
          switch (row.kind) {
            case "user":
              return (
                <div
                  key={row.id}
                  className="flex max-w-[320px] flex-col gap-1 self-end rounded-xl rounded-br-sm bg-primary px-3.5 py-2.5 whitespace-pre-wrap text-primary-foreground"
                >
                  {row.attachments.length > 0 ? (
                    <MessageAttachments
                      environmentId={props.threadRef.environmentId}
                      attachments={row.attachments}
                    />
                  ) : null}
                  {row.queued ? (
                    <span className="self-start rounded-md bg-white/15 px-2 text-xs">
                      <T>Waiting in line</T>
                    </span>
                  ) : null}
                  {row.text === "" ? null : <span className="wrap-anywhere">{row.text}</span>}
                </div>
              );
            case "assistant":
              return (
                <AssistantRow
                  key={row.id}
                  threadRef={props.threadRef}
                  row={row}
                  choicesOpen={row.id === props.openChoicesId}
                  onDocument={props.onDocument}
                />
              );
            case "notice":
              return (
                <div
                  key={row.id}
                  className="flex items-center gap-2 self-center rounded-full bg-success/12 px-3.5 py-1 text-(length:--customer-note) text-success-foreground"
                  data-testid="team-notice"
                >
                  <span className="size-1.5 shrink-0 rounded-full bg-success" />
                  <span className="min-w-0 wrap-anywhere">{row.text}</span>
                </div>
              );
            case "summary":
              return (
                <div key={row.id} className="text-(length:--customer-note) text-muted-foreground">
                  {row.label}
                </div>
              );
            case "working":
              return props.showWorkingLine ? (
                <CustomerWorkingLine key={row.id} startedAt={props.workStartedAt} />
              ) : null;
          }
        })}
        {props.children}
      </div>
    </div>
  );
}
