import { documentLinkPath } from "@t3tools/client-runtime/supersteward/documentLinks";
import {
  secretLinkTarget,
  type SecretTarget,
} from "@t3tools/client-runtime/supersteward/secretRequest";
import type { StaticScreenProps } from "@react-navigation/native";
import { useCustomerNavigation, type CustomerProjectParams } from "./customerNavigation";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { LIFTED } from "./CustomerAvatar";
import { CustomerConversation } from "./CustomerConversation";
import { CustomerDocPage, CustomerDocs } from "./CustomerDocs";
import { CustomerResult } from "./CustomerResult";
import { SecretKeySheet } from "./SecretKeySheet";
import { projectTone, StatusDot, toneTextColor, useStatusLine } from "./statusDot";
import { refreshTeam } from "./teamSource";
import { useCustomerProjects, useTeam } from "./useCustomerData";

type View_ = "conversation" | "result" | "docs";

/**
 * One project on the phone: the conversation with the front desk, the page the team made, and the
 * project's documents, one at a time where the desktop shows two side by side.
 */
export function CustomerProjectScreen(props: StaticScreenProps<CustomerProjectParams>) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const navigation = useCustomerNavigation();
  const { environmentId, projectId, threadId } = props.route.params;
  const { projects } = useCustomerProjects();
  const { desk, overview } = useTeam();
  const [view, setView] = useState<View_>("conversation");
  const [doc, setDoc] = useState<string | null>(null);
  const [secret, setSecret] = useState<SecretTarget | null>(null);

  const project = projects.find((candidate) =>
    candidate.members.some(
      (member) =>
        member.projectRef.environmentId === environmentId &&
        (member.projectRef.projectId === projectId || member.latestThread.id === threadId),
    ),
  );
  const team = project?.team ?? null;
  const record = team === null ? undefined : overview?.projects.find((p) => p.name === team.name);
  const tasks = (overview?.tasks ?? [])
    .filter(
      (task) => task.desk_thread === threadId || (team !== null && task.project === team.name),
    )
    .sort((left, right) => (right.at.created ?? "").localeCompare(left.at.created ?? ""));

  const statusLine = useStatusLine();
  const tone = project === undefined ? "idle" : projectTone(project);
  const tabs = [
    { value: "conversation" as const, label: gt("Conversation") },
    { value: "result" as const, label: gt("Result") },
    { value: "docs" as const, label: gt("Documents") },
  ];
  const deskName = overview?.employees.find((employee) => employee.role === "desk")?.name ?? null;

  const onLink = (href: string) => {
    const target = secretLinkTarget(href);
    if (target !== null) {
      setSecret(target);
      return;
    }
    const path = documentLinkPath(href);
    if (path !== null) {
      const inDocs = path.indexOf("docs/");
      setDoc(inDocs >= 0 ? path.slice(inDocs) : path);
      setView("docs");
      return;
    }
    if (/^https?:\/\//i.test(href)) void tryOpenExternalUrl(href);
  };

  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-screen">
      <View
        className="gap-3 border-b border-border-subtle bg-screen px-4 pb-3"
        style={{ paddingTop: insets.top + 6 }}
      >
        <View className="flex-row items-center gap-3">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt("Back")}
            hitSlop={8}
            onPress={() => {
              if (view === "docs" && doc !== null) setDoc(null);
              else navigation.goBack();
            }}
            className="size-9 items-center justify-center rounded-full border border-border-subtle bg-card active:opacity-70"
          >
            <SymbolView name="chevron.left" size={15} tintColorClassName="accent-icon" />
          </Pressable>
          <View className="min-w-0 flex-1">
            <Text className="font-t3-bold text-lg text-foreground" numberOfLines={1}>
              {project?.title ?? ""}
            </Text>
            {project !== undefined ? (
              <View className="flex-row items-center gap-1.5">
                <StatusDot tone={tone} className="size-1.5" />
                <Text
                  className="text-xs text-foreground-secondary"
                  style={{ color: toneTextColor(tone) }}
                  numberOfLines={1}
                >
                  {statusLine(project)}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
        <View className="flex-row rounded-full bg-adaptive-neutral-100-900 p-1">
          {tabs.map((tab) => {
            const selected = tab.value === view;
            return (
              <Pressable
                key={tab.value}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => {
                  setView(tab.value);
                  if (tab.value !== "docs") setDoc(null);
                }}
                style={selected ? LIFTED : undefined}
                className={cn("flex-1 items-center rounded-full py-2", selected && "bg-card")}
              >
                <Text
                  className={cn(
                    "text-sm",
                    selected
                      ? "font-t3-bold text-foreground"
                      : "font-t3-medium text-foreground-secondary",
                  )}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {view === "conversation" ? (
        <CustomerConversation tasks={tasks} deskName={deskName} onLink={onLink} />
      ) : view === "result" ? (
        <CustomerResult team={team} />
      ) : doc !== null && desk !== null && team !== null ? (
        <CustomerDocPage desk={desk} project={team.name} path={doc} onLink={onLink} />
      ) : (
        <CustomerDocs
          desk={desk}
          project={team?.name ?? null}
          paths={(record?.documents?.docs ?? []).map((entry) => entry.path)}
          connections={record?.connections ?? []}
          onOpen={setDoc}
          onKey={(name) => team !== null && setSecret({ project: team.name, name })}
        />
      )}
      {secret !== null && desk !== null ? (
        <SecretKeySheet
          desk={desk}
          target={secret}
          onClose={(saved) => {
            setSecret(null);
            if (saved) refreshTeam(desk);
          }}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}
