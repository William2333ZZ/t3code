import { isPendingUserInputOptionSelected } from "@t3tools/client-runtime/state/pending-user-input";
import {
  type DeskChoiceAnswer,
  type DeskChoiceQuestion,
  deskChoiceReply,
  isDeskChoiceAnswered,
  openDeskChoices,
  readDeskChoices,
} from "@t3tools/client-runtime/supersteward/deskChoices";
import type { OpsTask } from "@t3tools/client-runtime/supersteward/teamOverview";
import { T, useGT, useLocale, useMessages } from "gt-react-native";
import { type ComponentRef, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { cn } from "../../lib/cn";
import { createThreadFeedCache, deriveThreadFeedPresentation } from "../../lib/threadActivity";
import { SelectableMarkdownText } from "../../native/SelectableMarkdownText";
import {
  useThreadComposerState,
  useThreadDraftForThread,
} from "../../state/use-thread-composer-state";
import { useSelectedThreadRequests } from "../../state/use-selected-thread-requests";
import { useSelectedThreadDetailState } from "../../state/use-thread-detail";
import { useThreadSelection } from "../../state/use-thread-selection";
import { useMarkdownPreviewStyles } from "../files/FileMarkdownPreview";
import { toCustomerRows, type CustomerRow } from "./customerFeed.logic";
import { CustomerAvatar, LIFTED, RAISED } from "./CustomerAvatar";
import { StatusDot } from "./statusDot";
import { refreshTeam } from "./teamSource";

const NOTHING_EXPANDED: ReadonlySet<never> = new Set();
const noSideChat = async () => false;

const NOTHING: DeskChoiceAnswer = { picked: [], typed: "" };

/** The front desk's questions, answered by picking options or typing; the picks go back as a message. */
function Choices(props: {
  readonly questions: ReadonlyArray<DeskChoiceQuestion>;
  readonly onSend: (text: string) => void;
  readonly onSkip: () => void;
}) {
  const gt = useGT();
  const [answers, setAnswers] = useState<ReadonlyArray<DeskChoiceAnswer>>(() =>
    props.questions.map(() => NOTHING),
  );
  const [sent, setSent] = useState(false);
  // One question with one pick is answered by the tap itself.
  const quick = props.questions.length === 1 && !props.questions[0]!.multi;
  const send = (next: ReadonlyArray<DeskChoiceAnswer>) => {
    const text = deskChoiceReply(props.questions, next);
    if (text === "") return;
    setSent(true);
    props.onSend(text);
  };
  // Through the latest state, so two quick picks both count.
  const change = (index: number, to: (answer: DeskChoiceAnswer) => DeskChoiceAnswer) => {
    const apply = (all: ReadonlyArray<DeskChoiceAnswer>) =>
      all.map((entry, at) => (at === index ? to(entry) : entry));
    setAnswers(apply);
    return apply(answers);
  };
  return (
    <View className="gap-3 rounded-3xl border border-primary/40 bg-card px-4 py-3.5">
      {props.questions.map((question, index) => {
        const answer = answers[index]!;
        return (
          <View key={question.question + question.options[0]?.label} className="gap-2">
            {question.question === "" ? null : (
              <Text className="text-base text-foreground">
                {question.question}
                {question.multi ? (
                  <Text className="text-sm text-foreground-secondary">
                    {"  "}
                    <T>Pick any</T>
                  </Text>
                ) : null}
              </Text>
            )}
            {question.options.map((option) => {
              const selected = answer.picked.includes(option.label);
              return (
                <Pressable
                  key={option.label}
                  accessibilityRole={question.multi ? "checkbox" : "radio"}
                  accessibilityState={{ checked: selected, disabled: sent }}
                  disabled={sent}
                  onPress={() => {
                    const next = change(index, (was) =>
                      question.multi
                        ? {
                            ...was,
                            picked: was.picked.includes(option.label)
                              ? was.picked.filter((label) => label !== option.label)
                              : [...was.picked, option.label],
                          }
                        : { picked: [option.label], typed: "" },
                    );
                    if (quick) send(next);
                  }}
                  className={cn(
                    "flex-row items-center gap-3 rounded-2xl border px-3.5 py-3",
                    selected ? "border-primary bg-primary/10" : "border-border bg-input",
                  )}
                >
                  <View
                    className={cn(
                      "size-5 items-center justify-center border",
                      question.multi ? "rounded-md" : "rounded-full",
                      selected ? "border-primary bg-primary" : "border-border",
                    )}
                  >
                    {selected ? (
                      <SymbolView
                        name="checkmark"
                        size={11}
                        tintColorClassName="accent-primary-foreground"
                      />
                    ) : null}
                  </View>
                  <Text className="flex-1 font-t3-medium text-base text-foreground">
                    {option.label}
                  </Text>
                  {option.recommended ? (
                    <Text className="text-xs text-primary">
                      <T>Recommended</T>
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
            <AppTextInput
              value={answer.typed}
              onChangeText={(typed) =>
                change(index, (was) => ({ picked: question.multi ? was.picked : [], typed }))
              }
              placeholder={gt("Or say it in your own words")}
              editable={!sent}
              multiline
            />
          </View>
        );
      })}
      <View className="flex-row items-center justify-end gap-2">
        <Button label={gt("Skip")} tone="text" onPress={props.onSkip} disabled={sent} />
        <Button
          label={gt("Send answer")}
          onPress={() => send(answers)}
          disabled={sent || !answers.some(isDeskChoiceAnswered)}
        />
      </View>
    </View>
  );
}

/** Questions that can no longer be answered here, kept so the conversation still reads whole. */
function ClosedChoices(props: { readonly questions: ReadonlyArray<DeskChoiceQuestion> }) {
  return (
    <View className="gap-2">
      {props.questions.map((question) => (
        <View key={question.question + question.options[0]?.label} className="gap-1">
          {question.question === "" ? null : (
            <Text className="text-sm text-foreground-secondary">{question.question}</Text>
          )}
          <View className="flex-row flex-wrap gap-1.5">
            {question.options.map((option) => (
              <Text
                key={option.label}
                className="rounded-xl border border-border px-2.5 py-0.5 text-sm text-foreground-secondary"
              >
                {option.label}
              </Text>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function Row(props: {
  readonly row: CustomerRow;
  /** True while this reply's questions are the card under the conversation. */
  readonly choicesOpen: boolean;
  readonly speaker: string | null;
  readonly onLink: (href: string) => void;
}) {
  const gt = useGT();
  const styles = useMarkdownPreviewStyles();
  const { row } = props;
  switch (row.kind) {
    case "user":
      return (
        <View className="items-end">
          <View className="max-w-[85%] rounded-3xl rounded-br-lg bg-primary px-4 py-2.5">
            <Text className="text-base leading-6 text-primary-foreground" selectable>
              {row.text}
            </Text>
          </View>
          {row.queued ? (
            <Text className="mt-1 text-xs text-foreground-tertiary">
              <T>Waits until the team finishes what it's doing</T>
            </Text>
          ) : null}
        </View>
      );
    case "assistant": {
      const { text, questions } = readDeskChoices(row.text);
      return (
        <View className="gap-1.5">
          {props.speaker !== null ? (
            <View className="flex-row items-center gap-2">
              <CustomerAvatar seed={props.speaker} name={props.speaker} size={22} />
              <Text className="font-t3-bold text-sm text-foreground">{props.speaker}</Text>
            </View>
          ) : null}
          {text === "" ? null : (
            <SelectableMarkdownText
              markdown={text}
              textStyle={styles.nativeTextStyle}
              onLinkPress={props.onLink}
            />
          )}
          {questions.length > 0 && !props.choicesOpen ? (
            <ClosedChoices questions={questions} />
          ) : null}
        </View>
      );
    }
    case "notice":
      return (
        <View
          style={LIFTED}
          className="flex-row items-start gap-2.5 rounded-2xl border border-border-subtle bg-card px-3.5 py-3"
        >
          <StatusDot tone="live" className="mt-1.5 size-2" />
          <Text className="shrink text-sm text-foreground" selectable>
            {row.text}
          </Text>
        </View>
      );
    case "summary":
      return (
        <View className="flex-row items-center gap-2">
          <View className="h-px flex-1 bg-border-subtle" />
          <Text className="text-xs text-foreground-tertiary">{row.label}</Text>
          <View className="h-px flex-1 bg-border-subtle" />
        </View>
      );
    case "working":
      return (
        <View className="flex-row items-center gap-2" accessibilityLabel={gt("Working")}>
          <ActivityIndicator size="small" />
          <Text className="text-sm text-foreground-secondary">
            <T>Working on it…</T>
          </Text>
        </View>
      );
  }
}

function taskLine(task: OpsTask, gt: ReturnType<typeof useGT>): string {
  switch (task.state) {
    case "queued":
      return gt("Waiting its turn");
    case "working":
      return task.worker ? gt("{name} is on it", { name: task.worker }) : gt("Being built");
    case "verifying":
      return gt("Being checked");
    case "merged":
      return task.live ? gt("Live") : gt("Done");
    case "failed":
      return gt("Didn't go through");
  }
}

/** What the team is doing for this conversation, newest first, as the desktop's progress card. */
function TeamWork(props: { readonly tasks: ReadonlyArray<OpsTask> }) {
  const gt = useGT();
  if (props.tasks.length === 0) return null;
  return (
    <View
      style={LIFTED}
      className="gap-3 rounded-3xl border border-border-subtle bg-card px-4 py-3.5"
    >
      <View className="flex-row items-center gap-2">
        <SymbolView name="person.2" size={15} tintColorClassName="accent-icon-muted" />
        <Text className="font-t3-bold text-sm text-foreground">
          <T>What the team is doing</T>
        </Text>
      </View>
      {props.tasks.slice(0, 4).map((task) => (
        <View key={task.id} className="flex-row items-center gap-2.5">
          <StatusDot
            className="size-2"
            tone={
              task.state === "merged"
                ? "live"
                : task.state === "failed"
                  ? "problem"
                  : task.state === "queued"
                    ? "idle"
                    : "busy"
            }
          />
          <View className="min-w-0 flex-1">
            <Text className="text-sm text-foreground" numberOfLines={1}>
              {task.title}
            </Text>
            <Text className="text-xs text-foreground-secondary">{taskLine(task, gt)}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Question() {
  const gt = useGT();
  const requests = useSelectedThreadRequests();
  const request = requests.activePendingUserInput;
  if (request === null) {
    return requests.activePendingApproval !== null ? (
      <View className="rounded-3xl bg-card px-4 py-3.5">
        <Text className="text-sm text-foreground-secondary">
          <T>The assistant is waiting for a permission. Please ask your administrator.</T>
        </Text>
      </View>
    ) : null;
  }
  const responding = requests.respondingUserInputId === request.requestId;
  return (
    <View className="gap-3 rounded-3xl border border-primary/40 bg-card px-4 py-3.5">
      <Text className="font-t3-bold text-sm text-foreground">
        <T>The team needs your answer</T>
      </Text>
      {request.questions.map((question) => {
        const draft = requests.activePendingUserInputDrafts[question.id];
        return (
          <View key={question.id} className="gap-2">
            <Text className="text-base text-foreground">{question.question}</Text>
            {question.options.map((option) => {
              const value = option.value ?? option.label.trim();
              const selected = isPendingUserInputOptionSelected(question, draft, value);
              return (
                <Pressable
                  key={value}
                  accessibilityRole={question.multiSelect ? "checkbox" : "radio"}
                  accessibilityState={{ checked: selected, disabled: responding }}
                  disabled={responding}
                  onPress={() =>
                    requests.onSelectUserInputOption(request.requestId, question, value)
                  }
                  className={cn(
                    "rounded-2xl border px-3.5 py-3",
                    selected ? "border-primary bg-primary/10" : "border-border bg-input",
                  )}
                >
                  <Text className="font-t3-medium text-base text-foreground">{option.label}</Text>
                  {option.description && option.description !== option.label ? (
                    <Text className="text-sm text-foreground-secondary">{option.description}</Text>
                  ) : null}
                </Pressable>
              );
            })}
            {question.allowCustomAnswer !== false ? (
              <AppTextInput
                value={
                  (draft !== undefined && "customAnswer" in draft
                    ? draft.customAnswer
                    : undefined) ?? ""
                }
                onChangeText={(text) =>
                  requests.onChangeUserInputCustomAnswer(request.requestId, question.id, text)
                }
                placeholder={gt("Or say it in your own words")}
                editable={!responding}
                multiline
              />
            ) : null}
          </View>
        );
      })}
      <Button
        label={gt("Send answer")}
        onPress={() => void requests.onSubmitUserInput()}
        disabled={requests.activePendingUserInputAnswers === null || responding}
        loading={responding}
        fullWidth
      />
    </View>
  );
}

/**
 * The conversation with the front desk, as the desktop's customer face shows it: what was said,
 * what the team says back, its questions, and a line per stretch of work.
 */
export function CustomerConversation(props: {
  readonly tasks: ReadonlyArray<OpsTask>;
  readonly deskName: string | null;
  readonly onLink: (href: string) => void;
}) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const resolve = useMessages();
  const locale = useLocale();
  const { selectedThread } = useThreadSelection();
  // Keeps the conversation's messages coming while it is open; the hooks below only read them.
  useSelectedThreadDetailState();
  const composer = useThreadComposerState({ startSideChat: noSideChat });
  const { draftMessage } = useThreadDraftForThread({
    ...(selectedThread ? { environmentId: selectedThread.environmentId } : {}),
    ...(selectedThread ? { threadId: selectedThread.id } : {}),
  });
  const [cache] = useState(createThreadFeedCache);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const rows = toCustomerRows(
    deriveThreadFeedPresentation(
      composer.selectedThreadFeed,
      composer.selectedThreadActivityRun,
      NOTHING_EXPANDED,
      NOTHING_EXPANDED,
      composer.activeWorkStartedAt,
      composer.runlessWorkActive,
      cache,
      { toolCallVisibility: "zen", revealedMessageId: null },
      resolve,
      locale,
    ),
  );
  const [skippedChoices, setSkippedChoices] = useState<string | null>(null);
  const asked = rows.some((row) => row.kind === "working")
    ? null
    : openDeskChoices(rows, (row) => (row.kind === "assistant" ? row : null));
  const choices = asked !== null && asked.id !== skippedChoices ? asked : null;
  const afterSend = () => {
    if (selectedThread) refreshTeam(selectedThread.environmentId);
  };
  const canSend = draftMessage.trim() !== "";
  const send = () => {
    if (!canSend) return;
    void composer.onSendMessage().then(afterSend);
  };
  // The send reads the draft, so the picks go through it; what the customer was typing comes back.
  const sendChoices = (text: string) => {
    const typing = draftMessage;
    composer.onChangeDraftMessage(text);
    void composer.onSendMessage().then(() => {
      if (typing.trim() !== "") composer.onChangeDraftMessage(typing);
      afterSend();
    });
  };

  return (
    <View className="flex-1">
      <ScrollView
        ref={scroll}
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-5 px-4 pt-2 pb-6"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        {rows.map((row, index) => (
          <Row
            key={row.id}
            row={row}
            choicesOpen={row.id === choices?.id}
            speaker={
              row.kind === "assistant" && rows[index - 1]?.kind !== "assistant"
                ? (props.deskName ?? gt("Assistant"))
                : null
            }
            onLink={props.onLink}
          />
        ))}
        <TeamWork tasks={props.tasks} />
        {choices !== null ? (
          <Choices
            key={choices.id}
            questions={choices.questions}
            onSend={sendChoices}
            onSkip={() => setSkippedChoices(choices.id)}
          />
        ) : null}
        <Question />
      </ScrollView>
      <View className="bg-screen px-3 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 8) }}>
        <View
          style={RAISED}
          className="flex-row items-end gap-2 rounded-3xl border border-border-subtle bg-card py-1.5 pr-1.5 pl-4"
        >
          <AppTextInput
            value={draftMessage}
            onChangeText={composer.onChangeDraftMessage}
            multiline
            placeholder={gt("What's not right, or what to add? Just say it")}
            accessibilityLabel={gt("Message")}
            className="max-h-36 min-h-9 flex-1 border-0 bg-transparent px-0 py-2"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt("Send")}
            disabled={!canSend}
            onPress={send}
            className={cn(
              "size-9 items-center justify-center rounded-full",
              canSend ? "bg-primary" : "bg-subtle-strong",
            )}
          >
            <SymbolView
              name="arrow.up"
              size={16}
              tintColorClassName={canSend ? "accent-primary-foreground" : "accent-icon-subtle"}
            />
          </Pressable>
        </View>
      </View>
    </View>
  );
}
