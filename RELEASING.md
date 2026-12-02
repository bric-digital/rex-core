# Releasing rex-core

## Why

Extensions and modules install rex-core straight from GitHub, not from a registry. A reference such as `github:bric-digital/rex-core` follows the default branch, so two installs a week apart can get different code while `package.json` looks the same. A study needs to know which rex-core it runs, so each release is a git tag, and consumers pin to it:

```json
"@bric/rex-core": "github:bric-digital/rex-core#v0.1.0"
```

## What the version numbers mean

rex-core's version follows semantic versioning, read from the side of a module or extension that uses it:

- **Major:** a module has to change to keep working, for example because a message or a reply changed shape.
- **Minor:** a new capability that existing modules can ignore, such as a new message.
- **Patch:** a fix that changes no message, reply or configuration.

`0.x` is rex-core before typed messages. `1.x` starts with typed messages and replies.

### Other REX modules follow rex-core

- A module's major version is the rex-core major version it works with. A module at `0.x.x` works with rex-core `0.x.x`; a module at `1.x.x` works with rex-core `1.x.x`.
- A module that extends a parent module, such as a site spider that extends rex-spider, takes its parent's major and minor version and numbers only its own patch. If rex-spider is at `0.1.x`, rex-spider-chatgpt is at `0.1.x` too.
- A module whose existing tags do not follow this rule moves to it at its next release.

## Where the version is stated

| Where | Says |
|---|---|
| The git tag | The release itself. Consumers pin to it. |
| `package.json` at the tag | `X.Y.Z` |
| The README | The current release |

## How to release

`main` is protected, so changes reach it through pull requests, and tags are pushed separately.

1. Through a pull request, set `package.json` to the version being released and update the README's release line. Wait for CircleCI to pass and the pull request to merge.
2. Update `main` and tag the release:

   ```
   git checkout main
   git pull
   npm run release:tag -- 0.1.0
   ```

   The script refuses unless `package.json` says `0.1.0`, the working tree is clean, the current branch is `main` and matches `origin/main`, and `v0.1.0` exists neither locally nor on `origin`. It then tags the current commit as `v0.1.0`.
3. Push the tag by its ref:

   ```
   git push origin refs/tags/v0.1.0
   ```

   `--follow-tags` does not push a tag the remote already has, so push the tag by its ref.
4. Create the GitHub Release, so the version shows on the repository's home page:

   ```
   gh release create v0.1.0 --title "v0.1.0" --notes-file <notes.md> --latest
   ```

   The notes say what changed and what a module or extension has to do about it.

A tag that a study may use is never moved. A change after a release gets a new version.

## Updating a consumer

In each module or extension that uses rex-core, change the dependency to the new tag, then install and build:

```
npm install --allow-git=all
npm run build
```

Check that the lockfile resolved to the tag's commit before relying on it.
