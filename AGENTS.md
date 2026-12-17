# mc-item-icons — agent notes

This repository is the destination for the independent package `@jason1258t/mc-item-icons`. It contains the standalone renderer and resource adapters; shared resource and ZIP primitives come from mc-resources.

## Workflow

- Preparation: [#866](https://tfc-plans-fd2c.web.app/dev?task=866); publication: [#867](https://tfc-plans-fd2c.web.app/dev?task=867); consumer integration: [#868](https://tfc-plans-fd2c.web.app/dev?task=868). Check the task and current canonical source before changing code. Do not copy stale source or overwrite another agent's work.
- Work in an isolated branch/worktree. The main checkout stays on main. Keep code, documentation and package metadata consistent.
- Bootstrap is not publication. Keep `private: true` until the implementation, build, exports, tarball contents and publication prerequisites are verified. Do not create placeholder npm releases.
- Use MIT for our own code. Preserve third-party licenses and notices, and verify provenance before release. Do not distribute game/mod assets.
- This package must install and build from its own repository; no required TFC checkout, sibling source directory, Firebase instance or undeclared workspace dependency.
- Each implementation has one canonical source. Consumer changes belong to their own repositories and follow the package release.
- Agent documentation is English. User-facing replies, project descriptions, comments, commit messages and reports are Russian.
- Version and publish this package independently. GitHub/npm publication and credentials are handled by the dedicated publication task.
