import * as core from "@actions/core"
import * as github from "@actions/github"
import {
  commentsEqual,
  createComment,
  deleteComment,
  findPreviousComment,
  getBodyOf,
  getCommentById,
  minimizeComment,
  updateComment,
} from "./comment"
import {getBody, getConfig} from "./config"
import {
  validateAppend,
  validateBody,
  validateExclusiveModes,
  validateHideClassify,
} from "./validate"

async function run(): Promise<undefined> {
  try {
    const {
      append,
      commentId,
      deleteOldComment,
      githubToken,
      header,
      hideAndRecreate,
      hideClassify,
      hideDetails,
      hideOldComment,
      ignoreEmpty,
      onlyCreateComment,
      onlyUpdateComment,
      pullRequestNumber,
      recreate,
      repo,
      skipUnchanged,
    } = getConfig()

    if (Number.isNaN(pullRequestNumber) || pullRequestNumber < 1) {
      core.info("no pull request numbers given: skip step")
      return
    }

    validateExclusiveModes(
      deleteOldComment,
      recreate,
      onlyCreateComment,
      onlyUpdateComment,
      hideOldComment,
      hideAndRecreate,
    )
    validateAppend({
      append,
      hideDetails,
      skipUnchanged,
      deleteOldComment,
      recreate,
      onlyCreateComment,
      hideOldComment,
      hideAndRecreate,
    })
    validateHideClassify(hideClassify)

    const body = await getBody()

    // delete and hide don't use the body, so ignore_empty must not skip them
    if (!body && ignoreEmpty && !deleteOldComment && !hideOldComment) {
      core.info("no body given: skip step by ignoreEmpty")
      return
    }

    validateBody(body, deleteOldComment, hideOldComment)

    const octokit = github.getOctokit(githubToken)
    const previous =
      (commentId && (await getCommentById(octokit, repo, pullRequestNumber, commentId))) ||
      (await findPreviousComment(octokit, repo, pullRequestNumber, header))

    core.setOutput("previous_comment_id", previous?.id)
    core.setOutput("previous_comment_node_id", previous?.id)

    if (!previous) {
      if (onlyUpdateComment || hideOldComment || deleteOldComment) {
        return
      }
      const created = await createComment(octokit, repo, pullRequestNumber, body, header)
      core.setOutput("created_comment_id", created?.data.id)
      core.setOutput("created_comment_node_id", created?.data.node_id)
      return
    }

    if (onlyCreateComment) {
      // don't comment anything, user specified only_create and there is an
      // existing comment, so this is probably a placeholder / introduction one.
      return
    }

    if (hideOldComment) {
      await minimizeComment(octokit, previous.id, hideClassify)
      return
    }

    if (deleteOldComment) {
      await deleteComment(octokit, previous.id)
      return
    }

    if (skipUnchanged && commentsEqual(body, previous.body || "", header)) {
      // don't recreate or update if the message is unchanged
      return
    }

    if (recreate) {
      await deleteComment(octokit, previous.id)
      const created = await createComment(octokit, repo, pullRequestNumber, body, header)
      core.setOutput("created_comment_id", created?.data.id)
      core.setOutput("created_comment_node_id", created?.data.node_id)
      return
    }

    if (hideAndRecreate) {
      await minimizeComment(octokit, previous.id, hideClassify)
      const created = await createComment(octokit, repo, pullRequestNumber, body, header)
      core.setOutput("created_comment_id", created?.data.id)
      core.setOutput("created_comment_node_id", created?.data.node_id)
      return
    }

    const previousBody = getBodyOf({body: previous.body || ""}, append, hideDetails)
    await updateComment(octokit, previous.id, body, header, previousBody)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const status =
      typeof error === "object" && error !== null && "status" in error
        ? ` (HTTP ${String(error.status)})`
        : ""
    core.setFailed(message || `GitHub API request failed${status}`)
  }
}

run()
