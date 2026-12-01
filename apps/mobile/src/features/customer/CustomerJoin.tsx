import { readPairingAppLink } from "@t3tools/shared/remote";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { rememberLinkedAuthority } from "../../native/linkedAuthorities";
import { invitationLinks } from "../connection/pairing";
import { pairEnvironment } from "../../state/use-remote-environment-registry";
import { RAISED } from "./CustomerAvatar";
import { SuperStewardMark } from "./SuperStewardMark";

/** The pairing url an invitation link carries, or the link itself when it is one. */
export function invitationPairingUrl(link: string): string | null {
  const value = link.trim();
  const fromAppLink = readPairingAppLink(value);
  if (fromAppLink !== null) return fromAppLink;
  return /^https?:\/\//.test(value) ? value : null;
}

const joining = new Set<string>();

/**
 * Joins the team the invitation links lead to, once the person confirms where they lead: any app or
 * page can open such a link. The certificate a link carries is remembered first, so the team's own
 * certificate is trusted for that host alone. Joined when any link paired.
 */
export function joinTeam(
  links: ReadonlyArray<string>,
  messages: { readonly title: (origin: string) => string; readonly confirm: string },
): Promise<{ readonly ok: boolean; readonly error: string | null }> {
  const targets = links.flatMap((link) => {
    const pairingUrl = invitationPairingUrl(link);
    return pairingUrl !== null && URL.canParse(pairingUrl) ? [{ link, pairingUrl }] : [];
  });
  const first = targets[0];
  if (first === undefined) return Promise.resolve({ ok: false, error: null });
  return new Promise((resolve) => {
    Dialog.confirm({
      title: messages.title(new URL(first.pairingUrl).origin),
      confirmText: messages.confirm,
      onCancel: () => resolve({ ok: false, error: null }),
      onConfirm: () => {
        void (async () => {
          let ok = false;
          let error: string | null = null;
          for (const { link, pairingUrl } of targets) {
            // A one-time token: a second press would only fail on it.
            if (joining.has(pairingUrl)) continue;
            joining.add(pairingUrl);
            rememberLinkedAuthority(link.trim());
            const outcome = await pairEnvironment(pairingUrl);
            if (outcome.ok) ok = true;
            else {
              joining.delete(pairingUrl);
              error ??= outcome.error;
            }
          }
          resolve({ ok, error: ok ? null : error });
        })();
      },
    });
  });
}

/** The first screen until the app has joined a team: where the invitation link goes. */
export function CustomerJoin(props: {
  readonly initialLink?: string;
  readonly onJoined?: () => void;
}) {
  const gt = useGT();
  const [link, setLink] = useState(props.initialLink ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    setProblem(null);
    setBusy(true);
    const links = await invitationLinks(link);
    if (links === null || links.length === 0) {
      setBusy(false);
      setProblem(
        links === null
          ? gt("This link isn't an invitation link.")
          : gt(
              "This invitation has run out or was already used. Ask whoever sent it for a new one.",
            ),
      );
      return;
    }
    const outcome = await joinTeam(links, {
      title: (origin) => gt("Connect to your team at {origin}?", { origin }),
      confirm: gt("Connect"),
    });
    setBusy(false);
    if (outcome.ok) {
      setLink("");
      props.onJoined?.();
    } else if (outcome.error !== null) setProblem(outcome.error);
  };

  return (
    <View className="flex-1 justify-center gap-6 px-6">
      <View className="items-center gap-3">
        <SuperStewardMark size={56} />
        <Text className="text-center font-t3-bold text-[28px] leading-9 text-foreground">
          <T>Join your team</T>
        </Text>
        <Text className="text-center text-[15px] leading-6 text-foreground-secondary">
          <T>
            Open the invitation you were sent on this phone and press Connect. Or copy the link from
            it and paste it here.
          </T>
        </Text>
      </View>
      <View
        style={RAISED}
        className="gap-3 rounded-3xl border border-border-subtle bg-card px-4 py-4"
      >
        <AppTextInput
          value={link}
          onChangeText={setLink}
          placeholder={gt("Invitation link")}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel={gt("Invitation link")}
          onSubmitEditing={() => void submit()}
        />
        {problem !== null ? (
          <Text className="text-sm text-danger" accessibilityRole="alert">
            {problem}
          </Text>
        ) : null}
        <Button
          tone="primary"
          label={gt("Join")}
          onPress={() => void submit()}
          disabled={busy || link.trim() === ""}
          loading={busy}
          fullWidth
        />
      </View>
    </View>
  );
}
