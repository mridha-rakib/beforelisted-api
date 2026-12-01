# Executed local validation update — 2026-11-28

The owner authorized execution on the current workstation. The historical trusted-VM prerequisite below is superseded for this task. Validate these separate copies only: the separate local validation copies (path withheld). Original frozen/development snapshots were not overwritten. No archive/source-freeze procedure was repeated.

Executed toolchain: Node 24.20.0, npm 11.19.0; API npm/package-lock, Admin pnpm 9.12.2, Client pnpm 9.15.0. pnpm versions installed locally under tools/admin and tools/client with scripts disabled. Actual dependency/lock/audit/install logs are in results/*.log and *audit*.json. API used package-lock-only then npm ci --ignore-scripts. Frontends used their exact pnpm with lockfile-only, then frozen-lockfile --ignore-scripts. Reviewed dependency corrections were installed with --ignore-scripts; no lifecycle scripts were enabled.

Actual repeatable check commands, run from this validation root:

```
python validate.py api standard
python validate.py admin standard
python validate.py client standard
python mongo-validation.py
python validate.py api build
python validate.py admin build
python validate.py client build
python validate.py admin types
python validate.py client types
python summarize-validation.py
```

Run operations sequentially within each repository: Next build recreates .next/types, so never overlap its tsc/lint/test run with a build. The two repositories may validate independently. validate.py records the exact Node/TypeScript/ESLint/Vitest/node:test/build argv, exit codes and durations in results/<app>/commands-*.json. It runs no-fix ESLint (never API npm run lint, which contains --fix), explicit reviewed test paths and the declared build steps. Formatting corrections were applied separately and then checked without fixes; no lint rules were suppressed. API build executes project security check, tsc and copy-assets; frontend build executes project security check then Next build --webpack. All final checks pass, subject to the audit and coverage limits in the acceptance register.

Mongo validation starts a fresh synthetic data directory, binds 127.0.0.1:29480 only and initiates section5outbox using the cached MongoDB 8.2.6 binary. It refuses occupied-port/init failures rather than using an unknown database. Five explicit replica suites run with SECTION5_LOCAL_REPLICA=1; synthetic indexes are initialized and the spawned server is stopped afterwards. Do not run this against a real service. Directory contents are synthetic retained local test data, not export material.

The harness constructs a synthetic allowlisted child environment, sets development mode/jobs false/sandbox true/promotional mail false, blocks non-loopback Node connections and uses mocked providers. No app start/bootstrap/seeders/scheduler registration are invoked. Registry access was used only for dependency preparation/audits. No Postmark/DocuSign/storage provider sends or live credentials are used. This process guard is not OS-level network isolation.

Build-only NEXT_FONT_GOOGLE_MOCKED_RESPONSES points to ci/offline-fonts.cjs. Font assets are intentionally synthetic; real rendering/delivery is not accepted by this fixture. Frontend Vitest 4.1.12 replaces vulnerable 3.2.6; reviewed Rollup WASM 4.68.9 replaces the OS-blocked native test dependency. Frontends pin affected minimatch ranges to reviewed 11.0.1 and have clear current audits. Client Next and eslint-config-next are 16.4.5; Admin remains 16.4.5. API Mongoose minimum/lock is 8.24.11, and compatible npm audit fixes were applied. API still reports 11 moderate findings; no force major upgrade/downgrade or audit suppression was used. See operational-readiness.md before any rollout.

Results: 721 leaf cases passed across 96 files, zero failed/skipped. Client Node's native summary includes one additional parent test container; it is excluded from leaf totals. The deliberately excluded browser script and all real-provider/operational actions remain unexecuted. results/changed-files.txt is the exact local changed-file inventory against corrected frozen intake. Source provenance remains review/baseline-info.json; pre-existing review checksums describe the original export, not these edited copies.

## Historical source-only preparation (superseded by executed update above)

# Corrected validation sequence — export-only handoff

This package repairs export corruption only. All application tests, builds, type checks, lint and installations are NOT EXECUTED. No business source or original freeze was edited. Validate only these complete corrected copies, never the partial Temp overlays. All commands below are future instructions, not executed results.

## Package managers and locks

API: use npm with package-lock.json. Admin: pnpm@9.12.2 with pnpm-lock.yaml. Client: pnpm@9.15.0 with pnpm-lock.yaml. Exact existing lockfile bytes were restored from verified original sources; they still predate prepared test dependencies/API Vite importer changes. Alternate bun/API pnpm locks are historical and must not be used as the chosen installer input.

Prepare a verified, patched Node24.x toolchain and reviewed package-manager distributions in a separately provisioned trusted environment. Inspect npmrc/workspace/hooks/manifest/lock source, peer engines, registry provenance and native binary requirements first. Initial lifecycle scripts stay disabled. Do not invent lock entries or suppress engine/peer errors.

API cwd api/:
```
npm install --package-lock-only --ignore-scripts --registry=https://registry.npmjs.org --no-audit --no-fund
```
Review the complete package-lock diff: explicit Vite peer, root declarations, transitive versions, integrity, endpoints and native/lifecycle actions. After approval:
```
npm ci --ignore-scripts --registry=https://registry.npmjs.org --no-audit --no-fund
npm audit --registry=https://registry.npmjs.org
npm exec -- tsc --noEmit
npm exec -- eslint src test
npm exec -- vitest run <explicit-reviewed-unit-test-paths>
```
Never use the API npm run lint script during no-fix validation; it contains --fix. Do not use pnpm exec for this API npm-installed dependency tree.

Admin cwd admin/:
```
corepack prepare pnpm@9.12.2 --activate
pnpm install --lockfile-only --ignore-scripts --registry=https://registry.npmjs.org
```
Client cwd client/:
```
corepack prepare pnpm@9.15.0 --activate
pnpm install --lockfile-only --ignore-scripts --registry=https://registry.npmjs.org
```
Review each entire frontend lock diff for only intended test dependency additions/peer resolution, engine/security/native requirements and preserved Next patch. Then, independently in each frontend:
```
pnpm install --frozen-lockfile --ignore-scripts --registry=https://registry.npmjs.org
pnpm audit --registry=https://registry.npmjs.org
pnpm exec tsc --noEmit
pnpm exec eslint <explicit-reviewed-source-and-test-paths>
pnpm exec vitest run --config vitest.components.config.ts
```
Client standalone node:test suites (including test/dashboard-scope-display.test.ts) use pnpm exec tsx --test <explicit-paths>. Do not mix their runner with Vitest or run browser suites. Native compiler/esbuild/Rolldown/Sharp setup needs individually reviewed artifacts/actions; never enable every lifecycle script merely to obtain a passing build.

## Mandatory startup and network isolation

Since the 2026-11-29 pre-staging correction, background work starts only from explicit ENABLE_SCHEDULED_JOBS / ENABLE_OUTBOX_WORKERS flags in every environment; production mode requires both to be set explicitly and ENABLE_SCHEDULED_JOBS=false is an effective kill switch. (Earlier builds started jobs whenever NODE_ENV=production.) Do not execute api npm start, api dist/index.js, container entrypoints or source src/index.ts with NODE_ENV=production during validation. It also runs seeders/migration at startup. Compilation is not startup.

Unit tests should import reviewed modules, not src/index.ts. API vitest.config.ts uses explicit synthetic NODE_ENV=development, ENABLE_SCHEDULED_JOBS=false, POSTMARK_SANDBOX_MODE=true, MOVING_DISCOUNT_CODES_EMAIL_ENABLED=false, loopback MONGO_URI, dummy JWT/provider/storage values and no env-file discovery. These fixtures affect Vitest only, not standalone app/container startup. They do not sanitize every inherited provider credential or provide a firewall.

If synthetic application startup is later required, supply an explicit allowlisted process environment in a fresh isolated VM: NODE_ENV=development; ENABLE_SCHEDULED_JOBS=false; POSTMARK_SANDBOX_MODE=true; MOVING_DISCOUNT_CODES_EMAIL_ENABLED=false; synthetic-only JWT, sender/admin values and API/storage URLs; no inherited real provider/cloud keys, NODE_OPTIONS, dotenv loader, user npm config or mounted home/cloud credentials. Use reviewed modules with mocked email/DocuSign/storage/Firebase transports. Do not attach real credentials. Frontend NEXT_PUBLIC_API_BASE_URL=https://api.example.invalid.

Enforce OS/VM/container network policy BEFORE importing any app module: deny external egress (IPv4/IPv6/DNS/proxies/cloud metadata), allowing only explicitly required synthetic loopback services. Registry access may be temporarily allowed solely for reviewed dependency resolution, then removed for tests. Sandbox email mode alone does not block unrelated provider clients. Seeders must only touch synthetic DB fixtures; do not invoke them implicitly for unit tests. Do not start background recovery workers in tests except reviewed direct invocation against mocks/local synthetic state. No evidence of effective isolation exists until these controls are verified in the eventual trusted environment. Business bootstrap code is unchanged.

## MongoDB, builds and acceptance

Synthetic Mongo replica set section5outbox on127.0.0.1:29480 only; majority writes. Verify CRM/secondary deterministic _id uniqueness, secondary(state,createdAt), lease_renewal_events unique(renterId,cycle), all_market_shares unique eventId/requestId index. Inspect existing integration fixture cleanup first. Explicit SECTION5_LOCAL_REPLICA=1 gates the reviewed replica-set suites, run via API npm exec -- vitest run <explicit-integration-paths>; external transports mocked and all other networks denied. Never reset/delete uncertain claims to resend.

After dependency/native-script review and synthetic tests, documented build commands are API npm run security:check and npm run build; Admin/Client pnpm run security:check and pnpm run build. Build with synthetic URLs and dummy credentials in the same egress-denied environment; do not execute start commands or production boot as a build step. NODE_ENV=production used by framework build tooling is not authorization to import/start API entrypoints. No live provider or staging operation is authorized here.

Record exact commands/results, baseline-vs-new failures, full acceptance matrix, Mongo concurrency/crash evidence and client sign-off. Deferred API checklist, broader R-223908 evidence, remaining service decomposition, Postmark custom/Broadcast/DKIM approval, DocuSign test access, storage/report validation, outbox keys/indexes/workers/retention/operator reconciliation and coordinated JWT rollout remain blocked as documented. Broadcast remains hard-disabled; renewal job unregistered. No production-readiness claim.
