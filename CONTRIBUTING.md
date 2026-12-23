# Contributing to Stellar Wallet Dashboard

Thank you for your interest in contributing! This is a beginner-friendly project and all skill levels are welcome.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [How to Contribute](#how-to-contribute)
- [Development Setup](#development-setup)
- [Submitting a Pull Request](#submitting-a-pull-request)
- [Issue Labels](#issue-labels)
- [Style Guide](#style-guide)

---

## Code of Conduct

Be kind and respectful. We follow the [Contributor Covenant](https://www.contributor-covenant.org/). Harassment, discrimination, or hostile behavior will not be tolerated.

---

## How to Contribute

### 1. Reporting Bugs

Found a bug? Open an issue using the **Bug Report** template. Include:

- What you did
- What you expected to happen
- What actually happened
- Screenshots if helpful
- Browser and OS

### 2. Suggesting Features

Have an idea? Open a **Feature Request** issue. Describe what you want and why it would be useful.

---

## Development Setup

The app uses ES modules (`<script type="module">`). Browsers block ES modules loaded from a `file://` URL, so you must serve the files over HTTP.

```bash
# 1. Fork the repo on GitHub, then clone your fork
git clone https://github.com/YOUR_USERNAME/stellar-wallet-dashboard.git
cd stellar-wallet-dashboard

# 2. Install dev dependencies (ESLint, html-validate, jsdom, stellar-sdk for tests)
npm ci

# 3. Start a local dev server
npm run dev            # runs: npx serve . --listen 8080
# then visit http://localhost:8080
# (or: python3 -m http.server 8080)

# 4. Open in your editor
code .   # VS Code
```

### Running checks before you push

```bash
# JavaScript unit tests (119 tests; requires Node 22+)
npm test

# ESLint
npm run lint

# HTML validation
npx html-validate index.html

# Demo contract (requires Rust stable + stellar-cli 30.1.0)
cd contracts/demo-counter
cargo fmt --check
cargo clippy -- -D warnings
cargo test
stellar contract build
```

All of these run automatically in CI on every pull request.

---

## Submitting a Pull Request

1. **Create a branch** for your change:
   ```bash
   git checkout -b fix/typo-in-readme
   # or
   git checkout -b feature/add-csv-export
   ```

2. **Make your changes.** Keep them focused — one issue per PR.

3. **Run the checks** locally before pushing:
   ```bash
   npm test
   npm run lint
   npx html-validate index.html
   ```

4. **Commit with a clear message:**
   ```bash
   git commit -m "fix: correct typo in README install instructions"
   ```

5. **Push and open a PR:**
   ```bash
   git push origin your-branch-name
   ```
   Then open a Pull Request on GitHub. Fill in the PR template.

### PR Checklist

- [ ] My change is focused (one fix or feature per PR)
- [ ] `npm test`, `npm run lint`, and `npx html-validate index.html` all pass
- [ ] I updated `README.md` if I added a new feature or changed behaviour
- [ ] My code follows the style guide below
- [ ] I referenced the related issue (e.g., `Closes #12`)

---

## Issue Labels

| Label            | Meaning                                      |
|------------------|----------------------------------------------|
| `good first issue` | Perfect for new contributors               |
| `trivial`        | Small change, ~30 minutes of work            |
| `bug`            | Something is broken                          |
| `feature`        | New feature request                          |
| `documentation`  | Docs-only change                             |
| `help wanted`    | Maintainer is looking for help               |
| `accessibility`  | Related to a11y improvements                 |

---

## Style Guide

### HTML

- Use semantic elements (`<section>`, `<nav>`, `<article>`, etc.)
- Always include `alt` text on images and `aria-label` on icon-only buttons
- Indent with 2 spaces

### CSS

- Use the existing CSS variables (e.g., `var(--color-primary)`) — don't hardcode colors
- Add new variables to `:root` if needed
- Mobile-first: add responsive overrides in the `@media (max-width: 600px)` block

### JavaScript

- Use `'use strict'`
- Prefer `const` over `let`, avoid `var`
- Write clear JSDoc comments for functions
- Use `async/await` over raw `.then()` chains
- Keep functions small and focused on one task

### Commit Messages

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add CSV export button
fix: handle accounts with no transactions
docs: add setup instructions to README
style: fix inconsistent spacing in styles.css
refactor: extract renderBalance into its own function
```

---

Questions? Open an issue or start a discussion. We're happy to help! 🌟
