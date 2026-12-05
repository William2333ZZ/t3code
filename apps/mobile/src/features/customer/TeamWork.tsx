import {
  progressGroups,
  standingOf,
  timelineEntries,
  timelineOpen,
  usageOf,
  usageWords,
  type ReviewRecord,
  type TimelineEntry,
} from "@t3tools/client-runtime/supersteward/taskProgress";
import type { OpsEmployee, OpsTask } from "@t3tools/client-runtime/supersteward/teamOverview";
import { T, useGT, useLocale } from "gt-react-native";
import type { EnvironmentId } from "@t3tools/contracts";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";
import { Companion } from "./Companion";
import { LIFTED } from "./CustomerAvatar";
import { StatusDot, toneTextColor, type StatusTone } from "./statusDot";
import { readTeamReview } from "./teamSource";

type GT = ReturnType<typeof useGT>;

/** Open, the card takes at most this much, so the conversation under it stays in view. */
const PANEL = { maxHeight: 300 } as const;

function taskLine(task: OpsTask, gt: GT): string {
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
      // One try that did not get done is not the end of the request: it waits for the customer
      // only while nobody has said what to do about it.
      return task.redone_by
        ? gt("Being done again")
        : task.dropped
          ? gt("Not done")
          : gt("Needs your decision");
  }
}

function taskTone(task: OpsTask): StatusTone {
  if (task.state === "failed") return standingOf(task) === "asking" ? "waiting" : "idle";
  return task.state === "merged" ? "live" : task.state === "queued" ? "idle" : "busy";
}

/** Whoever has a request now: its reviewer while it is being checked, else its writer. */
function holderOf(task: OpsTask, employees: ReadonlyArray<OpsEmployee>): OpsEmployee | undefined {
  if (task.state !== "working" && task.state !== "verifying") return undefined;
  const name = task.state === "verifying" && task.with === "reviewer" ? task.reviewer : task.worker;
  return name ? employees.find((employee) => employee.name === name) : undefined;
}

function useUsageLine() {
  const gt = useGT();
  const locale = useLocale();
  return (tasks: ReadonlyArray<OpsTask>): string | null => {
    const words = usageWords(usageOf(tasks), locale);
    if (words === null) return null;
    return words.cost === null
      ? gt("{tokens} tokens", { tokens: words.tokens })
      : gt("{tokens} tokens, about ${cost}", { tokens: words.tokens, cost: words.cost });
  };
}

const ENTRY_DOT: Record<TimelineEntry["tone"], string> = {
  plain: "bg-border",
  good: "bg-green-600",
  bad: "bg-red-600",
};

/** One round's record, read when asked for: what the reviewer ran, then what it wrote. */
function ReviewLines(props: { readonly read: () => Promise<ReviewRecord | null> }) {
  const [shown, setShown] = useState<{ readonly record: ReviewRecord | null } | "loading" | null>(
    null,
  );
  const toggle = () => {
    if (shown !== null) return setShown(null);
    setShown("loading");
    void props.read().then((record) => setShown((now) => (now === "loading" ? { record } : now)));
  };
  const record = shown === null || shown === "loading" ? null : shown.record;
  return (
    <View className="gap-1">
      <Pressable accessibilityRole="button" hitSlop={6} onPress={toggle}>
        <Text className="text-xs text-blue-600">
          <T>See how</T>
        </Text>
      </Pressable>
      {shown === "loading" ? (
        <Text className="text-xs text-foreground-secondary">
          <T>Loading…</T>
        </Text>
      ) : shown !== null && record === null ? (
        <Text className="text-xs text-foreground-secondary">
          <T>There is no record of this round yet. It is kept once the round has ended.</T>
        </Text>
      ) : record !== null ? (
        <View className="gap-1.5">
          {record.steps.map((step, index) => (
            // oxlint-disable-next-line react/no-array-index-key -- a fixed list read once; the same command can be run twice
            <View key={index} className="gap-0.5">
              {step.what === "" ? null : (
                <Text className={cn("text-xs", step.ok ? "text-foreground" : "text-red-600")}>
                  {step.what}
                </Text>
              )}
              {step.command === "" ? null : (
                <Text className="font-mono text-[11px] text-foreground-secondary" numberOfLines={4}>
                  {step.command}
                </Text>
              )}
            </View>
          ))}
          {record.said.map((text, index) => (
            // oxlint-disable-next-line react/no-array-index-key -- a fixed list read once
            <Text key={index} className="text-xs text-foreground" selectable>
              {text}
            </Text>
          ))}
          {record.steps.length === 0 && record.said.length === 0 ? (
            <Text className="text-xs text-foreground-secondary">
              <T>The reviewer stopped before it ran or said anything.</T>
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function TimelineLine(props: {
  readonly entry: TimelineEntry;
  readonly review: ((round: number) => Promise<ReviewRecord | null>) | null;
}) {
  const [open, setOpen] = useState(false);
  const { entry, review } = props;
  const round = entry.round;
  const folded = entry.notes.length > 0;
  const line = (
    <Text className={cn("text-xs", entry.tone === "bad" ? "text-red-600" : "text-foreground")}>
      {folded ? (open ? "▾ " : "▸ ") : ""}
      {entry.line}
    </Text>
  );
  return (
    <View className="flex-row gap-2">
      <View className={cn("mt-1.5 size-1.5 rounded-full", ENTRY_DOT[entry.tone])} />
      <Text className="w-12 text-xs text-foreground-secondary">
        {new Date(Date.parse(entry.at)).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })}
      </Text>
      <View className="min-w-0 flex-1 gap-1">
        {folded ? (
          // What was found stays folded: eight findings in full push everything else off the card.
          <Pressable accessibilityRole="button" hitSlop={6} onPress={() => setOpen(!open)}>
            {line}
          </Pressable>
        ) : (
          line
        )}
        {open
          ? entry.notes.map((note) => (
              <Text key={note} className="text-xs text-foreground-secondary" numberOfLines={3}>
                {note}
              </Text>
            ))
          : null}
        {round !== undefined && review !== null ? <ReviewLines read={() => review(round)} /> : null}
      </View>
    </View>
  );
}

/** What happened to a request so far; open by itself when it came back or stopped. */
function TaskTimeline(props: { readonly task: OpsTask; readonly desk: EnvironmentId | null }) {
  const gt = useGT();
  const [open, setOpen] = useState(() => timelineOpen(props.task));
  const { desk } = props;
  const entries = timelineEntries(props.task, {
    started: (name) => (name ? gt("{name} started on it", { name }) : gt("Work started")),
    review: (round, extra) =>
      extra
        ? gt("Round {round} of verification: one more, since each round found less", { round })
        : gt("Sent for verification, round {round}", { round }),
    checkFailed: () => gt("The automatic check did not pass"),
    noTests: () => gt("Sent back: the change came without tests"),
    returned: (round, count) =>
      count === 0
        ? gt("Round {round} came back for changes", { round })
        : gt("Round {round} came back with {count, plural, one {# problem} other {# problems}}", {
            round,
            count,
          }),
    quiet: (again) =>
      again
        ? gt("The reviewer stopped without a verdict. Asked again")
        : gt("The reviewer stopped twice without a verdict: it needs a person"),
    awaiting: () => gt("Verified. Waiting for the owner to approve the merge"),
    gaveUp: (round) => gt("Stopped after {round} rounds: it needs your decision", { round }),
    merged: () => gt("Verified and merged"),
    live: () => gt("Live"),
  });
  if (entries.length === 0) return null;
  return (
    <View className="gap-1.5">
      <Pressable accessibilityRole="button" hitSlop={6} onPress={() => setOpen(!open)}>
        <Text className="text-xs text-foreground-secondary">
          {open ? "▾ " : "▸ "}
          <T>What happened</T>
        </Text>
      </Pressable>
      {open
        ? entries.map((entry) => (
            <TimelineLine
              key={entry.key}
              entry={entry}
              review={
                desk === null
                  ? null
                  : (round) => readTeamReview(desk, props.task.project, props.task.id, round)
              }
            />
          ))
        : null}
    </View>
  );
}

/**
 * What the team is doing for this conversation, as the desktop's progress card: a plan's pieces
 * together, who has each, what it used, and what happened to it. It sits above the conversation,
 * not in it, so a reply never lands out of sight behind it; it folds once nobody is working.
 */
export function TeamWork(props: {
  readonly tasks: ReadonlyArray<OpsTask>;
  readonly employees: ReadonlyArray<OpsEmployee>;
  readonly base: string | null;
  /** True while a question waits for the customer: it folds so the question has the room. */
  readonly asking: boolean;
  /** The front desk to ask for a round's verification record. */
  readonly desk: EnvironmentId | null;
}) {
  const gt = useGT();
  const usageLine = useUsageLine();
  const [chosen, setChosen] = useState<boolean | null>(null);
  if (props.tasks.length === 0) return null;
  const { groups, earlier } = progressGroups(props.tasks);
  const open =
    chosen ??
    (!props.asking &&
      groups.some((group) =>
        group.tasks.some((task) => task.state === "working" || task.state === "verifying"),
      ));
  return (
    <View
      style={LIFTED}
      className="mx-4 mt-2 rounded-3xl border border-border-subtle bg-card px-4 py-3.5"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setChosen(!open)}
        className="flex-row items-center gap-2"
      >
        <SymbolView name="person.2" size={15} tintColorClassName="accent-icon-muted" />
        <Text className="flex-1 font-t3-bold text-sm text-foreground">
          <T>What the team is doing</T>
        </Text>
        <SymbolView
          name={open ? "chevron.down" : "chevron.right"}
          size={12}
          tintColorClassName="accent-icon-muted"
        />
      </Pressable>
      <ScrollView style={PANEL} contentContainerClassName="gap-3 pt-3">
        {groups.map((group) => {
          const planUsage = open && group.plan ? usageLine(group.tasks) : null;
          return (
            <View key={group.key} className="gap-3">
              {group.plan ? (
                <View className="gap-0.5 border-t border-border-subtle pt-2.5">
                  <View className="flex-row items-baseline gap-2">
                    <Text
                      className="min-w-0 flex-1 font-t3-medium text-sm text-foreground"
                      numberOfLines={1}
                    >
                      {group.plan.title}
                    </Text>
                    <Text className="text-xs text-foreground-secondary">
                      {gt("{live} of {of} pieces live", {
                        live: group.plan.live,
                        of: group.plan.of,
                      })}
                    </Text>
                  </View>
                  {planUsage ? (
                    <Text className="text-xs text-foreground-secondary">{planUsage}</Text>
                  ) : null}
                </View>
              ) : null}
              {(open ? group.tasks : []).map((task) => {
                const holder = holderOf(task, props.employees);
                const usage = usageLine([task]);
                return (
                  <View key={task.id} className="flex-row items-start gap-2.5">
                    <View className="w-8 items-center pt-0.5">
                      {holder ? (
                        <Companion employee={holder} base={props.base} size={32} />
                      ) : (
                        <StatusDot className="mt-1.5 size-2" tone={taskTone(task)} />
                      )}
                    </View>
                    <View className="min-w-0 flex-1 gap-1">
                      <Text className="text-sm text-foreground" numberOfLines={1}>
                        {task.plan ? `${task.plan.piece}. ${task.title}` : task.title}
                      </Text>
                      <Text
                        className="text-xs text-foreground-secondary"
                        style={{
                          color:
                            standingOf(task) === "asking" ? toneTextColor("waiting") : undefined,
                        }}
                      >
                        {taskLine(task, gt)}
                      </Text>
                      {usage ? (
                        <Text className="text-xs text-foreground-secondary">{usage}</Text>
                      ) : null}
                      <TaskTimeline task={task} desk={props.desk} />
                    </View>
                  </View>
                );
              })}
            </View>
          );
        })}
        {open && earlier > 0 ? (
          <Text className="text-xs text-foreground-secondary">
            {gt("{count, plural, one {# earlier request} other {# earlier requests}}", {
              count: earlier,
            })}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}
