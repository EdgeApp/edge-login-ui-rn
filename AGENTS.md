# Edge Login UI - Agent Guidelines

## Package Manager

- **Use npm** for all package management and script execution (the repo was recently converted from Yarn to npm)
- `npm ci` - Install dependencies from the lockfile (CI-style, reproducible)
- `npm install <package>` - Add new dependency
- `npm install -D <package>` - Add dev dependency

## Build/Test/Lint Commands

- `npm run lint` - Run ESLint on the repo
- `npm run fix` - Auto-fix linting issues (`eslint . --fix`)
- `npm run flow` - Flow type checking
- `tsc` - TypeScript type checking
- `npm test` - `tsc` and `flow` type checking, then `Masonfile.test.ts` and `test/*.test.ts` on `node:test`
- `npm run types.masonfile` - Type-check `Masonfile.ts` against `@edge.app/mason-types` (`tsconfig.masonfile.json`; `tsc` skips the Masonfile)
- `npm run types.test` - Type-check `test/` (`tsconfig.test.json`; `tsc` skips it to keep tests out of `lib/`)
- `npm run precommit` - Full pre-commit check (lint-staged, `npm test`, `npm run types.masonfile`, then `npm run types.test`)
- `npm run prepare` - Build the published `lib/` output (rimraf, tsc, copy Flow entry + assets)

## Code Style Guidelines

- **Formatting**: Prettier (via `standard-kit`) with single quotes, no semicolons, no trailing commas, 80 char width
- **Imports**: Use `simple-import-sort` plugin for automatic import sorting
- **Types**: TypeScript required, prefer explicit types over `any`. A legacy Flow entry point (`src/index.flow.js`) is shipped for Flow consumers, so keep the public type surface in sync
- **React**: Use functional components with hooks, prefer `useHandler` over `useCallback`
- **Naming**: camelCase for variables/functions, PascalCase for components/types
- **Files**: `.tsx` for React components, `.ts` for utilities/hooks
- **Error Handling**: Use proper error boundaries, avoid throwing in render
- **Text Components**: Use `EdgeText`, `Paragraph`, `SmallText`, `WarningText` (or `UnscaledText` for text that must not scale with the font-size setting) instead of raw text
- **Icons**: Use a shared icon from `src/components/icons/ThemedIcons` rather than importing `react-native-vector-icons` directly, so color and size stay driven by `useTheme()` instead of hard-coded per call site. When no suitable icon exists, add a new themed definition to `ThemedIcons` rather than reaching for the raw library. A `no-restricted-imports` ESLint rule (level `warn`) flags direct imports; the `ThemedIcons` wrapper is exempt because it is the module that re-exports the library.
- **Component Reuse**: Strongly prefer reusing existing shared components over building new ones or dropping to raw library primitives. Before adding UI, look for a component that already covers the need (e.g. text via `EdgeText`), and keep color, sizing, and styling driven by `useTheme()` rather than hard-coded per call site. For warning/error surfaces use the UI4 `AlertCard` (`src/components/ui4/AlertCard.tsx`), not the older bordered `common/WarningCard`. When nothing suitable exists, add a reusable, themed definition instead of a one-off
- **Localized Strings**: All user-facing text comes from `lstrings.*`, never hard-coded literals.
- **Spacing**: Keep a minimum of 1rem TOTAL space between an element and its neighbors, including screen edges. "Total" is the sum contributed across nearby and parent elements, so examine them rather than each element in isolation: scene-edge padding from `ThemedScene` (`paddingRem`, default 0.5rem) plus an element's own 0.5rem margins via `Space`/`useSpaceStyle` compose to the 1rem total. An explicit override always takes precedence: the "unless otherwise specified" escape hatch applies to every case, screen edges included. The only built-in exception is flex layouts, which rely on flex gap and alignment for sibling spacing; even there, the 1rem screen-edge minimum still applies. Express spacing in rem through the layout primitives instead of hard-coded pixel margins
- **Hooks**: Custom hooks in `src/hooks/`, follow `use*` naming convention
- **Testing**: Tests run in plain Node, with no Jest and no component renderer. Put logic worth testing in `src/util/` or a reducer, away from components. `test/setup.ts` replaces the native modules; add a fake there when a test needs another one

## Sync With edge-react-gui

Several components are shared verbatim with `edge-react-gui` and carry an `IMPORTANT: Changes in this file MUST be synced...` header (e.g. `SceneButtons`, `TextInputModal`). Changes to those files must be mirrored in both repos. The conventions above (spacing, formatting, component reuse) match `edge-react-gui`'s `AGENTS.md`.

## Git Conventions

### Commit Messages

- **Subject**: Imperative mood, capitalize first letter, max 50 chars, no period
- **Body**: Explain what/why (not how), wrap at 72 chars, separate from subject with blank line
- **Clean commits**: Each commit should be standalone, build successfully, and improve code
- **Rebasing**: Use interactive rebase to split, squash, and reorder commits before PR

### Pull Requests

- **Future commits**: Use "future! branch-name" for feature dependencies not yet merged
- **Draft PRs**: Mark PRs with future commits as draft until dependencies are merged
- **Fixup commits**: Use `git commit --fixup <hash>` for PR feedback, then squash with `git rebase -i --autosquash`

### Branch Dependencies

- Create pseudo-merge commits with "future! branch-name" for dependent features
- Use `git rebase --onto` to update dependent branches when base changes
- Remove future commits by rebasing onto master once dependencies are merged
