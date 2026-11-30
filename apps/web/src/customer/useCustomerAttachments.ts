import {
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  type EnvironmentId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { prepareTurnAttachments } from "../components/chat/chatViewSend";
import {
  classifyComposerAttachmentFile,
  composerFileAttachmentMimeType,
  fileAttachmentStagingLimit,
  normalizeComposerImageFileMimeType,
} from "../components/chat/composerAttachmentFiles";
import type { ComposerFileAttachment, ComposerImageAttachment } from "../composerDraftStore";
import type { ChatAttachment } from "../types";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { environmentServerConfigsAtom } from "../state/server";
import { releaseDraftAttachment, startAttachmentUpload } from "../lib/attachmentUploadQueue";
import { prepareImageForAttachment } from "../lib/imageCompression";
import { randomUUID } from "../lib/utils";

export type CustomerAttachment = ComposerImageAttachment | ComposerFileAttachment;

/** Whether the environment takes uploads, and the largest file it takes; null until it is known. */
function uploadCapability(environmentId: EnvironmentId) {
  const config = appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId) ?? null;
  return {
    known: config !== null,
    maxFileBytes: fileAttachmentStagingLimit({
      attachmentUploadsCapabilityKnown: config !== null,
      supportsAttachmentUploads: config !== null,
      maxFileAttachmentBytes:
        config?.environment.capabilities.fileAttachments?.maxUploadBytes ?? null,
    }),
  };
}

/**
 * The pictures and files a customer adds to a message before sending it. Each starts uploading
 * as soon as it is added, the way the developer composer does it, so sending only waits for the
 * rest. Whatever is still here when the screen goes away is released.
 */
export function useCustomerAttachments(environmentId: EnvironmentId | null) {
  const gt = useGT();
  const [items, setItems] = useState<ReadonlyArray<CustomerAttachment>>([]);
  const [preparing, setPreparing] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // The list as of the latest change, for handlers and the unmount release; `items` is the same
  // list for rendering.
  const itemsRef = useRef<ReadonlyArray<CustomerAttachment>>([]);
  const commit = (next: ReadonlyArray<CustomerAttachment>) => {
    itemsRef.current = next;
    setItems(next);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the uploads and preview URLs of attachments never sent when the composer unmounts
  useEffect(
    () => () => {
      for (const item of itemsRef.current) {
        releaseDraftAttachment(item);
        if (item.type === "image") URL.revokeObjectURL(item.previewUrl);
      }
    },
    [],
  );

  const add = async (files: ReadonlyArray<File>) => {
    if (environmentId === null || files.length === 0) return;
    setError(null);
    const capability = uploadCapability(environmentId);
    let room = PROVIDER_SEND_TURN_MAX_ATTACHMENTS - itemsRef.current.length - preparing;
    const added: CustomerAttachment[] = [];
    setPreparing((count) => count + files.length);
    try {
      for (const file of files) {
        if (room <= 0) {
          setError(
            gt("Up to {count} files per message.", { count: PROVIDER_SEND_TURN_MAX_ATTACHMENTS }),
          );
          break;
        }
        const kind = classifyComposerAttachmentFile(file);
        if (kind === "unsupported-image") {
          setError(
            gt("{name} is a kind of picture the assistant can't read.", { name: file.name }),
          );
          continue;
        }
        if (kind === "image") {
          const prepared = await prepareImageForAttachment(
            normalizeComposerImageFileMimeType(file),
            PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
          ).catch(() => ({ ok: false }) as const);
          if (!prepared.ok) {
            setError(gt("{name} couldn't be added.", { name: file.name }));
            continue;
          }
          added.push({
            type: "image",
            id: randomUUID(),
            name: prepared.file.name || "image",
            mimeType: prepared.file.type,
            sizeBytes: prepared.file.size,
            previewUrl: URL.createObjectURL(prepared.file),
            file: prepared.file,
          });
          room -= 1;
          continue;
        }
        if (capability.known && capability.maxFileBytes === null) {
          setError(gt("Files can't be sent to this assistant. Pictures can."));
          continue;
        }
        if (file.size <= 0) {
          setError(gt("{name} is empty.", { name: file.name }));
          continue;
        }
        if (capability.maxFileBytes !== null && file.size > capability.maxFileBytes) {
          setError(gt("{name} is too large.", { name: file.name }));
          continue;
        }
        const mimeType = composerFileAttachmentMimeType(file);
        const typed =
          file.type === mimeType
            ? file
            : new File([file], file.name, { type: mimeType, lastModified: file.lastModified });
        added.push({
          type: "file",
          id: randomUUID(),
          name: typed.name || "file",
          mimeType,
          sizeBytes: typed.size,
          file: typed,
        });
        room -= 1;
      }
    } finally {
      setPreparing((count) => count - files.length);
    }
    if (added.length === 0) return;
    if (capability.known) {
      for (const item of added) startAttachmentUpload({ environmentId, image: item });
    }
    commit([...itemsRef.current, ...added]);
  };

  const remove = (id: string) => {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (item === undefined) return;
    releaseDraftAttachment(item);
    if (item.type === "image") URL.revokeObjectURL(item.previewUrl);
    commit(itemsRef.current.filter((entry) => entry.id !== id));
  };

  /** Hands the attachments over to a send; `restore` gives them back when it fails. */
  const take = () => {
    const taken = itemsRef.current;
    commit([]);
    setError(null);
    return taken;
  };
  const restore = (taken: ReadonlyArray<CustomerAttachment>) =>
    commit([...taken, ...itemsRef.current]);

  return { items, preparing: preparing > 0, error, add, remove, take, restore };
}

/** What a turn sends for these attachments, once their uploads are done. Throws when one failed. */
export function sendableAttachments(
  environmentId: EnvironmentId,
  threadRef: ScopedThreadRef,
  attachments: ReadonlyArray<CustomerAttachment>,
) {
  if (attachments.length === 0) return Promise.resolve([]);
  return prepareTurnAttachments({
    environmentId,
    attachments,
    usesAttachmentUploads: uploadCapability(environmentId).known,
    draftTarget: threadRef,
  });
}

/** How an attachment shows in the conversation until the server's copy of the message arrives. */
export function optimisticAttachment(attachment: CustomerAttachment): ChatAttachment {
  return attachment.type === "image"
    ? {
        type: "image",
        id: attachment.id,
        name: attachment.name,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
        previewUrl: attachment.previewUrl,
      }
    : {
        type: "file",
        id: attachment.id,
        name: attachment.name,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
      };
}
