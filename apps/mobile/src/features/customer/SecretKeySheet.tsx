import type { SecretTarget } from "@t3tools/client-runtime/supersteward/secretRequest";
import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { SecretTextInput } from "../../components/ui/SecretTextInput";
import { Sheet } from "../../components/ui/Sheet";
import { sendTeamSecret } from "./teamSource";

/**
 * Where the customer types an outside system's key when the front desk asks for it. The key goes
 * from here to the team's vault; it is never part of the conversation, so no assistant reads it.
 */
export function SecretKeySheet(props: {
  readonly desk: EnvironmentId;
  readonly target: SecretTarget;
  readonly onClose: (saved: boolean) => void;
}) {
  const gt = useGT();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async (typed: string) => {
    const key = typed.trim();
    if (key === "" || busy) return;
    setBusy(true);
    setProblem(null);
    const saved = await sendTeamSecret(props.desk, { ...props.target, value: key });
    setBusy(false);
    if (!saved) {
      setProblem(gt("The key wasn't saved. Check your connection and try again."));
      return;
    }
    props.onClose(true);
  };
  return (
    <Sheet
      title={gt("Key for {name}", { name: props.target.name })}
      onClose={() => props.onClose(false)}
      dismissDisabled={busy}
    >
      <View className="gap-3 px-4 pb-6">
        <Text className="text-sm text-foreground-secondary">
          <T>
            It goes straight to a safe store. The assistant and the team never see it; only requests
            to that system carry it.
          </T>
        </Text>
        <SecretTextInput
          accessibilityLabel={gt("Key")}
          placeholder={gt("Key")}
          value={value}
          onChangeText={setValue}
          onSubmitEditing={(typed) => void submit(typed)}
          editable={!busy}
          returnKeyType="done"
        />
        {problem !== null ? (
          <Text className="text-sm text-danger" accessibilityRole="alert">
            {problem}
          </Text>
        ) : null}
        <Button
          label={gt("Save key")}
          onPress={() => void submit(value)}
          disabled={busy || value.trim() === ""}
          loading={busy}
          fullWidth
        />
      </View>
    </Sheet>
  );
}
