import type { FaceProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { useCustomerNavigation } from "./customerNavigation";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { useConnectionsReady } from "../../state/workspace";
import { CustomerJoin } from "./CustomerJoin";
import { customerHue, LIFTED, RAISED, TeamFaces } from "./CustomerAvatar";
import { projectTone, StatusDot, toneTextColor, useStatusLine } from "./statusDot";
import { SuperStewardMark } from "./SuperStewardMark";
import { useCustomerProjects, useTeam } from "./useCustomerData";
import { useCustomerStart } from "./useCustomerStart";
import { useEnvironments } from "../../state/environments";

function ProjectRow(props: { readonly project: FaceProject; readonly onOpen: () => void }) {
  const statusLine = useStatusLine();
  const { project } = props;
  const tone = projectTone(project);
  const [main, tint] = customerHue(project.title);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onOpen}
      style={LIFTED}
      className="flex-row items-center gap-3.5 rounded-2xl border border-border-subtle bg-card px-3.5 py-3 active:opacity-70"
    >
      <View
        className="size-11 items-center justify-center rounded-xl"
        style={{ backgroundColor: tint }}
      >
        <Text className="font-t3-bold text-lg" style={{ color: main }}>
          {project.title.trim().slice(0, 1).toUpperCase()}
        </Text>
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row items-center gap-2">
          <Text className="min-w-0 shrink font-t3-bold text-base text-foreground" numberOfLines={1}>
            {project.title}
          </Text>
          {project.viewOnly ? (
            <Text className="rounded-full border border-border-subtle px-2 text-xs text-foreground-secondary">
              <T context="label on a project someone was invited to look at: they can read it and cannot ask for changes">
                View only
              </T>
            </Text>
          ) : null}
        </View>
        <View className="flex-row items-center gap-1.5">
          <StatusDot tone={tone} className="size-1.5" />
          <Text
            className="text-sm text-foreground-secondary"
            style={{ color: toneTextColor(tone) }}
            numberOfLines={1}
          >
            {statusLine(project)}
          </Text>
        </View>
      </View>
      <SymbolView name="chevron.right" size={13} tintColorClassName="accent-icon-subtle" />
    </Pressable>
  );
}

/** The first screen: one box to say what to make, and the projects already under way. */
export function CustomerHomeScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const navigation = useCustomerNavigation();
  const ready = useConnectionsReady();
  const { environments } = useEnvironments();
  const { projects, desk } = useCustomerProjects();
  const { overview, base } = useTeam();
  const employees = overview?.employees ?? [];
  const deskName = employees.find((employee) => employee.role === "desk")?.name ?? null;
  const { start, starting, error } = useCustomerStart(desk);
  const [prompt, setPrompt] = useState("");
  const examples = [
    gt("An event sign-up page"),
    gt("A small expense-claim tool"),
    gt("A shift schedule for our shop"),
    gt("A customer registration form"),
  ];

  const open = (project: FaceProject) =>
    navigation.navigate("CustomerProject", {
      environmentId: project.latestThread.environmentId,
      projectId: project.projectRef.projectId,
      threadId: project.latestThread.id,
    });

  const submit = () => {
    void start(prompt).then((started) => {
      if (started === null) return;
      setPrompt("");
      navigation.navigate("CustomerProject", {
        environmentId: started.threadRef.environmentId,
        projectId: started.projectId,
        threadId: started.threadRef.threadId,
      });
    });
  };

  const header = (
    <View
      className="flex-row items-center gap-2.5 px-5 pb-2"
      style={{ paddingTop: insets.top + 10 }}
    >
      <SuperStewardMark size={30} />
      <Text className="min-w-0 flex-1 font-t3-bold text-lg text-foreground">SuperSteward</Text>
      {environments.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt("Settings")}
          hitSlop={8}
          onPress={() => navigation.navigate("CustomerSettings")}
          className="size-9 items-center justify-center rounded-full border border-border-subtle bg-card active:opacity-70"
        >
          <SymbolView name="gearshape" size={17} tintColorClassName="accent-icon-muted" />
        </Pressable>
      ) : null}
    </View>
  );

  if (ready && environments.length === 0) {
    return (
      <KeyboardAvoidingView behavior="padding" className="flex-1 bg-screen">
        {header}
        <CustomerJoin />
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-screen">
      {header}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        className="flex-1"
      >
        <View className="items-center gap-3 px-5 pt-8">
          {employees.length > 0 ? <TeamFaces employees={employees} size={44} base={base} /> : null}
          <Text className="text-center font-t3-bold text-[28px] leading-9 text-foreground">
            <T>What do you want to make?</T>
          </Text>
          <Text className="text-center text-[15px] leading-6 text-foreground-secondary">
            {deskName !== null
              ? gt(
                  "Tell {name} in one sentence. The team builds it, checks it, and shows you the result here.",
                  { name: deskName },
                )
              : gt(
                  "One sentence is enough. The team builds it, checks it, and shows you the result here.",
                )}
          </Text>
        </View>
        <View
          style={RAISED}
          className="mx-4 mt-6 gap-2 rounded-3xl border border-border-subtle bg-card px-4 pt-3.5 pb-3"
        >
          <AppTextInput
            value={prompt}
            onChangeText={setPrompt}
            multiline
            editable={!starting}
            placeholder={gt("For example: a shift schedule page for our shop")}
            accessibilityLabel={gt("What you want to make")}
            className="max-h-40 min-h-20 border-0 bg-transparent px-0 text-base"
          />
          <View className="flex-row items-center gap-2">
            {error !== null ? (
              <Text className="min-w-0 flex-1 text-sm text-danger" accessibilityRole="alert">
                {error}
              </Text>
            ) : (
              <Text className="min-w-0 flex-1 text-sm text-foreground-secondary">
                {starting ? gt("Getting your team started…") : ""}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt("Start", {
                $context: "button: start building what was described",
              })}
              disabled={prompt.trim() === "" || starting}
              onPress={submit}
              className={
                prompt.trim() === "" || starting
                  ? "size-10 items-center justify-center rounded-full bg-subtle-strong"
                  : "size-10 items-center justify-center rounded-full bg-primary"
              }
            >
              <SymbolView
                name="arrow.up"
                size={17}
                tintColorClassName={
                  prompt.trim() === "" || starting
                    ? "accent-icon-subtle"
                    : "accent-primary-foreground"
                }
              />
            </Pressable>
          </View>
        </View>
        <View className="flex-row flex-wrap justify-center gap-2 px-4 pt-4">
          {examples.map((example) => (
            <Pressable
              key={example}
              accessibilityRole="button"
              onPress={() => setPrompt(example)}
              className="rounded-full border border-border bg-card px-3.5 py-2 active:opacity-70"
            >
              <Text className="text-sm text-foreground-secondary">{example}</Text>
            </Pressable>
          ))}
        </View>
        <View className="mt-9 gap-2.5 px-4">
          <View className="flex-row items-baseline gap-2 px-1">
            <Text className="font-t3-bold text-lg text-foreground">
              <T>My projects</T>
            </Text>
            {projects.length > 0 ? (
              <Text className="text-sm text-foreground-tertiary">{projects.length}</Text>
            ) : null}
          </View>
          {projects.length > 0 ? (
            projects.map((project) => (
              <ProjectRow
                key={`${project.projectRef.environmentId}:${project.projectRef.projectId}`}
                project={project}
                onOpen={() => open(project)}
              />
            ))
          ) : (
            <View className="rounded-2xl border border-dashed border-border px-4 py-8">
              <Text className="text-center text-foreground-secondary">
                {ready ? (
                  <T>Nothing here yet. The first thing you ask for becomes your first project.</T>
                ) : (
                  <T>Loading your projects…</T>
                )}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
