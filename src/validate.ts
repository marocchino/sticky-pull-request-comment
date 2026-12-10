import type {ReportedContentClassifiers} from "@octokit/graphql-schema"

export function validateBody(
  body: string,
  deleteOldComment: boolean,
  hideOldComment: boolean,
): void {
  if (!deleteOldComment && !hideOldComment && !body) {
    throw new Error("Either message or path input is required")
  }
}

export function validateExclusiveModes(
  deleteOldComment: boolean,
  recreate: boolean,
  onlyCreateComment: boolean,
  onlyUpdateComment: boolean,
  hideOldComment: boolean,
  hideAndRecreate: boolean,
): void {
  const exclusiveModes: [string, boolean][] = [
    ["delete", deleteOldComment],
    ["recreate", recreate],
    ["only_create", onlyCreateComment],
    ["only_update", onlyUpdateComment],
    ["hide", hideOldComment],
    ["hide_and_recreate", hideAndRecreate],
  ]
  const enabledModes = exclusiveModes.filter(([, flag]) => flag).map(([name]) => name)
  if (enabledModes.length > 1) {
    const last = enabledModes[enabledModes.length - 1]
    const rest = enabledModes.slice(0, -1)
    const joined =
      enabledModes.length === 2 ? `${rest[0]} and ${last}` : `${rest.join(", ")}, and ${last}`
    throw new Error(`${joined} cannot be set to true simultaneously`)
  }
}

export interface AppendOptions {
  append: boolean
  hideDetails: boolean
  skipUnchanged: boolean
  deleteOldComment: boolean
  recreate: boolean
  onlyCreateComment: boolean
  hideOldComment: boolean
  hideAndRecreate: boolean
}

// `append` only makes sense when an existing comment is updated in place
// (the default mode or only_update). Reject combinations that would
// silently ignore it, and options that depend on it.
export function validateAppend(options: AppendOptions): void {
  if (options.hideDetails && !options.append) {
    throw new Error("hide_details requires append to be set to true")
  }
  if (!options.append) return

  const conflicting: [string, boolean][] = [
    ["recreate", options.recreate],
    ["hide_and_recreate", options.hideAndRecreate],
    ["delete", options.deleteOldComment],
    ["hide", options.hideOldComment],
    ["only_create", options.onlyCreateComment],
    ["skip_unchanged", options.skipUnchanged],
  ]
  for (const [name, enabled] of conflicting) {
    if (enabled) {
      throw new Error(`append and ${name} cannot be set to true simultaneously`)
    }
  }
}

// Typed as a Record so the TypeScript build fails when @octokit/graphql-schema
// adds or removes a classifier, keeping this list in sync with the API.
const HIDE_CLASSIFIERS: Record<ReportedContentClassifiers, true> = {
  ABUSE: true,
  DUPLICATE: true,
  LOW_QUALITY: true,
  OFF_TOPIC: true,
  OUTDATED: true,
  RESOLVED: true,
  SPAM: true,
}

export function validateHideClassify(
  hideClassify: string,
): asserts hideClassify is ReportedContentClassifiers {
  if (!Object.hasOwn(HIDE_CLASSIFIERS, hideClassify)) {
    const allowed = Object.keys(HIDE_CLASSIFIERS).join(", ")
    throw new Error(`hide_classify must be one of ${allowed}, but got "${hideClassify}"`)
  }
}
