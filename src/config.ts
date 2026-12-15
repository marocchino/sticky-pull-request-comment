import {lstatSync, readdirSync, readFileSync, realpathSync, type Stats, statSync} from "node:fs"
import {dirname, join, resolve, sep} from "node:path"
import * as core from "@actions/core"
import {context} from "@actions/github"
import {minimatch} from "minimatch"

export interface Config {
  pullRequestNumber: number
  repo: {owner: string; repo: string}
  header: string
  commentId: string
  append: boolean
  hideDetails: boolean
  recreate: boolean
  hideAndRecreate: boolean
  hideClassify: string
  deleteOldComment: boolean
  onlyCreateComment: boolean
  onlyUpdateComment: boolean
  skipUnchanged: boolean
  hideOldComment: boolean
  githubToken: string
  ignoreEmpty: boolean
}

// Reads the action inputs when called (not at import time), so input errors
// are reported by run() and tests don't need to reload the module.
export function getConfig(): Config {
  return {
    pullRequestNumber:
      +core.getInput("number_force", {required: false}) ||
      context?.payload?.pull_request?.number ||
      +core.getInput("number", {required: false}),
    repo: {
      owner: core.getInput("owner", {required: false}) || context.repo.owner,
      repo: core.getInput("repo", {required: false}) || context.repo.repo,
    },
    header: core.getInput("header", {required: false}),
    commentId: core.getInput("comment_id", {required: false}),
    append: core.getBooleanInput("append", {required: true}),
    hideDetails: core.getBooleanInput("hide_details", {required: true}),
    recreate: core.getBooleanInput("recreate", {required: true}),
    hideAndRecreate: core.getBooleanInput("hide_and_recreate", {required: true}),
    hideClassify: core.getInput("hide_classify", {required: true}),
    deleteOldComment: core.getBooleanInput("delete", {required: true}),
    onlyCreateComment: core.getBooleanInput("only_create", {required: true}),
    onlyUpdateComment: core.getBooleanInput("only_update", {required: true}),
    skipUnchanged: core.getBooleanInput("skip_unchanged", {required: true}),
    hideOldComment: core.getBooleanInput("hide", {required: true}),
    githubToken: core.getInput("GITHUB_TOKEN", {required: true}),
    ignoreEmpty: core.getBooleanInput("ignore_empty", {required: true}),
  }
}

// Node's glob() does not descend into symlinked directories, so walk the tree
// ourselves to honor follow_symbolic_links, then match with minimatch (dot: true, as @actions/glob did).
const toPosix = (path: string) => path.split(sep).join("/")

function staticBase(pattern: string): string {
  const segments = pattern.split("/")
  const index = segments.findIndex(segment => /[*?[\]{}()!+@]/.test(segment))
  return resolve(
    index === -1
      ? pattern
      : segments.slice(0, index).join("/") || (pattern.startsWith("/") ? "/" : "."),
  )
}

function absolutePattern(line: string): string {
  return toPosix(resolve(line))
}

function walk(path: string, followSymbolicLinks: boolean, visited: Set<string>): string[] {
  let stat: Stats
  try {
    if (!followSymbolicLinks && lstatSync(path).isSymbolicLink()) return []
    stat = statSync(path)
  } catch (error) {
    // Broken symlinks and files removed mid-walk are skipped; other errors (e.g. EACCES) surface
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return []
    throw error
  }
  if (!stat.isDirectory()) return [path]
  const real = realpathSync(path)
  if (visited.has(real)) return []
  visited.add(real)
  return readdirSync(path).flatMap(name => walk(join(path, name), followSymbolicLinks, visited))
}

// Lines starting with `!` exclude matches and lines starting with `#` are comments.
// A pattern matching a directory includes the files inside it, like @actions/glob.
function findFiles(patterns: string[], followSymbolicLinks: boolean): string[] {
  const lines = patterns.map(line => line.trim()).filter(line => line && !line.startsWith("#"))
  const includes = lines.filter(line => !line.startsWith("!"))
  const excludes = lines
    .filter(line => line.startsWith("!"))
    .map(line => absolutePattern(line.slice(1)))

  const matches = (path: string, pattern: string) => {
    for (let current = path; ; current = dirname(current)) {
      if (minimatch(toPosix(current), pattern, {dot: true, windowsPathsNoEscape: true})) return true
      if (current === dirname(current)) return false
    }
  }

  const found = new Set<string>()
  for (const line of includes) {
    const pattern = absolutePattern(line)
    for (const path of walk(staticBase(line), followSymbolicLinks, new Set())) {
      if (matches(path, pattern)) found.add(path)
    }
  }
  return [...found].filter(path => !excludes.some(pattern => matches(path, pattern))).sort()
}

export async function getBody(): Promise<string> {
  const pathInput = core.getMultilineInput("path", {required: false})
  const followSymbolicLinks = core.getBooleanInput("follow_symbolic_links", {
    required: true,
  })
  const messageInput = core.getInput("message", {required: false})

  if (pathInput && pathInput.length > 0) {
    // Errors (e.g. an invalid glob or an unreadable file) propagate to run(),
    // which reports them once via core.setFailed.
    const files = findFiles(pathInput, followSymbolicLinks)
    if (files.length === 0) {
      core.warning(`No files matched path: ${pathInput.join(", ")}`)
    }
    const fileContent = files.map(path => readFileSync(path, "utf-8")).join("\n")
    if (messageInput) {
      if (!messageInput.includes("{{{content}}}")) {
        core.warning(
          "message does not contain the {{{content}}} placeholder, so the content of path is ignored",
        )
      }
      // Use a replacer function so `$&`, `$$`, etc. in file content are inserted literally
      return messageInput.replace("{{{content}}}", () => fileContent)
    }
    return fileContent
  }
  return messageInput
}
