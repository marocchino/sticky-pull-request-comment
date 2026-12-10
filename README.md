# Sticky Pull Request Comment

Create a comment on a pull request, if it exists update that comment.
This library runs with GitHub Actions. If you feel that the example grammar below is not friendly enough, we recommend reading [this page](https://docs.github.com/en/actions) first.

## Usage

### Basic

You need to add permissions for this tool.

```yaml
permissions:
  pull-requests: write
```

```yaml
uses: marocchino/sticky-pull-request-comment@v4
with:
  message: |
    Release ${{ github.sha }} to <https://pr-${{ github.event.number }}.example.com>
```

### Keep more than one comment

In some cases, different actions may require different comments. The header allows you to maintain comments independently.

````yaml
release:
  ...
  - uses: marocchino/sticky-pull-request-comment@v4
    with:
      header: release
      message: |
        Release ${{ github.sha }} to <https://pr-${{ github.event.number }}.example.com>

test:
  ...
  - name: Run Test
    run: |
      EOF=$(dd if=/dev/urandom bs=15 count=1 status=none | base64)
      {
        echo "TEST_RESULT<<$EOF"
        rake test
        echo "$EOF"
      } >> "$GITHUB_ENV"
  - uses: marocchino/sticky-pull-request-comment@v4
    with:
      header: test
      message: |
        ```
        ${{ env.TEST_RESULT }}
        ```
````

### Append after comment every time it runs

````yaml
test:
  ...
  - name: Run Test
    run: |
      EOF=$(dd if=/dev/urandom bs=15 count=1 status=none | base64)
      {
        echo "TEST_RESULT<<$EOF"
        rake test
        echo "$EOF"
      } >> "$GITHUB_ENV"
  - uses: marocchino/sticky-pull-request-comment@v4
    with:
      append: true
      message: |
        Test with ${{ github.sha }}.
        ```
        ${{ env.TEST_RESULT }}
        ```
````

### Comment from push

If for some reason, triggering on pr is not possible, you can use push.

```yaml
- uses: jwalton/gh-find-current-pr@v1
  id: finder
- uses: marocchino/sticky-pull-request-comment@v4
  with:
    number: ${{ steps.finder.outputs.pr }}
    message: |
      Test ${{ github.sha }} ended successfully.
      This message is from a push.
```

### Override pull request number

Use `number_force` to comment on a different pull request than the one that triggered the event.

```yaml
- uses: marocchino/sticky-pull-request-comment@v4
  with:
    number_force: 123
    message: |
      This comment will be posted to PR #123,
      regardless of which PR triggered this workflow.
```

### Read comment from a file

```yaml
uses: marocchino/sticky-pull-request-comment@v4
with:
  path: path-to-comment-contents.txt
```

### Embed file content inside a message template

Use `{{{content}}}` as a placeholder in the `message` to insert file content at that position.

````yaml
- name: Run Test
  run: rake test > result.txt
- uses: marocchino/sticky-pull-request-comment@v4
  with:
    path: result.txt
    message: |
      ```
      {{{content}}}
      ```
````

### Delete the previous comment and add a comment at the end

```yaml
uses: marocchino/sticky-pull-request-comment@v4
with:
  recreate: true
  message: |
    Release ${{ github.sha }} to <https://pr-${{ github.event.number }}.example.com>
```

### Delete previous comment

```yaml
uses: marocchino/sticky-pull-request-comment@v4
with:
  header: <same-header-as-the-step-that-added-the-comment>
  delete: true
```

### Hide the previous comment and add a comment at the end

```yaml
uses: marocchino/sticky-pull-request-comment@v4
with:
  hide_and_recreate: true
  hide_classify: "OUTDATED"
  message: |
    Release ${{ github.sha }} to <https://pr-${{ github.event.number }}.example.com>
```

### Hide previous comment

```yaml
uses: marocchino/sticky-pull-request-comment@v4
with:
  header: <same-header-as-the-step-that-added-the-comment>
  hide: true
  hide_classify: "OUTDATED"
```

### Update the same comment later in a long-running job

If a newer run hides or recreates the comment while this run is still going (e.g. with `hide_and_recreate`), searching by `header` at the end would find the newer run's comment. Pass the ID from the earlier step to keep updating this run's own comment.

```yaml
- id: start
  uses: marocchino/sticky-pull-request-comment@v4
  with:
    message: "Running…"
- run: ./long-running-task.sh
- uses: marocchino/sticky-pull-request-comment@v4
  with:
    comment_id: ${{ steps.start.outputs.created_comment_node_id || steps.start.outputs.previous_comment_node_id }}
    message: "Done"
```

### Error: Resource not accessible by integration

This tool requires write permission, and that message means the requester does not have enough permission.
Recently, GitHub sets permissions conservatively for newly created repositories. If it's a newly created repository, check your Settings > Actions > General > Workflow permissions, and make sure to enable read and write permissions.

Then, you can specify permissions for the job like this:

```yaml
permissions:
  pull-requests: write
```

If your repository is private, setting this setting removes all default permissions on your workflow, so for the actions/checkout step to work which is highly common, you will also need the `contents` permissions set.
Otherwise you will get an error such as "fatal: repository *** not found"

```yaml
permissions:
  pull-requests: write
  contents: read
```

For more detailed information about permissions, you can read from the link below:
<https://docs.github.com/en/actions/using-jobs/assigning-permissions-to-jobs>

## Upgrading from v3

v4 fails the step on input combinations that v3 silently ignored. See the [v4.0.0 release notes](https://github.com/marocchino/sticky-pull-request-comment/releases/tag/v4.0.0) for details.

- `append` only works with the default update mode or `only_update`. Remove it if you combine it with `recreate`, `hide_and_recreate`, `delete`, `hide`, `only_create` or `skip_unchanged`.
- `hide_details` requires `append`.
- `hide_classify` must be one of the uppercase values listed under [`hide_classify`](#hide_classify), even when you don't hide comments.
- With `ignore_empty: true`, `delete` and `hide` now run even when the message is empty.
- `previous_comment_id` is deprecated. Use `previous_comment_node_id` instead.

## Inputs

Boolean inputs default to `false`; set them to `true` only when you need them.

`delete`, `recreate`, `only_create`, `only_update`, `hide` and `hide_and_recreate` select how the comment is handled and are mutually exclusive. Setting more than one of them fails the step. When none of them is set, the existing comment is updated (or created if there is none).

### `header`

**Optional** Header used to identify which comment to update. It is not shown on screen. Use different headers to keep multiple comments on the same pull request independently.

### `append`

**Optional** Append the new message to the previous comment instead of replacing it. Only works when the existing comment is updated (the default mode or `only_update`), so it cannot be used together with `recreate`, `hide_and_recreate`, `delete`, `hide`, `only_create` or `skip_unchanged`.

### `recreate`

**Optional** Delete the previous comment and create a new one. Cannot be used together with `append`.

### `delete`

**Optional** Delete the previously created comment. Use `header` to select which comment to delete.

### `only_create`

**Optional** Only create a new comment if there is no existing one, otherwise do nothing.

### `only_update`

**Optional** Only update the existing comment if there is one, otherwise do nothing.

### `hide`

**Optional** Hide (minimize) the previously created comment. Use `header` to select which comment to hide.

### `hide_classify`

**Optional** Reason used when hiding a comment with `hide` or `hide_and_recreate`. One of `SPAM`, `ABUSE`, `OFF_TOPIC`, `OUTDATED`, `DUPLICATE`, `RESOLVED`, `LOW_QUALITY`. Defaults to `OUTDATED`. Any other value fails the step.

### `hide_details`

**Optional** Collapse open `<details>` blocks (remove their `open` attribute) in the previous comment when appending. Requires `append`.

### `hide_and_recreate`

**Optional** Hide (minimize) the previous comment and create a new one. Cannot be used together with `append`.

### `message`

**Optional** Comment message. When used together with `path`, use `{{{content}}}` as a placeholder in the message where the file content should be inserted.

### `path`

**Optional** Glob pattern(s) of file(s) containing the comment message, one per line. Multiple matching files are joined with a newline. When `message` is also provided and contains `{{{content}}}`, the file content is embedded at that placeholder position.

### `follow_symbolic_links`

**Optional** Follow symbolic links when resolving `path`.

### `number`

**Optional** Pull request number to comment on, used when the event is not a `pull_request` event (e.g. `push`). Note that this has a **lower priority** than the number of a `pull_request` event.

### `number_force`

**Optional** Pull request number to comment on for any event. Note that this has the **highest priority** and will override the number from a `pull_request` event.

### `owner`

**Optional** Owner of another repository to comment on. Defaults to the current repository's owner. The token must have access to that repository.

### `repo`

**Optional** Name of another repository to comment on. Defaults to the current repository. The token must have access to that repository.

### `ignore_empty`

**Optional** Skip the step instead of failing when the message is missing or empty. It has no effect on `delete` and `hide`, which don't need a body.

### `skip_unchanged`

**Optional** Skip updating or recreating the comment when the new message is identical to the previous one. Cannot be used together with `append`.

### `comment_id`

**Optional** GraphQL node ID of the comment to target, such as `created_comment_node_id` or `previous_comment_node_id` from an earlier step. When set, that comment is used instead of searching by `header`, even if it is hidden. The comment must belong to the same pull request and be written by the same user as the token. If it is not found, the action falls back to searching by `header`. Numeric IDs (`created_comment_id`) are not accepted.

### `GITHUB_TOKEN`

**Optional** The GitHub token used to create or update the comment. Defaults to `${{ github.token }}`, which needs `pull-requests: write` permission (see [Error: Resource not accessible by integration](#error-resource-not-accessible-by-integration)). You can also set a [personal access token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) here.

## Outputs

### `previous_comment_node_id`

GraphQL node ID of previous comment, if found

### `previous_comment_id`

**Deprecated**: use `previous_comment_node_id` instead. Same value as `previous_comment_node_id`.

### `created_comment_id`

Numeric (REST) ID of newly created comment, if any. Use `created_comment_node_id` for `comment_id`.

### `created_comment_node_id`

GraphQL node ID of newly created comment, if any

## Any problem?

Feel free to report issues. 😃
