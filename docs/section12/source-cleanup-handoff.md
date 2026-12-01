# Executed local validation supersedes historical source-only status — 2026-11-28

See acceptance-matrix.md and validation-sequence.md for actual executed results (96 files, 721 passing leaf cases), exact separate validation copies, dependency changes and limitations. Operational procedures are in operational-readiness.md. Old NOT EXECUTED statements below describe earlier tasks only. Broadcast remains disabled and renewal registration absent. Provider MessageID capture is implemented and regression-tested; earlier notes calling it absent are superseded. No live provider, production or deployment acceptance is claimed. The authoritative deferred API checklist remains unavailable.

## Historical notes

# Corrected export guidance

The single authoritative executable-validation procedure is validation-sequence.md. API uses npm/package-lock; Admin pnpm@9.12.2; Client pnpm@9.15.0. See its mandatory startup/network isolation section; scheduled jobs can start in production even if ENABLE_SCHEDULED_JOBS=false. Historical source review below is not a runtime safety clearance.

# Section 12 source validation handoff — 2026-11-26



Source-level cleanup only. No repository code, test, build, lint, installation, deobfuscation or provider call ran. All authored tests are NOT EXECUTED. Original copies and earlier review ZIP remain unchanged.



## Configuration findings and corrections



- Admin api.js: whole file is a whitespace-hidden, obfuscated executable bootstrap; no application/API configuration is implemented in readable code. The existing security guard explicitly prohibits api.js. Earlier GitHub package.json at c0a00c6951542122659841b857cd8e008d93c2ac has direct Next commands, with no api.js hook; its PostCSS file contains only the Tailwind plugin. Deleted api.js from this development copy, restored direct Next commands and retained/added the security check before build. No unrelated Admin business implementation changed; Next ^16.4.5 remains unchanged.

- Admin and Client postcss.config.mjs: retained standard @tailwindcss/postcss plugin configuration; removed unused createRequire scaffolding and whitespace-hidden executable payload after export default config. This matches the independently retrieved create-next-app Tailwind template and older Admin source. PostCSS should configure CSS transforms, not execute an opaque bootstrap.

- Client init: first 29 lines are a readable path/fs stub that defines an init function (sets root/env and can create .tmp) but neither exports nor calls it. The entire additional final line is encoded executable code. No application import references init; only lifecycle commands invoked the file. Preserved the 29 readable lines without decoding the payload; removed all node init command hooks. No .tmp setup is newly invoked and no application runtime feature relies on that unused stub according to the scoped reference review. An earlier independent Client root import includes the readable prefix but is not a known-good whole-file authority; its import message is not a security endorsement. Client runnable bootstrap tails were removed based on their separation from readable functionality and independent framework configuration, not on a claim that the old Client commit is clean.

- Client security-check now also inspects init, rejects fromCharCode payloads and rejects init/api.js hooks in package commands. Admin's existing prohibited-api.js guard remains intact. No security rule was disabled.

- The original suspicious file contents are retained offline by the maintainers and are intentionally not part of this repository; they must not be executed. No payload was evaluated, imported, decoded, or reconstructed dynamically. This review does not establish exact malicious payload behavior or certify the workstation/source/dependencies as safe.



## Dependency/test configuration



Official npm registry JSON was fetched as inert metadata, not installed. Vitest3.2.6 supports Node ^18 || ^20 || >=22 and Node types in those ranges; jsdom26.1.0 requires Node>=18. Testing Library React16.3.0 supports React/ReactDOM18 or19 and DOM^10; DOM10.4.1 requires Node>=18. The existing React19/frontend Node types20 declarations satisfy these direct peers. Transitive graph/security and lock resolution are unverified.



API Vitest5.0.5 requires Node ^22.12 || ^24 || >=26 and a nonoptional Vite peer ^6.4 || ^7 || ^8. Vite8.3.4 is already resolved in the API lockfiles, is verified in registry metadata, and requires Node ^20.19 || >=22.12. Added explicit devDependency vite8.3.4 to fix the missing direct peer. A patched Node24.x toolchain is a compatible candidate; no executable version was installed or certified. Pin and verify its exact version in the trusted environment.



API pnpm-workspace.yaml contained literal 'set this to true or false' placeholder permissions. Replaced these invalid approvals with an explicit neverBuiltDependencies list and root workspace. Added ignore-scripts=true .npmrc to API/Admin (Client already has it). No native dependency build has been authorized. Frontend lockfiles lack all four authored DOM test dependency entries; API locks need importer/root metadata refreshed for the new explicit Vite dependency. No lockfile/integrity hash was hand-edited. All bun/npm/pnpm alternate lockfiles remain as historical inputs and must not be treated as interchangeable or simultaneously current.



Both DOM configs now disable env-file discovery, set a synthetic API URL before module loading and use an explicit empty test-only PostCSS pipeline. Tests exercise DOM behavior, not CSS output; real application CSS/build acceptance still uses the restored Tailwind configuration and remains unverified. Setup provides a rejecting default fetch stub and restores globals/env after cleanup. This is not complete network isolation: mocked axios/XHR and a real egress firewall are still required.



API Vitest config no longer reads .env.sample or preserves inherited required service credentials. It sets explicit synthetic auth/email/storage fixtures, loopback Mongo URI, sandbox enabled and jobs/promotional mail disabled, preserving its prior development fixture mode. Tests must mock transports and must not import app startup against real services. Integration suites retain the existing explicit SECTION5_LOCAL_REPLICA gate and hardcoded synthetic loopback replica set. This does not replace trusted infrastructure or network isolation.



## Additional component cases (15 authored; NOT EXECUTED)



matching.test.tsx: 3 single accepted POST cases (Upcoming renter/owner, All Market renter), preserving message/fee/representation payload; 3 single HTTP/result/network failures with no optimistic success and retry action available; 5 bulk outcomes (complete, partial, HTTP, result rejection, thrown network failure), checking exact selected IDs/payload, only acknowledged row state updates, retained selection on transport rejection and per-request partial-failure display. Existing owner disabling and Direct Renters tests remain.



renter-category-icons.test.tsx: 4 cases covering truck/wifi/tag defaults and live filter interaction; failed uploaded image -> correct default and usable filter; javascript: and data: URLs rejected in actual renter page rendering. Uses actual lucide components and real page, mocked API/Embla only. No browser is launched and no remote image request is made by authoring these tests. Full rerender/replacement flows, accessibility and runtime timing still need execution.



## Future dependency commands — DO NOT RUN on the current host



First use a separately provisioned verified machine; reconstruct reviewed source, verify hashes and review package manager binaries, .npmrc, workspace/hooks, all test configs and registry provenance. No real credentials or inherited .env. Allow registry metadata/tarball retrieval only during resolution, then deny provider/Internet egress during tests (allow synthetic loopback Mongo). Prepare patched Node24.x and verified package manager distributions separately.



Admin (pnpm9.12.2 from packageManager):

```

corepack prepare pnpm@9.12.2 --activate

pnpm install --lockfile-only --ignore-scripts --registry=https://registry.npmjs.org

```

Client (pnpm9.15.0 from packageManager):

```

corepack prepare pnpm@9.15.0 --activate

pnpm install --lockfile-only --ignore-scripts --registry=https://registry.npmjs.org

```

Then inspect each entire lock diff for intended DOM test packages and peer graph only, expected Next/Admin16.4.5 preservation, unexpected URL/git/file dependencies, integrity/signature evidence, lifecycle/native binaries and advisory findings. Resolve peer/engine mismatches; do not suppress them. After approval, in each frontend:

```

pnpm install --frozen-lockfile --ignore-scripts --registry=https://registry.npmjs.org

pnpm audit --registry=https://registry.npmjs.org

```

API has no packageManager field; choose npm/package-lock for this handoff, in its isolated copy:

```

npm install --package-lock-only --ignore-scripts --registry=https://registry.npmjs.org --no-audit --no-fund

```

Inspect root Vite declaration, peer graph, engines, resolutions and integrity before:

```

npm ci --ignore-scripts --registry=https://registry.npmjs.org --no-audit --no-fund

npm audit --registry=https://registry.npmjs.org

```

API validation uses npm/package-lock only. Do not use its stale alternate pnpm/bun locks. No lockfile is currently certified up to date.



Native compiler/esbuild/Rolldown/Sharp/Next packages can require reviewed platform binaries or individual lifecycle steps. Do not enable all scripts or remove neverBuiltDependencies merely to pass a build. Review and authorize exact artifacts/commands in the isolated environment, then record them. API lint script has --fix; future validation must use npm exec -- eslint src test (without --fix), not npm run lint. Other future checks follow validation-sequence.md; use explicit non-browser unit/DOM paths. There are mixed frontend node:test and Vitest suites; run each with its intended runner, not by weakening include/assertion rules.



## Evidence sources (static reads)



- https://github.com/mridha-rakib/beforelisted-admin/blob/c0a00c6951542122659841b857cd8e008d93c2ac/package.json

- https://github.com/mridha-rakib/beforelisted-admin/blob/c0a00c6951542122659841b857cd8e008d93c2ac/postcss.config.mjs (blob3ecb5a9964e784f1242b821d057804a552f8acbb)

- https://github.com/mridha-rakib/beforelisted-client/blob/f5ed49d47309aa43338180b390b41bfe02218df4/init (prefix only; blob5c303423ec5cd883acec799d3e27c236f50cc283; not a known-good whole file)

- https://github.com/vercel/next.js/blob/canary/packages/create-next-app/templates/app-tw/ts/postcss.config.mjs (retrieved blob61e36849cf7cfa9f1f71b4a3964a4953e3e243d3)

- https://tailwindcss.com/docs/installation/using-postcss

- https://registry.npmjs.org/vitest/3.2.6 and /5.0.5; https://registry.npmjs.org/vite/8.3.4; https://registry.npmjs.org/jsdom/26.1.0; https://registry.npmjs.org/@testing-library%2freact/16.3.0; https://registry.npmjs.org/@testing-library%2fdom/10.4.1



No compromised Section5 remote heads were used. Independently retrieving a file verifies availability/content comparison, not account, history or host trust. No further infrastructure provisioning was attempted.



## Still blocked/unverified



Trusted execution environment remains unavailable. All tests/types/lint/builds, native dependency/security audits, true MongoDB transaction/concurrency behavior and combined integration acceptance remain unexecuted. Historical Client hook-rule lint failures/API match scoring remain separate baseline reports, not current reproduced failures. Section11 deferred checklist/R223908/JWT rollout and complex extraction remain open. Legacy ownership records, outbox keys/indexes/recovery/retention/operator evidence and primary retry duplication remain operational concerns. Broadcast guard and unregistered renewal job were not touched. Postmark approval/unsubscribe one-click/webhook requirements, six DocuSign test agreements, storage/report verification and product sign-off remain external blockers. No production readiness or workstation-security claim is made.

