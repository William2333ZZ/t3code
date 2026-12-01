import { deriveThreadTitleSeed } from "@t3tools/client-runtime/operations";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  DEFAULT_PROVIDER_INTERACTION_MODE,
  DEFAULT_RUNTIME_MODE,
  type EnvironmentId,
  MessageId,
  type ModelSelection,
  type ProjectId,
  type ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { resolveNewThreadModelSelection } from "@t3tools/shared/usageLimits";
import { useGT } from "gt-react-native";
import { useState } from "react";

import {
  buildModelOptions,
  resolveDefaultableModelSelection,
  resolveNewTaskModelSelection,
} from "../../lib/modelOptions";
import { uuidv4 } from "../../lib/uuid";
import { appAtomRegistry } from "../../state/atom-registry";
import { waitForProject } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { waitForThreadShell } from "../threads/threadForkNavigation";

const PROJECT_NAME_MAX_LENGTH = 40;

function projectNameFromPrompt(prompt: string): string {
  return [...prompt.split("\n", 1)[0]!.trim()].slice(0, PROJECT_NAME_MAX_LENGTH).join("");
}

function readServerConfig(environmentId: EnvironmentId) {
  return appAtomRegistry.get(serverEnvironment.configValueAtom(environmentId));
}

/** The model a new thread starts with on the desk; a new project has no settings yet. */
function defaultModelSelection(environmentId: EnvironmentId): ModelSelection | null {
  const config = readServerConfig(environmentId);
  if (config === null) return null;
  // The desk's own default, else the model its providers mark as the default, as a new task picks it.
  const fallback = config.settings.defaultModelSelection ?? null;
  return resolveNewThreadModelSelection({
    defaultSelection: resolveNewTaskModelSelection({
      draftSelection: null,
      projectDefaultSelection: resolveDefaultableModelSelection(config, fallback, null),
      stickySelection: null,
      modelOptions: buildModelOptions(config, fallback, undefined, null),
    }),
    fallbackSelection: config.settings.fallbackModelSelection ?? null,
    providers: config.providers,
    settings: config.settings,
    projectId: null,
    now: Date.now(),
  }).selection;
}

/**
 * Starts a project from one sentence at the front desk, as the desktop does: a new project, its
 * first thread and turn. Resolves to the new conversation once the app lists it.
 */
export function useCustomerStart(desk: EnvironmentId | null) {
  const gt = useGT();
  const createProject = useAtomCommand(projectEnvironment.createNew, { reportFailure: false });
  const startTurn = useAtomCommand(threadEnvironment.startTurn, { reportFailure: false });
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (environmentId: EnvironmentId, prompt: string) => {
    const failed = gt("That didn't start. Please try again.");
    const modelSelection = defaultModelSelection(environmentId);
    if (modelSelection === null) {
      setError(gt("The assistant isn't ready yet. Please ask your administrator."));
      return null;
    }
    const created = await createProject({
      environmentId,
      input: { name: projectNameFromPrompt(prompt) },
    });
    if (created._tag === "Failure") {
      setError(failed);
      return null;
    }
    const project = await waitForProject({ environmentId, projectId: created.value.projectId });
    if (project === null) {
      setError(failed);
      return null;
    }
    const settings = readServerConfig(environmentId)?.settings;
    const runtimeMode =
      (settings ? resolveProjectSettings(settings, project.id, project).settings : null)
        ?.defaultRuntimeMode ?? DEFAULT_RUNTIME_MODE;
    const threadId = ThreadId.make(uuidv4());
    const title = deriveThreadTitleSeed({ text: prompt, attachments: [] });
    const createdAt = new Date().toISOString();
    const started = await startTurn({
      environmentId,
      input: {
        threadId,
        message: {
          messageId: MessageId.make(uuidv4()),
          role: "user",
          text: prompt,
          attachments: [],
        },
        modelSelection,
        titleSeed: title,
        runtimeMode,
        interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
        bootstrap: {
          createThread: {
            projectId: project.id,
            title,
            modelSelection,
            runtimeMode,
            interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
            branch: null,
            worktreePath: null,
            createdAt,
          },
        },
        createdAt,
      },
    });
    if (started._tag === "Failure") {
      setError(failed);
      return null;
    }
    const threadRef = scopeThreadRef(environmentId, threadId);
    await waitForThreadShell(threadRef);
    return { threadRef, projectId: project.id };
  };

  const start = (
    prompt: string,
  ): Promise<{ threadRef: ScopedThreadRef; projectId: ProjectId } | null> => {
    const text = prompt.trim();
    if (text.length === 0 || starting) return Promise.resolve(null);
    if (desk === null) {
      setError(gt("You're not connected to your team yet."));
      return Promise.resolve(null);
    }
    setStarting(true);
    setError(null);
    return run(desk, text)
      .catch(() => {
        setError(gt("That didn't start. Please try again."));
        return null;
      })
      .finally(() => setStarting(false));
  };

  return { start, starting, error };
}
