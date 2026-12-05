import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useImperativeHandle, useRef, useState, type Ref } from "react";

import { cn } from "../lib/utils";
import { AttachButton, CustomerAttachmentStrip, transferFiles } from "./CustomerAttachmentStrip";
import { useCustomerAttachments, type CustomerAttachment } from "./useCustomerAttachments";

export interface ComposerHandle {
  /** Starts a message for the writer to finish, ahead of anything already typed. */
  readonly draft: (start: string) => void;
}

/**
 * The one place a customer types: text, Enter to send, with pictures and files added by the
 * paperclip, a paste or a drop.
 */
export function CustomerComposer({
  ref,
  ...props
}: {
  ref?: Ref<ComposerHandle>;
  environmentId: EnvironmentId;
  onSend: (text: string, attachments: ReadonlyArray<CustomerAttachment>) => Promise<boolean>;
  working: boolean;
  onStop: () => void;
  /** An operator writing into a customer's conversation. */
  asFrontDesk?: boolean;
}) {
  const gt = useGT();
  const field = useRef<HTMLTextAreaElement | null>(null);
  const [text, setText] = useState("");
  useImperativeHandle(
    ref,
    () => ({
      draft: (start) => {
        // Focused first: the new words then arrive with the caret after them.
        field.current?.focus();
        setText((current) => (current.startsWith(start) ? current : `${start}${current}`));
      },
    }),
    [],
  );
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const attachments = useCustomerAttachments(props.environmentId);
  const canSend =
    (text.trim().length > 0 || attachments.items.length > 0) && !busy && !attachments.preparing;

  const submit = () => {
    if (!canSend) return;
    const sent = text;
    const sentAttachments = attachments.take();
    setBusy(true);
    setText("");
    void props.onSend(sent, sentAttachments).then((ok) => {
      setBusy(false);
      if (ok) return;
      // A failed send gives the words and files back, unless the customer has already typed on.
      setText((current) => (current === "" ? sent : current));
      attachments.restore(sentAttachments);
    });
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-2xl bg-card pt-3.25 pr-3 pb-2.5 pl-4 shadow-(--customer-shadow-raised)",
        dragging ? "outline-2 outline-primary outline-dashed" : null,
      )}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        const files = transferFiles(event.dataTransfer);
        setDragging(false);
        if (files.length === 0) return;
        event.preventDefault();
        void attachments.add(files);
      }}
    >
      {props.asFrontDesk ? (
        <span className="self-start rounded-md bg-primary px-2 text-(length:--customer-note) text-primary-foreground">
          <T>Reply as the front desk</T>
        </span>
      ) : null}
      <textarea
        ref={field}
        value={text}
        rows={1}
        aria-label={gt("Message", { $context: "label of the box where a message is typed" })}
        placeholder={
          props.asFrontDesk
            ? gt("The customer sees this in their conversation")
            : props.working
              ? gt("Add anything that comes to mind, no need to wait")
              : gt("Say what's off, or what you'd like added")
        }
        className="field-sizing-content max-h-40 min-h-11 w-full resize-none bg-transparent text-(length:--customer-body)/6 outline-none placeholder:text-(--placeholder)"
        onChange={(event) => setText(event.target.value)}
        onPaste={(event) => {
          const files = transferFiles(event.clipboardData);
          if (files.length === 0) return;
          // Copied text with a picture beside it pastes as text; the picture still attaches.
          if (event.clipboardData.getData("text/plain") === "") event.preventDefault();
          void attachments.add(files);
        }}
        onKeyDown={(event) => {
          // Enter also confirms an input-method candidate; that one is not a send.
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          submit();
        }}
      />
      <CustomerAttachmentStrip items={attachments.items} onRemove={attachments.remove} />
      {attachments.error === null ? null : (
        <div className="text-xs text-error-foreground" role="alert">
          {attachments.error}
        </div>
      )}
      <div className="-ml-1.5 flex items-center gap-2">
        <AttachButton onFiles={(files) => void attachments.add(files)} disabled={busy} />
        {props.asFrontDesk ? (
          <span className="min-w-0 flex-1 text-xs text-(--placeholder)">
            <T>
              It goes into the conversation like the customer's own messages, and the assistant
              answers it.
            </T>
          </span>
        ) : (
          <span className="flex-1" />
        )}
        {props.working ? (
          <button
            type="button"
            className="cursor-pointer rounded-full px-3 py-0.75 text-(length:--customer-note) text-muted-foreground shadow-(--customer-shadow-line) hover:bg-muted"
            onClick={props.onStop}
          >
            <T context="button: stop the work in progress">Stop</T>
          </button>
        ) : null}
        <button
          type="button"
          aria-label={gt("Send", { $context: "button: send the typed message" })}
          disabled={!canSend}
          // Empty, the button is part of the box; with something to send it is the one dark thing in it.
          className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground disabled:cursor-default disabled:bg-(--customer-fill-2) disabled:text-(--placeholder)"
          onClick={submit}
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path d="M8 12.5v-9M4 7.5l4-4 4 4" />
          </svg>
        </button>
      </div>
    </div>
  );
}
