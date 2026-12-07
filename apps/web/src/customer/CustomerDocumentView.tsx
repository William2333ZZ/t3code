import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import type { ReactNode } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { useProject } from "../state/entities";
import { projectEnvironment } from "../state/projects";
import { useEnvironmentQuery } from "../state/query";
import { documentName } from "@t3tools/client-runtime/supersteward/documentLinks";
import { isDocPage } from "@t3tools/client-runtime/supersteward/customerDocs";
import { blockNonWebLinks } from "./customerLinks";
import { FrameBar } from "./CustomerPreviewPane";
import { DocHtmlPage } from "./DocHtmlPage";
import { button } from "./looks";

/**
 * A document the assistant linked to, read from its workstation and shown in place of the page:
 * the customer reads what was written without opening a developer view.
 */
export function CustomerDocumentView(props: {
  threadRef: ScopedThreadRef;
  projectRef: ScopedProjectRef;
  path: string;
  /** The project's tabs, which lead the bar over the document as they do over the page. */
  tabs: ReactNode;
  onClose: () => void;
  onDocument: (path: string) => void;
}) {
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
      <FrameBar tabs={props.tabs}>
        <span className="min-w-0 flex-1 truncate px-2 text-center text-(length:--customer-note) font-medium">
          {documentName(props.path)}
        </span>
        <button type="button" className={button("lined", "small")} onClick={props.onClose}>
          <T context="button: close the document and show the page again">Back to the page</T>
        </button>
      </FrameBar>
      {file !== null && file.exists !== false && isDocPage(props.path) ? (
        <DocHtmlPage html={file.contents} title={documentName(props.path)} />
      ) : (
        <DocumentText {...props} cwd={cwd} failed={read.error !== null} file={file} />
      )}
    </>
  );
}

function DocumentText(props: {
  onDocument: (path: string) => void;
  cwd: string | null;
  failed: boolean;
  file: { readonly exists?: boolean | undefined; readonly contents: string } | null;
}) {
  const gt = useGT();
  const { file, cwd } = props;
  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto px-7 py-6"
      onClickCapture={(event) => blockNonWebLinks(event, props.onDocument)}
    >
      {props.failed || file?.exists === false ? (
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
  );
}
