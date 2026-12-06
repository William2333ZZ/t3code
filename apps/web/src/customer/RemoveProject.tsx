import { T, useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { useState } from "react";

import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { OpsPeopleError, removeOpsProject } from "./opsSource";

/** Asks a manager to type the project's name before it is deleted with its code and page, which cannot be undone. */
export function RemoveProject(props: {
  project: { readonly id: string; readonly name: string } | null;
  onDone: (removed: boolean) => void;
}) {
  const gt = useGT();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const refused = Schema.is(OpsPeopleError);
  const name = props.project?.name ?? "";
  const close = (removed: boolean) => {
    setTyped("");
    setRefusal(null);
    props.onDone(removed);
  };
  const submit = () => {
    if (props.project === null) return;
    setBusy(true);
    setRefusal(null);
    removeOpsProject(props.project.id).then(
      () => {
        setBusy(false);
        close(true);
      },
      (error: unknown) => {
        setBusy(false);
        setRefusal(
          !refused(error)
            ? gt("The team's service did not answer.")
            : error.reason === "signed-out"
              ? gt("The console sign-in ran out. Paste a new console link.")
              : error.reason,
        );
      },
    );
  };
  return (
    <Dialog
      open={props.project !== null}
      onOpenChange={(open) => {
        if (!open && !busy) close(false);
      }}
    >
      <DialogPopup className="sm:max-w-md" data-testid="remove-project">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{gt("Delete the project {name}?", { name })}</DialogTitle>
            <DialogDescription>
              <T>
                This cannot be undone. Its code, its published page, its requests and the
                conversations about it are deleted for everyone, the customer included.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{gt("Type {name} to confirm", { name })}</span>
              <Input
                value={typed}
                autoComplete="off"
                onChange={(event) => setTyped(event.target.value)}
              />
            </label>
            {refusal !== null ? (
              <p className="text-sm text-error-foreground" role="alert">
                {refusal}
              </p>
            ) : null}
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => close(false)}>
              <T>Cancel</T>
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={busy || name === "" || typed.trim() !== name}
            >
              <T context="button: delete this project for good">Delete project</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
