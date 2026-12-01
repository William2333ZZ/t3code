import { teamNoticeText } from "@t3tools/client-runtime/supersteward/teamNotice";
import type { ChatAttachment } from "@t3tools/contracts";

import type { ThreadFeedEntry } from "../../lib/threadActivity";

export type CustomerRow =
  | {
      readonly kind: "user";
      readonly id: string;
      readonly text: string;
      readonly queued: boolean;
      readonly attachments: ReadonlyArray<ChatAttachment>;
    }
  | {
      readonly kind: "assistant";
      readonly id: string;
      readonly text: string;
      readonly streaming: boolean;
    }
  /** One line per finished stretch of work, such as how long it took. */
  | { readonly kind: "summary"; readonly id: string; readonly label: string }
  /** What the team's service said into the conversation, such as that the work went live. */
  | { readonly kind: "notice"; readonly id: string; readonly text: string }
  | { readonly kind: "working"; readonly id: string };

/**
 * What a customer reads of a thread, from the developer feed with every run folded: what they
 * said, what the assistant said, one line per finished run, and one sign that work is under way.
 * Tool calls, plans and every other row are left out.
 */
export function toCustomerRows(entries: ReadonlyArray<ThreadFeedEntry>): CustomerRow[] {
  const rows: CustomerRow[] = [];
  let working = false;
  for (const entry of entries) {
    switch (entry.type) {
      case "message": {
        const { message } = entry;
        if (message.role === "user") {
          const notice = teamNoticeText(message.text);
          rows.push(
            notice !== null
              ? { kind: "notice", id: entry.id, text: notice }
              : {
                  kind: "user",
                  id: entry.id,
                  text: message.text,
                  queued: message.inputIntent === "queued_turn",
                  attachments: message.attachments,
                },
          );
        } else if (message.streaming || message.text !== "") {
          rows.push({
            kind: "assistant",
            id: entry.id,
            text: message.text,
            streaming: message.streaming,
          });
        }
        break;
      }
      case "sent-message":
        rows.push({ kind: "user", id: entry.id, text: entry.text, queued: false, attachments: [] });
        break;
      case "run-fold":
        if (entry.workingSince !== undefined) working = true;
        else rows.push({ kind: "summary", id: entry.id, label: entry.label });
        break;
      case "thinking":
        working = true;
        break;
      default:
        break;
    }
  }
  if (working) rows.push({ kind: "working", id: "working" });
  return rows;
}
