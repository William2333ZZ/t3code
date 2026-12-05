import "~/index.css";

import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { createRef, type RefObject } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import { CustomerConversation, type ConversationHandle } from "./CustomerConversation";
import type { CustomerRow } from "./customerTimeline.logic";

// Every row here is the reader's own message; a reply would load the highlighter for nothing.
vi.mock("../components/ChatMarkdown", () => ({ default: () => null }));

const THREAD = scopeThreadRef(EnvironmentId.make("env"), ThreadId.make("thread"));
const said = (id: string, text: string): CustomerRow => ({
  kind: "user",
  id,
  text,
  queued: false,
  attachments: [],
});
const EARLIER = Array.from({ length: 30 }, (_, index) => said(`m${index}`, `message ${index}`));

/** The left column: a card of some height, and the conversation in the room that is left. */
function Column({
  card,
  rows,
  handle,
}: {
  card: number;
  rows: ReadonlyArray<CustomerRow>;
  handle: RefObject<ConversationHandle | null>;
}) {
  return (
    <div className="flex flex-col" style={{ height: 400, width: 360 }}>
      <div data-testid="card" className="shrink-0" style={{ height: card }} />
      <CustomerConversation
        ref={handle}
        threadRef={THREAD}
        rows={rows}
        showWorkingLine={false}
        workStartedAt={null}
        openChoicesId={null}
        onDocument={() => {}}
      >
        {null}
      </CustomerConversation>
    </div>
  );
}

/** Resolves once the element's new height was reported, which the conversation hears first. */
function resized(element: HTMLElement) {
  const before = element.clientHeight;
  return new Promise<void>((resolve) => {
    const observer = new ResizeObserver(() => {
      if (element.clientHeight === before) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(element);
  });
}

describe("CustomerConversation", () => {
  it("keeps the newest words in view as its room shrinks and when the reader sends", async () => {
    const handle = createRef<ConversationHandle>();
    // The conversation needs no routes.
    await using screen = await render(<Column card={0} rows={EARLIER} handle={handle} />, {
      router: false,
    });
    const scroller = screen.getByTestId("card").element().nextElementSibling as HTMLElement;
    const fromEnd = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight * 2);
    await vi.waitFor(() => expect(fromEnd()).toBeLessThan(1));

    // A card opening above takes its room from the end, where the newest words are.
    await screen.rerender(<Column card={150} rows={EARLIER} handle={handle} />);
    await vi.waitFor(() => expect(fromEnd()).toBeLessThan(1));

    // Someone who scrolled back to read is left where they are.
    const scrolled = new Promise<void>((resolve) =>
      scroller.addEventListener("scroll", () => resolve(), { once: true }),
    );
    scroller.scrollTop = 0;
    await scrolled;
    const seen = resized(scroller);
    await screen.rerender(<Column card={0} rows={EARLIER} handle={handle} />);
    await seen;
    expect(scroller.scrollTop).toBe(0);

    // Sending shows what was sent: the scroll to the old end is heard only after the new message
    // is below it, and must not be taken for the reader letting go.
    handle.current!.toEnd();
    await screen.rerender(
      <Column
        card={0}
        rows={[...EARLIER, said("sent", "one\ntwo\nthree\nfour\nfive")]}
        handle={handle}
      />,
    );
    await vi.waitFor(() => expect(fromEnd()).toBeLessThan(1));
  });
});
