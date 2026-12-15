import {lstatSync, readFileSync, statSync} from "node:fs"
import {glob} from "node:fs/promises"
import {matchesGlob, resolve} from "node:path"
import * as core from "@actions/core"
import {context} from "@actions/github"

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

// Lines starting with `!` exclude matches and lines starting with `#` are comments.
async function findFiles(patterns: string[], followSymbolicLinks: boolean): Promise<string[]> {
  const lines = patterns.map(line => line.trim()).filter(line => line && !line.startsWith("#"))
  const includes = lines.filter(line => !line.startsWith("!"))
  const excludes = lines.filter(line => line.startsWith("!")).map(line => resolve(line.slice(1)))
  const found = new Set<string>()

  const add = (path: string) => {
    if (!followSymbolicLinks && lstatSync(path).isSymbolicLink()) return
    if (!statSync(path).isDirectory()) found.add(path)
  }
  for await (const match of glob(includes)) {
    const path = resolve(match)
    if (statSync(path).isDirectory()) {
      // Like @actions/glob, a matched directory contributes the files inside it
      for await (const inner of glob("**", {cwd: path})) add(resolve(path, inner))
    } else {
      add(path)
    }
  }
  return [...found].filter(path => !excludes.some(pattern => matchesGlob(path, pattern))).sort()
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
    const files = await findFiles(pathInput, followSymbolicLinks)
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
