import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";

import ChatMarkdown from "../components/ChatMarkdown";
import { useProject } from "../state/entities";
import { projectEnvironment } from "../state/projects";
import { useEnvironmentQuery } from "../state/query";
import { documentName } from "@t3tools/client-runtime/supersteward/documentLinks";
import { blockNonWebLinks } from "./customerLinks";

/**
 * A document the assistant linked to, read from its workstation and shown in place of the page:
 * the customer reads what was written without opening a developer view.
 */
export function CustomerDocumentView(props: {
  threadRef: ScopedThreadRef;
  projectRef: ScopedProjectRef;
  path: string;
  onClose: () => void;
  onDocument: (path: string) => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const cwd = useProject(props.projectRef)?.workspaceRoot ?? null;
  const read = useEnvironmentQuery(
    cwd === null
      ? null
      : projectEnvironment.readFile({
          environmentId: props.threadRef.environmentId,
          input: { cwd, relativePath: props.path },
        }),
    messages,
  );
  const file = read.data;

  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-muted px-4">
        <span className="min-w-0 flex-1 truncate text-(length:--customer-note) font-medium">
          {documentName(props.path)}
        </span>
        <button
          type="button"
          className="shrink-0 cursor-pointer rounded-full border border-border px-3 py-0.5 text-(length:--customer-note) text-muted-foreground hover:bg-muted"
          onClick={props.onClose}
        >
          <T context="button: close the document and show the page again">Back to the page</T>
        </button>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto px-7 py-6"
        onClickCapture={(event) => blockNonWebLinks(event, props.onDocument)}
      >
        {read.error !== null || file?.exists === false ? (
          <div className="text-error-foreground" role="alert">
            {gt("This document couldn't be opened. It may have been moved.")}
          </div>
        ) : file === null ? (
          <div className="text-muted-foreground">
            <T>Opening the document…</T>
          </div>
        ) : (
          <ChatMarkdown appearance="light" text={file.contents} cwd={cwd ?? undefined} />
        )}
      </div>
    </>
  );
}
