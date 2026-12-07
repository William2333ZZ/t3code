import {
  customerDocPaths,
  docTitle,
  docTree,
  isDocImage,
  isDocPage,
  type DocNode,
} from "@t3tools/client-runtime/supersteward/customerDocs";
import type { OpsConnection } from "@t3tools/client-runtime/supersteward/teamOverview";
import type { EnvironmentId } from "@t3tools/contracts";
import { Image } from "expo-image";
import { T, useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { WebView } from "react-native-webview";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { SelectableMarkdownText } from "../../native/SelectableMarkdownText";
import { useMarkdownPreviewStyles } from "../files/FileMarkdownPreview";
import { StatusDot } from "./statusDot";
import { readTeamDoc, type TeamDoc } from "./teamSource";

function connectionState(connection: OpsConnection, gt: ReturnType<typeof useGT>) {
  if (!connection.has_key) return { line: gt("Needs a key"), tone: "waiting" as const };
  switch (connection.status) {
    case "ok":
      return { line: gt("Connected"), tone: "live" as const };
    case "refused":
      return { line: gt("The key was refused"), tone: "problem" as const };
    case "unreachable":
      return { line: gt("Can't be reached"), tone: "problem" as const };
    default:
      return { line: gt("Key saved"), tone: "idle" as const };
  }
}

function Connections(props: {
  readonly connections: ReadonlyArray<OpsConnection>;
  readonly onKey: (name: string) => void;
}) {
  const gt = useGT();
  if (props.connections.length === 0) return null;
  return (
    <View className="gap-2">
      <Text className="px-1 font-t3-bold text-sm text-foreground-secondary">
        <T>Outside systems</T>
      </Text>
      {props.connections.map((connection) => {
        const state = connectionState(connection, gt);
        return (
          <View
            key={connection.name}
            className="flex-row items-center gap-3 rounded-2xl bg-card px-4 py-3"
          >
            <StatusDot tone={state.tone} />
            <View className="min-w-0 flex-1">
              <Text className="font-t3-medium text-base text-foreground">{connection.name}</Text>
              <Text className="text-xs text-foreground-secondary" numberOfLines={1}>
                {connection.host} · {state.line}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => props.onKey(connection.name)}
              className="rounded-full border border-border px-3 py-1.5"
            >
              <Text className="text-sm text-foreground">
                {connection.has_key ? gt("Change key") : gt("Enter key")}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

function TreeRows(props: {
  readonly nodes: ReadonlyArray<DocNode>;
  readonly depth: number;
  readonly onOpen: (path: string) => void;
}) {
  return props.nodes.map((node) =>
    node.kind === "folder" ? (
      <View key={node.path}>
        <View
          className="flex-row items-center gap-2 py-2"
          style={{ paddingLeft: 16 + props.depth * 16 }}
        >
          <SymbolView name="folder" size={16} tintColorClassName="accent-icon-muted" />
          <Text className="text-base text-foreground-secondary">{node.name}</Text>
        </View>
        <TreeRows nodes={node.children} depth={props.depth + 1} onOpen={props.onOpen} />
      </View>
    ) : (
      <Pressable
        key={node.path}
        accessibilityRole="button"
        onPress={() => props.onOpen(node.path)}
        className="flex-row items-center gap-2 py-2.5 active:opacity-60"
        style={{ paddingLeft: 16 + props.depth * 16 }}
      >
        <SymbolView name="doc.text" size={16} tintColorClassName="accent-icon" />
        <Text className="flex-1 text-base text-foreground" numberOfLines={1}>
          {node.name}
        </Text>
      </Pressable>
    ),
  );
}

/** One document of a team project, as it is on its main branch. */
export function CustomerDocPage(props: {
  readonly desk: EnvironmentId;
  readonly project: string;
  readonly path: string;
  readonly onLink: (href: string) => void;
}) {
  const styles = useMarkdownPreviewStyles();
  const { desk, project, path } = props;
  const key = `${desk}\0${project}\0${path}`;
  const [read, setRead] = useState<{ readonly key: string; readonly doc: TeamDoc | null } | null>(
    null,
  );
  const doc = read?.key === key ? read.doc : "loading";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the document from the front desk when another one is opened
  useEffect(() => {
    let current = true;
    void readTeamDoc(desk, project, path).then((next) => {
      if (current) setRead({ key: `${desk}\0${project}\0${path}`, doc: next });
    });
    return () => {
      current = false;
    };
  }, [desk, project, path]);
  if (doc !== "loading" && doc?.kind === "text" && isDocPage(path)) {
    // A web page is drawn as the page, with no address of ours for its scripts to reach.
    return (
      <WebView
        className="flex-1"
        originWhitelist={["about:*"]}
        source={{ html: doc.text, baseUrl: "about:blank" }}
        onShouldStartLoadWithRequest={(request) => {
          if (request.url.startsWith("about:")) return true;
          props.onLink(request.url);
          return false;
        }}
      />
    );
  }
  return (
    <ScrollView className="flex-1" contentContainerClassName="gap-3 px-5 pt-3 pb-10">
      <Text className="text-xs text-foreground-tertiary">{path.split("/").join(" / ")}</Text>
      {doc === "loading" ? (
        <ActivityIndicator />
      ) : doc === null ? (
        <Text className="text-foreground-secondary">
          <T>The documents can't be read right now.</T>
        </Text>
      ) : doc.kind === "image" || isDocImage(path) ? (
        doc.kind === "image" ? (
          <Image
            source={{ uri: doc.uri }}
            contentFit="contain"
            style={{ width: "100%", aspectRatio: 4 / 3 }}
            accessibilityLabel={docTitle(path)}
          />
        ) : null
      ) : (
        <SelectableMarkdownText
          markdown={doc.text}
          textStyle={styles.nativeTextStyle}
          onLinkPress={props.onLink}
        />
      )}
    </ScrollView>
  );
}

/** A team project's documents as a file tree, and the outside systems it calls. */
export function CustomerDocs(props: {
  readonly desk: EnvironmentId | null;
  readonly project: string | null;
  readonly paths: ReadonlyArray<string>;
  readonly connections: ReadonlyArray<OpsConnection>;
  readonly onOpen: (path: string) => void;
  readonly onKey: (name: string) => void;
}) {
  const shown = customerDocPaths(props.paths);
  return (
    <ScrollView className="flex-1" contentContainerClassName="gap-4 px-4 pt-3 pb-10">
      <Connections connections={props.connections} onKey={props.onKey} />
      {props.desk === null || props.project === null || shown.length === 0 ? (
        <View className="rounded-2xl border border-dashed border-border px-4 py-6">
          <Text className="text-center text-foreground-secondary">
            <T>This project has no documents in its docs folder yet.</T>
          </Text>
        </View>
      ) : (
        <View className="rounded-2xl bg-card py-1.5">
          <TreeRows nodes={docTree(shown)} depth={0} onOpen={props.onOpen} />
        </View>
      )}
    </ScrollView>
  );
}
