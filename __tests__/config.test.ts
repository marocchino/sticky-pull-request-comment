import {mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {afterEach, describe, expect, test, vi} from "vitest"

vi.mock("@actions/core", () => ({
  getInput: vi.fn().mockReturnValue(""),
  getBooleanInput: vi.fn().mockReturnValue(false),
  getMultilineInput: vi.fn().mockReturnValue([]),
  setFailed: vi.fn(),
  warning: vi.fn(),
}))

const mockContext = vi.hoisted(() => ({
  repo: {owner: "marocchino", repo: "sticky-pull-request-comment"},
  payload: {} as Record<string, unknown>,
}))

vi.mock("@actions/github", () => ({
  context: mockContext,
}))

afterEach(() => {
  mockContext.payload = {}
  mockContext.repo = {owner: "marocchino", repo: "sticky-pull-request-comment"}
})

async function loadConfig(setup?: (mocks: {core: typeof import("@actions/core")}) => void) {
  const core = await import("@actions/core")
  // Reset core back to default values before each test.
  vi.mocked(core.getInput).mockReturnValue("")
  vi.mocked(core.getBooleanInput).mockReturnValue(false)
  vi.mocked(core.getMultilineInput).mockReturnValue([])
  setup?.({core})
  const {getBody, getConfig} = await import("../src/config")
  return {config: {...getConfig(), getBody}, core}
}

test("getConfig reads inputs when called, not when the module is imported", async () => {
  const core = await import("@actions/core")
  const {getConfig} = await import("../src/config")
  vi.mocked(core.getInput).mockImplementation(name => (name === "header" ? "first" : ""))
  expect(getConfig().header).toBe("first")
  vi.mocked(core.getInput).mockImplementation(name => (name === "header" ? "second" : ""))
  expect(getConfig().header).toBe("second")
})

describe("pullRequestNumber", () => {
  test("number_force takes highest priority", async () => {
    mockContext.payload = {pull_request: {number: 789}}
    const {config} = await loadConfig(({core}) => {
      vi.mocked(core.getInput).mockImplementation(name => {
        if (name === "number_force") return "456"
        if (name === "number") return "123"
        return ""
      })
    })
    expect(config.pullRequestNumber).toBe(456)
  })

  test("falls back to context.payload.pull_request.number", async () => {
    mockContext.payload = {pull_request: {number: 789}}
    const {config} = await loadConfig()
    expect(config.pullRequestNumber).toBe(789)
  })

  test("falls back to number input", async () => {
    const {config} = await loadConfig(({core}) => {
      vi.mocked(core.getInput).mockImplementation(name => (name === "number" ? "123" : ""))
    })
    expect(config.pullRequestNumber).toBe(123)
  })
})

describe("repo", () => {
  test("defaults to context.repo", async () => {
    const {config} = await loadConfig()
    expect(config.repo).toEqual({owner: "marocchino", repo: "sticky-pull-request-comment"})
  })

  test("uses owner and repo inputs when provided", async () => {
    const {config} = await loadConfig(({core}) => {
      vi.mocked(core.getInput).mockImplementation(name => {
        if (name === "owner") return "jin"
        if (name === "repo") return "other"
        return ""
      })
    })
    expect(config.repo).toEqual({owner: "jin", repo: "other"})
  })
})

test("header", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getInput).mockImplementation(name => (name === "header" ? "my-header" : ""))
  })
  expect(config.header).toBe("my-header")
})

test("append", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getBooleanInput).mockImplementation(name => name === "append")
  })
  expect(config.append).toBe(true)
})

test("recreate", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getBooleanInput).mockImplementation(name => name === "recreate")
  })
  expect(config.recreate).toBe(true)
})

test("deleteOldComment", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getBooleanInput).mockImplementation(name => name === "delete")
  })
  expect(config.deleteOldComment).toBe(true)
})

test("hideOldComment", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getBooleanInput).mockImplementation(name => name === "hide")
  })
  expect(config.hideOldComment).toBe(true)
})

test("hideAndRecreate", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getBooleanInput).mockImplementation(name => name === "hide_and_recreate")
  })
  expect(config.hideAndRecreate).toBe(true)
})

test("hideClassify", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getInput).mockImplementation(name =>
      name === "hide_classify" ? "OFF_TOPIC" : "",
    )
  })
  expect(config.hideClassify).toBe("OFF_TOPIC")
})

test("hideDetails", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getBooleanInput).mockImplementation(name => name === "hide_details")
  })
  expect(config.hideDetails).toBe(true)
})

test("ignoreEmpty", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getBooleanInput).mockImplementation(name => name === "ignore_empty")
  })
  expect(config.ignoreEmpty).toBe(true)
})

test("skipUnchanged", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getBooleanInput).mockImplementation(name => name === "skip_unchanged")
  })
  expect(config.skipUnchanged).toBe(true)
})

test("githubToken", async () => {
  const {config} = await loadConfig(({core}) => {
    vi.mocked(core.getInput).mockImplementation(name => (name === "GITHUB_TOKEN" ? "my-token" : ""))
  })
  expect(config.githubToken).toBe("my-token")
})

describe("getBody", () => {
  test("returns message when no path is provided", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getInput).mockImplementation(name => (name === "message" ? "hello there" : ""))
    expect(await config.getBody()).toBe("hello there")
  })

  test("returns file content when path exists", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getMultilineInput).mockReturnValue(["__tests__/assets/result"])
    expect(await config.getBody()).toBe("hi there\n")
  })

  test("glob matches multiple files", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getMultilineInput).mockReturnValue(["__tests__/assets/result*"])
    expect(await config.getBody()).toBe("hi there\n\nhey there\n")
  })

  test("returns empty string when path matches no files", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getMultilineInput).mockReturnValue(["__tests__/assets/not_exists"])
    expect(await config.getBody()).toBe("")
    expect(core.warning).toHaveBeenCalledWith("No files matched path: __tests__/assets/not_exists")
  })

  test("expands a matched directory to the files inside it", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getMultilineInput).mockReturnValue(["__tests__/assets"])
    expect(await config.getBody()).toContain("hey there")
  })

  describe("symlinked directories", () => {
    async function getBodyWithLinkedDir(follow: boolean) {
      const dir = mkdtempSync(join(tmpdir(), "sticky-"))
      try {
        mkdirSync(join(dir, "real"))
        mkdirSync(join(dir, "docs"))
        writeFileSync(join(dir, "real", "inner.md"), "inner")
        writeFileSync(join(dir, "docs", "own.md"), "own")
        symlinkSync(join(dir, "real"), join(dir, "docs", "linked"))
        const {config, core} = await loadConfig()
        vi.mocked(core.getMultilineInput).mockReturnValue([join(dir, "docs", "**", "*.md")])
        vi.mocked(core.getBooleanInput).mockImplementation(
          name => name === "follow_symbolic_links" && follow,
        )
        return await config.getBody()
      } finally {
        rmSync(dir, {recursive: true, force: true})
      }
    }

    test("descends into them when follow_symbolic_links is true", async () => {
      expect(await getBodyWithLinkedDir(true)).toBe("inner\nown")
    })

    test("does not descend into them when follow_symbolic_links is false", async () => {
      expect(await getBodyWithLinkedDir(false)).toBe("own")
    })
  })

  describe("follow_symbolic_links", () => {
    async function getBodyWithLink(follow: boolean) {
      const dir = mkdtempSync(join(tmpdir(), "sticky-"))
      try {
        mkdirSync(join(dir, "src"))
        writeFileSync(join(dir, "src", "real.md"), "real")
        writeFileSync(join(dir, "src", "target.md"), "linked")
        symlinkSync(join(dir, "src", "target.md"), join(dir, "link.md"))
        writeFileSync(join(dir, "plain.md"), "plain")
        const {config, core} = await loadConfig()
        vi.mocked(core.getMultilineInput).mockReturnValue([join(dir, "*.md")])
        vi.mocked(core.getBooleanInput).mockImplementation(
          name => name === "follow_symbolic_links" && follow,
        )
        return await config.getBody()
      } finally {
        rmSync(dir, {recursive: true, force: true})
      }
    }

    test("includes symlinked files when true", async () => {
      expect(await getBodyWithLink(true)).toBe("linked\nplain")
    })

    test("skips symlinked files when false", async () => {
      expect(await getBodyWithLink(false)).toBe("plain")
    })
  })

  test("matches dot files and dot directories", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sticky-"))
    try {
      mkdirSync(join(dir, ".hidden"))
      writeFileSync(join(dir, ".hidden", "a.md"), "in dot dir")
      writeFileSync(join(dir, ".b.md"), "dot file")
      const {config, core} = await loadConfig()
      vi.mocked(core.getMultilineInput).mockReturnValue([join(dir, "**", "*.md")])
      expect(await config.getBody()).toBe("dot file\nin dot dir")
    } finally {
      rmSync(dir, {recursive: true, force: true})
    }
  })

  test("supports exclude patterns", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getMultilineInput).mockReturnValue([
      "__tests__/assets/*",
      "!__tests__/assets/result2",
      "!__tests__/assets/dollar",
    ])
    expect(await config.getBody()).toBe("hi there\n")
  })

  test("embeds file content in message when {{{content}}} placeholder is used", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getMultilineInput).mockReturnValue(["__tests__/assets/result"])
    vi.mocked(core.getInput).mockImplementation(name => {
      if (name === "message") return "```\n{{{content}}}\n```"
      return ""
    })
    expect(await config.getBody()).toBe("```\nhi there\n\n```")
  })

  test("replaces {{{content}}} in message with file content", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getMultilineInput).mockReturnValue(["__tests__/assets/result"])
    vi.mocked(core.getInput).mockImplementation(name => {
      if (name === "message") return "{{{content}}}\n---\n{{{content}}}"
      return ""
    })
    expect(await config.getBody()).toBe("hi there\n\n---\n{{{content}}}")
  })

  test("inserts file content literally even when it contains $ replacement patterns", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getMultilineInput).mockReturnValue(["__tests__/assets/dollar"])
    vi.mocked(core.getInput).mockImplementation(name => {
      if (name === "message") return "A {{{content}}} B"
      return ""
    })
    expect(await config.getBody()).toBe("A cost: $& and $$5 and $`\n B")
  })

  test("uses message as body when path is provided but message has no {{{content}}} placeholder", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getMultilineInput).mockReturnValue(["__tests__/assets/result"])
    vi.mocked(core.getInput).mockImplementation(name => {
      if (name === "message") return "no placeholder here"
      return ""
    })
    expect(await config.getBody()).toBe("no placeholder here")
    expect(core.warning).toHaveBeenCalledWith(
      "message does not contain the {{{content}}} placeholder, so the content of path is ignored",
    )
  })

  test("embeds multiple files content in message when {{{content}}} placeholder is used", async () => {
    const {config, core} = await loadConfig()
    vi.mocked(core.getMultilineInput).mockReturnValue(["__tests__/assets/result*"])
    vi.mocked(core.getInput).mockImplementation(name => {
      if (name === "message") return "```\n{{{content}}}\n```"
      return ""
    })
    expect(await config.getBody()).toBe("```\nhi there\n\nhey there\n\n```")
  })
})
