import { T, useGT } from "gt-react";
import { useEffect, useId, useState } from "react";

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
import { Label } from "../components/ui/label";
import { toastManager } from "../components/ui/toast";
import {
  onSecretRequest,
  type SecretTarget,
} from "@t3tools/client-runtime/supersteward/secretRequest";
import { sendTeamSecret, useDeskEnvironmentId } from "./teamSource";

/**
 * Where a customer types an outside system's key when the front desk asks for it. The key goes from
 * here to the team's vault; it is never part of the conversation, so no assistant reads it.
 */
export function SecretDialogHost() {
  const gt = useGT();
  const id = useId();
  const desk = useDeskEnvironmentId();
  const [target, setTarget] = useState<SecretTarget | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens when a link in the conversation asks for a key
  useEffect(
    () =>
      onSecretRequest((next) => {
        setTarget(next);
        setValue("");
        setProblem(null);
      }),
    [],
  );
  const close = () => {
    setTarget(null);
    setValue("");
  };
  const submit = async () => {
    if (target === null || desk === null || value.trim() === "") return;
    setBusy(true);
    setProblem(null);
    const saved = await sendTeamSecret(desk, { ...target, value: value.trim() });
    setBusy(false);
    if (!saved) {
      setProblem(gt("The key wasn't saved. Check your connection and try again."));
      return;
    }
    close();
    toastManager.add({
      type: "success",
      title: gt("Key saved"),
      description: gt("Only the system that needs it receives it. Nobody on the team can see it."),
    });
  };
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{gt("Key for {name}", { name: target?.name ?? "" })}</DialogTitle>
            <DialogDescription>
              <T>
                It goes straight to a safe store. The assistant and the team never see it; only
                requests to that system carry it.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-key`}>
                <T>Key</T>
              </Label>
              <Input
                id={`${id}-key`}
                type="password"
                autoComplete="off"
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
              {problem !== null ? (
                <p className="text-(length:--customer-note) text-error-foreground" role="alert">
                  {problem}
                </p>
              ) : null}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" disabled={busy || value.trim() === "" || desk === null}>
              <T>Save key</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
