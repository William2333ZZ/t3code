import { useGT } from "gt-react";

import { m } from "../i18n/messages";
import { useAttachmentUploadStore } from "../lib/attachmentUploadQueue";
import { attachmentUploadFailureText } from "../lib/attachmentUploadState";
import type { CustomerAttachment } from "./useCustomerAttachments";

function AttachmentChip(props: { item: CustomerAttachment; onRemove: () => void }) {
  const gt = useGT();
  const upload = useAttachmentUploadStore((store) => store.uploadsByImageId[props.item.id]);
  const status =
    upload?.status === "uploading"
      ? gt("Uploading {percent}%", { percent: Math.round(upload.progress * 100) })
      : upload?.status === "failed"
        ? attachmentUploadFailureText(upload, m)
        : null;
  return (
    <div className="flex max-w-[180px] min-w-0 items-center gap-2 rounded-lg bg-muted py-1 pr-1 pl-1">
      {props.item.type === "image" ? (
        <img src={props.item.previewUrl} alt="" className="size-8 shrink-0 rounded object-cover" />
      ) : (
        <span className="flex size-8 shrink-0 items-center justify-center rounded bg-border text-3xs font-semibold text-muted-foreground uppercase">
          {props.item.name.split(".").at(-1)?.slice(0, 4) ?? ""}
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-xs">{props.item.name}</span>
        {status === null ? null : (
          <span
            className={
              upload?.status === "failed"
                ? "line-clamp-2 text-2xs text-error-foreground"
                : "text-2xs text-muted-foreground"
            }
          >
            {status}
          </span>
        )}
      </span>
      <button
        type="button"
        aria-label={gt("Remove {name}", { name: props.item.name })}
        className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-border hover:text-foreground"
        onClick={props.onRemove}
      >
        <svg
          aria-hidden="true"
          width="10"
          height="10"
          viewBox="0 0 10 10"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <path d="M2 2l6 6M8 2l-6 6" />
        </svg>
      </button>
    </div>
  );
}

/** The pictures and files waiting to go out with the next message. */
export function CustomerAttachmentStrip(props: {
  items: ReadonlyArray<CustomerAttachment>;
  onRemove: (id: string) => void;
}) {
  if (props.items.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {props.items.map((item) => (
        <AttachmentChip key={item.id} item={item} onRemove={() => props.onRemove(item.id)} />
      ))}
    </div>
  );
}

/** The paperclip that opens the file picker. */
export function AttachButton(props: { onFiles: (files: File[]) => void; disabled?: boolean }) {
  const gt = useGT();
  return (
    <label className="flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground has-disabled:cursor-default has-disabled:opacity-40">
      <input
        type="file"
        multiple
        className="sr-only"
        aria-label={gt("Add pictures or files")}
        disabled={props.disabled}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length > 0) props.onFiles(files);
        }}
      />
      <svg
        aria-hidden="true"
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 11.5l-8.6 8.6a5 5 0 01-7.1-7.1l8.6-8.6a3.3 3.3 0 014.7 4.7l-8.6 8.6a1.7 1.7 0 01-2.4-2.4l7.9-7.9" />
      </svg>
    </label>
  );
}

/** Files carried by a paste or a drop, if any. */
export function transferFiles(transfer: DataTransfer | null): File[] {
  return transfer === null ? [] : Array.from(transfer.files);
}
