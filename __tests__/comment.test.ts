import * as core from "@actions/core"
import {getOctokit} from "@actions/github"
import {beforeEach, describe, expect, it, vi} from "vitest"

import {
  commentsEqual,
  createComment,
  deleteComment,
  findPreviousComment,
  getBodyOf,
  getCommentById,
  minimizeComment,
  updateComment,
} from "../src/comment"

vi.mock("@actions/core", () => ({
  warning: vi.fn(),
}))

const repo = {
  owner: "marocchino",
  repo: "sticky-pull-request-comment",
}
it("findPreviousComment", async () => {
  const authenticatedBotUser = {
    login: "github-actions[bot]",
  }
  const authenticatedUser = {
    login: "github-actions",
  }
  const otherUser = {
    login: "some-user",
  }
  const comment = {
    id: "1",
    author: authenticatedUser,
    isMinimized: false,
    body: "previous message\n<!-- Sticky Pull Request Comment -->",
  }
  const commentWithCustomHeader = {
    id: "2",
    author: authenticatedUser,
    isMinimized: false,
    body: "previous message\n<!-- Sticky Pull Request CommentTypeA -->",
  }
  const headerFirstComment = {
    id: "3",
    author: authenticatedUser,
    isMinimized: false,
    body: "<!-- Sticky Pull Request CommentLegacyComment -->\nheader first message",
  }
  const otherUserComment = {
    id: "4",
    author: otherUser,
    isMinimized: false,
    body: "Fake previous message\n<!-- Sticky Pull Request Comment -->",
  }
  const otherComments = [
    {
      id: "5",
      author: otherUser,
      isMinimized: false,
      body: "lgtm",
    },
    {
      id: "6",
      author: authenticatedUser,
      isMinimized: false,
      body: "previous message\n<!-- Sticky Pull Request CommentTypeB -->",
    },
  ]
  const octokit = getOctokit("github-token")
  vi.spyOn(octokit, "graphql").mockResolvedValue({
    viewer: authenticatedBotUser,
    repository: {
      pullRequest: {
        comments: {
          nodes: [
            commentWithCustomHeader,
            otherUserComment,
            comment,
            headerFirstComment,
            ...otherComments,
          ],
          pageInfo: {
            hasNextPage: false,
            endCursor: "6",
          },
        },
      },
    },
  } as any)

  expect(await findPreviousComment(octokit, repo, 123, "")).toBe(comment)
  expect(await findPreviousComment(octokit, repo, 123, "TypeA")).toBe(commentWithCustomHeader)
  expect(await findPreviousComment(octokit, repo, 123, "LegacyComment")).toBe(headerFirstComment)
  expect(octokit.graphql).toBeCalledWith(expect.any(String), {
    after: null,
    number: 123,
    owner: "marocchino",
    repo: "sticky-pull-request-comment",
  })
})

describe("getCommentById", () => {
  const octokit = getOctokit("github-token")
  const viewer = {login: "github-actions[bot]"}
  const node = {
    id: "IC_target",
    author: {login: "github-actions"},
    isMinimized: true,
    body: "previous message\n<!-- Sticky Pull Request Comment -->",
    pullRequest: {
      number: 123,
      repository: {nameWithOwner: "Marocchino/Sticky-Pull-Request-Comment"},
    },
  }

  beforeEach(() => {
    vi.mocked(core.warning).mockClear()
  })

  it("returns the comment even if it is minimized", async () => {
    vi.spyOn(octokit, "graphql").mockResolvedValue({viewer, node} as any)
    expect(await getCommentById(octokit, repo, 123, "IC_target")).toBe(node)
    expect(octokit.graphql).toBeCalledWith(expect.any(String), {id: "IC_target"})
  })

  it("throws for numeric ids", async () => {
    const spy = vi.spyOn(octokit, "graphql")
    spy.mockClear()
    await expect(getCommentById(octokit, repo, 123, "456")).rejects.toThrow(
      "comment_id must be a GraphQL node ID",
    )
    expect(spy).not.toHaveBeenCalled()
  })

  it("returns undefined when the comment is on another pull request", async () => {
    vi.spyOn(octokit, "graphql").mockResolvedValue({
      viewer,
      node: {...node, pullRequest: {...node.pullRequest, number: 999}},
    } as any)
    expect(await getCommentById(octokit, repo, 123, "IC_target")).toBeUndefined()
    expect(core.warning).toHaveBeenCalled()
  })

  it("returns undefined when the comment is in another repository", async () => {
    vi.spyOn(octokit, "graphql").mockResolvedValue({
      viewer,
      node: {...node, pullRequest: {number: 123, repository: {nameWithOwner: "other/repo"}}},
    } as any)
    expect(await getCommentById(octokit, repo, 123, "IC_target")).toBeUndefined()
  })

  it("returns undefined when the comment is not an issue comment", async () => {
    vi.spyOn(octokit, "graphql").mockResolvedValue({viewer, node: {}} as any)
    expect(await getCommentById(octokit, repo, 123, "PR_xxx")).toBeUndefined()
  })

  it("returns undefined when the comment was written by someone else", async () => {
    vi.spyOn(octokit, "graphql").mockResolvedValue({
      viewer,
      node: {...node, author: {login: "some-user"}},
    } as any)
    expect(await getCommentById(octokit, repo, 123, "IC_target")).toBeUndefined()
  })

  it("returns undefined and warns when the lookup fails", async () => {
    vi.spyOn(octokit, "graphql").mockRejectedValue(new Error("Could not resolve to a node"))
    expect(await getCommentById(octokit, repo, 123, "IC_gone")).toBeUndefined()
    expect(core.warning).toHaveBeenCalledWith(
      "Could not find comment IC_gone: Could not resolve to a node",
    )
  })
})

describe("updateComment", () => {
  const octokit = getOctokit("github-token")

  beforeEach(() => {
    vi.spyOn(octokit, "graphql").mockResolvedValue("")
  })

  it("with comment body", async () => {
    expect(await updateComment(octokit, "456", "hello there", "")).toBeUndefined()
    expect(octokit.graphql).toBeCalledWith(expect.any(String), {
      input: {
        id: "456",
        body: "hello there\n<!-- Sticky Pull Request Comment -->",
      },
    })
    expect(await updateComment(octokit, "456", "hello there", "TypeA")).toBeUndefined()
    expect(octokit.graphql).toBeCalledWith(expect.any(String), {
      input: {
        id: "456",
        body: "hello there\n<!-- Sticky Pull Request CommentTypeA -->",
      },
    })
    expect(
      await updateComment(
        octokit,
        "456",
        "hello there",
        "TypeA",
        "hello there\n<!-- Sticky Pull Request CommentTypeA -->",
      ),
    ).toBeUndefined()
    expect(octokit.graphql).toBeCalledWith(expect.any(String), {
      input: {
        id: "456",
        body: "hello there\nhello there\n<!-- Sticky Pull Request CommentTypeA -->",
      },
    })
  })

  it("without comment body and previous body", async () => {
    expect(await updateComment(octokit, "456", "", "")).toBeUndefined()
    expect(octokit.graphql).not.toBeCalled()
    expect(core.warning).toBeCalledWith("Comment body cannot be blank")
  })
})

describe("createComment", () => {
  const octokit = getOctokit("github-token")

  beforeEach(() => {
    vi.spyOn(octokit.rest.issues, "createComment").mockResolvedValue({
      data: "<return value>",
    } as any)
  })

  it("with comment body or previousBody", async () => {
    expect(await createComment(octokit, repo, 456, "hello there", "")).toEqual({
      data: "<return value>",
    })
    expect(octokit.rest.issues.createComment).toBeCalledWith({
      issue_number: 456,
      owner: "marocchino",
      repo: "sticky-pull-request-comment",
      body: "hello there\n<!-- Sticky Pull Request Comment -->",
    })
    expect(await createComment(octokit, repo, 456, "hello there", "TypeA")).toEqual({
      data: "<return value>",
    })
    expect(octokit.rest.issues.createComment).toBeCalledWith({
      issue_number: 456,
      owner: "marocchino",
      repo: "sticky-pull-request-comment",
      body: "hello there\n<!-- Sticky Pull Request CommentTypeA -->",
    })
  })
  it("without comment body and previousBody", async () => {
    expect(await createComment(octokit, repo, 456, "", "")).toBeUndefined()
    expect(octokit.rest.issues.createComment).not.toBeCalled()
    expect(core.warning).toBeCalledWith("Comment body cannot be blank")
  })
})

it("deleteComment", async () => {
  const octokit = getOctokit("github-token")

  vi.spyOn(octokit, "graphql").mockReturnValue(undefined as any)
  expect(await deleteComment(octokit, "456")).toBeUndefined()
  expect(octokit.graphql).toBeCalledWith(expect.any(String), {
    id: "456",
  })
})

it("minimizeComment", async () => {
  const octokit = getOctokit("github-token")

  vi.spyOn(octokit, "graphql").mockReturnValue(undefined as any)
  expect(await minimizeComment(octokit, "456", "OUTDATED")).toBeUndefined()
  expect(octokit.graphql).toBeCalledWith(expect.any(String), {
    input: {
      subjectId: "456",
      classifier: "OUTDATED",
    },
  })
})

describe("getBodyOf", () => {
  const nullPrevious = {}
  const simplePrevious = {
    body: "hello there\n<!-- Sticky Pull Request CommentTypeA -->",
  }
  const detailsPrevious = {
    body: `
    <details open>
    <summary>title</summary>

    content
    </details>
    <!-- Sticky Pull Request CommentTypeA -->
  `,
  }
  const replaced = `
    <details>
    <summary>title</summary>

    content
    </details>
    <!-- Sticky Pull Request CommentTypeA -->
  `
  it.each`
    append   | hideDetails | previous           | expected
    ${false} | ${false}    | ${detailsPrevious} | ${undefined}
    ${true}  | ${false}    | ${nullPrevious}    | ${undefined}
    ${true}  | ${false}    | ${detailsPrevious} | ${detailsPrevious.body}
    ${true}  | ${true}     | ${nullPrevious}    | ${undefined}
    ${true}  | ${true}     | ${simplePrevious}  | ${simplePrevious.body}
    ${true}  | ${true}     | ${detailsPrevious} | ${replaced}
  `(
    "receive $previous, $append, $hideDetails and returns $expected",
    ({append, hideDetails, previous, expected}) => {
      expect(getBodyOf(previous, append, hideDetails)).toEqual(expected)
    },
  )
})

describe("commentsEqual", () => {
  it.each([
    {
      body: "body",
      previous: "body\n<!-- Sticky Pull Request Commentheader -->",
      header: "header",
      expected: true,
    },
    {
      body: "body",
      previous: "body\n<!-- Sticky Pull Request Comment -->",
      header: "",
      expected: true,
    },
    {
      body: "body",
      previous: "body\n<!-- Sticky Pull Request Commenta different header -->",
      header: "header",
      expected: false,
    },
    {body: "body", previous: "body", header: "header", expected: false},
    {body: "body", previous: "", header: "header", expected: false},
    {body: "", previous: "body", header: "header", expected: false},
  ])("commentsEqual(%s, %s, %s)", ({body, previous, header, expected}) => {
    expect(commentsEqual(body, previous, header)).toEqual(expected)
  })
})
