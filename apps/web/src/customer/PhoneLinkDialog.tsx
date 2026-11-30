import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { QRCodeSvg } from "../components/ui/qr-code";
import { requestPhoneLink, useDeskEnvironmentId } from "./teamSource";

type PhoneLink = Awaited<ReturnType<typeof requestPhoneLink>>;

/**
 * The same person on their phone: a code the phone's camera opens in the SuperSteward app, which then
 * joins the front desk as this person, so the phone shows the same projects and conversations.
 */
export function PhoneLinkDialog(props: { readonly open: boolean; readonly onClose: () => void }) {
  const gt = useGT();
  const desk = useDeskEnvironmentId();
  const [made, setMade] = useState<{ readonly link: PhoneLink } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the team for a fresh one-time link each time the dialog opens
  useEffect(() => {
    if (!props.open || desk === null) return;
    let current = true;
    void requestPhoneLink(desk).then((link) => {
      if (current) setMade({ link });
    });
    return () => {
      current = false;
      setMade(null);
    };
  }, [props.open, desk]);
  const link = made?.link ?? null;
  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogPopup className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            <T>Use on your phone</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Install SuperSteward on your phone, then scan this with the phone's camera. Your
              projects and conversations show there too. The code works once, for 10 minutes.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col items-center gap-3 pb-2">
            {desk === null ? (
              <p className="text-muted-foreground">
                <T>You're not connected to your team yet.</T>
              </p>
            ) : made === null ? (
              <p className="text-muted-foreground">
                <T>Making a code…</T>
              </p>
            ) : link === null ? (
              <p className="text-error-foreground" role="alert">
                <T>The code couldn't be made. Please try again.</T>
              </p>
            ) : (
              <>
                <div className="rounded-xl bg-white p-2">
                  <QRCodeSvg
                    value={link.appLink}
                    size={240}
                    level="M"
                    marginSize={1}
                    title={gt("Code for your phone")}
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void navigator.clipboard.writeText(link.appLink)}
                >
                  <T>Copy link</T>
                </Button>
              </>
            )}
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
