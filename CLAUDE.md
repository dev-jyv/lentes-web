# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

Package manager is pnpm (Node 22 in CI).

```bash
pnpm dev                    # Next dev server on :3000
pnpm lint                   # ESLint for the whole repo
pnpm eslint path/to/file    # ESLint for one file
pnpm typecheck              # next typegen && tsc --noEmit
pnpm build                  # Next production build
pnpm preview                # OpenNext build, then run locally in the Workers runtime
pnpm deploy                 # OpenNext build, then deploy to Cloudflare Workers
pnpm cf-typegen             # Regenerate cloudflare-env.d.ts

pnpm api:sync               # Copy ../lentes-api/api/openapi.yaml here, then regenerate the client
pnpm api:gen                # Regenerate the client from openapi/openapi.yaml
pnpm emails:sync            # Export emails/ to HTML and copy into ../lentes-api/internal/email/templates
pnpm test:e2e               # Playwright E2E (SPEC 20); one file: pnpm test:e2e tests/checkout/checkout.spec.ts
```

There are no unit tests. CI runs `lint`, `typecheck` and `build`; the E2E suite is local only.

E2E notes (`playwright.config.ts`, `tests/`):
- Needs `.env.e2e` with `APP_USER`, `APP_PASSWORD`, `E2E_FRAME_SLUG` and `E2E_LENS_SLUG` (see `.env.e2e.example`), plus the app's `.env.local`. Only `playwright.config.ts` loads `.env.e2e`. Never put test credentials in `.env` or `.env.local`: `pnpm deploy` (OpenNext) bundles every key of those files into the production Worker.
- It runs against the deployed API (today production) with a real account. The `setup` project backs up the cart, the default address and the profile to `playwright/.auth/backup.json`; the `teardown` project restores them. Never delete that file while it exists: it is the only copy of the account's cart.
- `POST /v1/checkout` is always intercepted, so the suite creates no orders. Test addresses use the `E2E ` prefix and are deleted.
- The API only allows CORS from `http://localhost:3000`, so the suite needs that port. If `next dev` exits on its upgrade notice, start `pnpm dev` yourself; Playwright reuses it.
- `tests/seed.spec.ts` is the entry point for the `/test-planner`, `/test-generator` and `/test-healer` commands.

## Architecture

Storefront for prescription contact lenses and glasses frames in Mexico (Spanish UI, `es-MX`, MXN). It runs on Next.js 16 with the App Router, deployed to Cloudflare Workers through OpenNext.

This repo holds no business logic and no database access. The Go backend `lentes-api` owns the rules and data, and `lentes-admin` is the separate admin app. The `api:sync` and `emails:sync` scripts expect `lentes-api` as a sibling directory.

### API contract and client

- `openapi/openapi.yaml` is a copy. The source of truth is `lentes-api/api/openapi.yaml`, so contract changes start there and arrive through `pnpm api:sync`.
- `lib/api/generated/` is Orval output (React Query hooks plus plain functions). Do not edit it by hand.
- Every generated call goes through `lib/api/mutator.ts`, which has behavior callers rely on:
  - It does not throw on 4xx or 5xx. Calls return `{ data, status, headers }`, so check `status` before trusting `data`. Errors arrive as `application/problem+json`; their Spanish `detail` is shown to customers.
  - It still throws on network or JSON parse failures. Server loaders such as `lib/storefront.ts` catch these and return `null`, so an API outage does not break the page.
  - It attaches the Supabase bearer token only in the browser. Server code must pass `Authorization` explicitly, because the mutator cannot import `next/headers`.
  - It stores `cart_token` from response bodies in a cookie and sends it back as `X-Cart-Token`. This is how anonymous carts work.
  - It strips the `/v1` prefix from generated paths because `NEXT_PUBLIC_API_URL` already includes `/v1`.

Public catalog pages fetch in server components with plain generated functions. Account, cart and checkout data is fetched client-side with generated hooks and functions in `components/tienda` and `components/cuenta`.

### Auth and routing

- `proxy.ts` (Next 16's replacement for `middleware.ts`) calls `lib/supabase/proxy.ts`. It refreshes the Supabase session and redirects unauthenticated requests for `/cuenta`, `/checkout/resultado` and `/recompra` to `/login?next=...`. `/checkout` itself is public: without a session it offers guest checkout (SPEC 25), and paid guests see their order at `/pedido/[id]?t=<token>`. Add new private routes to its `PROTECTED` list. `lib/safe-next.ts` guards against open redirects: `safeNext` for `next` targets, `isInternalHref` for admin-managed banner links.
- Route groups are `(tienda)`, `(auth)` and `(cuenta)`. The root layout renders the header and footer for all of them.
- Products have two URL trees by category: `/lentes/[slug]` for `contact_lens` and `/armazones/[slug]` for frames. Use `productHref` from `lib/format.ts` to build links; `/lentes/{frame-slug}` redirects permanently to the frame URL.
- `lib/navigation.ts` builds the header and mega menu from API facets, hiding values that have no products.

### Environment

All variables are `NEXT_PUBLIC_*`, listed in `.env.example`, and read through `lib/env.ts`. Add new ones there as literal `process.env.NEXT_PUBLIC_X` reads so Next can inline them. Without configuration the app still runs: the API defaults to `http://localhost:8080/v1`, and Sentry and PostHog stay off. Without Supabase, protected routes always redirect to login. `.dev.vars` (from `.dev.vars.example`) is for the Workers runtime.

### Security headers

`lib/security-headers.ts` builds the CSP at build time from the `NEXT_PUBLIC_*` values and is applied in `next.config.ts`. A new external origin (script, API, image, frame) must be added there, and a changed domain requires a rebuild. The CSP deliberately has no nonce, to keep static rendering and ISR for the catalog; see `docs/SECURITY.md` before changing that.

### Privacy

Prescriptions and addresses are personal and health data. Sensitive sections carry the `ph-no-capture` class so PostHog session recording never captures them, and new screens showing this data need it too.

### Emails

`emails/` holds React Email templates that export to static HTML for the Go backend to send. Values are Go `html/template` placeholders from `emails/components/tpl.ts` (`v`, `raw`), not React props. Run `pnpm emails:sync` after changing a template.

### Texts

Static UI text lives in `messages/es-MX.json` and is read through i18next, the same library as `lentes-admin`. Use `t("key")` from `lib/i18n.ts` in server and client components; keys are type-checked. For a link or emphasis inside a sentence, put a tag in the message and render it with `rich` from `lib/rich.tsx`. `emails/` stays outside this file.

### UI and brand

- Components in `components/ui` are shadcn (`base-nova` style, on `@base-ui/react`). Tailwind v4 is configured in `app/globals.css`, with no JS config. Brand tokens live there too.
- The brand name is "Blinka", the optical store's name, set in `messages/es-MX.json`. Use `BRAND` from `lib/brand.ts` or the `{{brand}}` message variable rather than hardcoding it.
- Optical values (sphere, cylinder, axis, base curve, diameter) use the `.optic` class.
- The storefront has two visual references. Keep our own brand (name, logo, fonts and tokens) in both, and never copy their logos, images or colors (such as EyeBuyDirect's gold).
- https://www.eyebuydirect.com is the reference for the header, search, login, favorites and sign-up:
  - Two-row header: logo, wide search and actions (account, favorites, cart) on top; a gray category bar with centered links below, which hides on scroll down.
  - Full-width mega menu under the category bar: link columns on the left, visual cards on the right.
- https://www.glassesusa.com is the reference for the home page:
  - Dark promo bar with centered white text.
  - Full-width hero carousel: background image, large white text, white pill buttons, circular side arrows.
  - White pill trust strip overlapping the hero's bottom edge, followed by a row of brand pills.
- Copy may only promise what the store actually does. `docs/BRAND.md` lists brand-book features deliberately left out, such as subscriptions and express delivery. Do not borrow either reference's claims, such as free shipping, home try-on, insurance, 2-day delivery, physical stores or discounts, while the business does not offer them.

## Project docs

- `docs/SPEC.md`: original technical spec for the whole product.
- `specs/SPEC-NN-*.md`: feature specs with lifecycle status. Recent features were specified first, using the `bambu-spec-define` and `bambu-spec-implement` skills.
- `docs/API-GAPS.md`: contract decisions between web and API, and what has not yet been verified end to end.
- `docs/BRAND.md` and `docs/SECURITY.md`: implemented brand system and security decisions.

## Reviews

- Before every commit, run both on the staged changes and resolve or report their findings:
  - the `code-review` skill at `high` effort (`/code-review high`);
  - the `security-audit` skill. It is a user-level skill (`~/.claude/skills/security-audit`), not one pinned in this repo; without it, say so instead of skipping the review.
- Any other code review (a diff, a branch or a PR) also uses `/code-review high`, and any security question or audit uses `security-audit`.
- `.claude/hooks/pre-commit-reviews.sh`, wired as a `PreToolUse` hook in `.claude/settings.json`, enforces this without prompting the person. It answers `deny` to a Bash command that commits unless the `git` of that commit carries the assignment `CLAUDE_REVIEWS_DONE=1` right before it, in the same segment (`CLAUDE_REVIEWS_DONE=1 git commit ...`; with `&&`, each commit needs its own). Claude adds it only after both reviews ran on what is staged. The decision lives in `pre-commit-reviews.jq`:
  - heredoc bodies and `#` comments are dropped, then quoted text (`'...'`, `"..."`, `$'...'`) is masked, except a single quoted word (`"git"`) and double-quoted text that holds `$(...)` or a backtick (bash runs those), and escapes are resolved (`g\it` is `git`) in one left-to-right pass;
  - the command is split into segments on `;`, `&`, `|` and newlines;
  - a segment commits when `git` sits in command position (also after `(`, `{`, `!`, `time`, `timeout N`, `nice`, `env`, `command`, `exec`, `nohup`, `xargs`, `if`, `then`...) and the word `commit` follows, unless the segment starts with a git whose subcommand does not commit (`log`, `show`, `status`, `add`, `push`, `branch`, `reset`, `help`...). Inside `$(...)` or backticks, the `git ... commit` must sit in that same substitution. Every such commit needs its own declaration, which may also follow `$(` or precede `command git`;
  - an exact match of `git [global options] commit` outside quotes also counts, and the number of those matches cannot exceed the declared commits;
  - `git commit` inside quotes is blocked only when a shell runs that text (`sh -c '...'`, `bash`, `eval`, `ssh`, `sudo`, `git submodule foreach`, `git rebase -x`...), unless the command also has a declared `git commit`. Mentions in `grep`, `echo` or a PR body pass.
- Known limits of the hook. Its goal is to stop Claude from forgetting the reviews, not to resist commands obfuscated on purpose:
  - the assignment is a declaration, not proof: the hook cannot check that the reviews really ran;
  - it does not see commits made through git aliases, scripts, variables (`$g commit`), split words (`com""mit`), nor other commands that create commits (`pull`, `merge`, `cherry-pick`, `revert`, `am`, `rebase --continue`);
  - a quoted `git commit` rides along with a declared `git commit` in the same command, and a quoted one whose option values hold spaces (`sh -c 'git -C ${D:-a b} commit'`) is not seen;
  - a command that runs a shell and also mentions a quoted `git commit` as plain text is blocked; rephrase it or pass the text in a file;
  - without `jq`, or if `jq` fails on the input, it falls back to a coarse check: it blocks when the hook's JSON input mentions both `git` and `commit`, unless the command itself starts with `CLAUDE_REVIEWS_DONE=1 git`.
- Before writing or changing any HTML, CSS or client-side JS (components, forms, dialogs, accessibility, performance, dates), search the `modern-web-guidance` skill first and follow what it returns, instead of patterns from memory. It does not apply to backend, tooling, tests or plain copy changes.

## Conventions

- Code comments, docs and specs are written in Spanish. Commit messages are Conventional Commits in English.
- Prices are integer cents; format them with the helpers in `lib/format.ts`.
- Most `.claude/skills/*` entries are symlinks to `.agents/skills/*`, pinned in `skills-lock.json` (sources include `Bambu-Developers/skills`, `vercel-labs/agent-skills`, `GoogleChrome/modern-web-guidance` and `dammyjay93/interface-design`). `.claude/skills/impeccable` is a separate copy for Claude Code: not a symlink and not in the lock.
