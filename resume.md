---
# The Resume page (/resume.html). Everything here is in English.
# Experience, Education, Talks, Writing and Projects come from the lists below;
# Writing also lists this blog's tech posts on its own. An empty list hides
# its tab. "OSS Contribution" links to the page of merged pull requests (pr-wall.html).

name: Fu-Chuan Chung
tagline: ""   # one line under the name, e.g. what you do · where you are
about: ""     # two or three sentences about you

links:
  - { label: GitHub, url: "https://github.com/jeffoodchain" }
  - { label: Medium, url: "https://medium.com/@food-chain" }
  - { label: X, url: "https://x.com/jeffoodchain" }
  - { label: Telegram, url: "https://t.me/jeffoodchain" }
  - { label: Email, url: "mailto:cfc.dev009@gmail.com" }

# Experience, newest first.
#   - role: Software Engineer
#     org: Company or team
#     url: https://...            # the org's site (optional)
#     when: 2024 – now            # free text
#     about: One sentence on the role.   # optional
#     points:                     # optional bullets; [text](url) makes a link
#       - What you did, and what came of it.
experience:
  - role: Protocol Fellow, Prysm consensus client
    org: Ethereum Protocol Fellowship (Cohort 7)
    url: https://github.com/eth-protocol-fellows/cohort-seven
    when: Jun 2026 – Nov 2026
    about: Built light-client backfill for Prysm, the Ethereum consensus client in Go.
    points:
      - Built it end to end, from an import pipeline and bbolt storage to serving the data over REST and libp2p.
      - Profiled the collector and cut full-history collection from about 300 h to 29 h on the same machines, with byte-identical output.
      - Replayed 409,600 mainnet epochs (about 20 GiB) with a parallel collector that checks every block’s state root.
  - role: Open-source contributor
    org: Flyte, Lodestar, Apache datasketches-rust, zeam
    url: pr-wall.html
    when: Jan 2026 – Dec 2026
    points:
      - "Flyte: emitted action events as Kubernetes Events, so lineage, alerting and cost tools can react to runs without a message broker ([#8116](https://github.com/flyteorg/flyte/pull/8116))."
      - "Flyte: made run-level service accounts reach task pods, through a new CRD field, inheritance by child actions and a project setting; tasks on EKS had been failing on their first S3 access ([#8414](https://github.com/flyteorg/flyte/pull/8414))."
      - "flyte-sdk: fixed long-lived Python processes running stale code after files were edited ([#1508](https://github.com/flyteorg/flyte-sdk/pull/1508))."
      - "Lodestar: exposed 20+ native state methods to Node.js through N-API, and fuzzed BLS operations with AFL++."
      - "Apache datasketches-rust: KLL and REQ sketch work in Rust."
  - role: Software Engineer
    org: Tokamak Network
    url: https://tokamak.network
    when: Jul 2025 – Jan 2026
    points:
      - Built sybil-resistant backend defences against malicious traffic and node spoofing, with Circom and snarkjs.
      - Wrote unit, integration and property-based tests (Mocha, fast-check) to reproduce edge cases before release.
      - Rust caching that made the zk-SNARK system twice as fast.
  - role: Contributor, Ethereum Foundation grant
    org: zkmopro
    url: https://github.com/zkmopro
    when: 2024 – 2025
    about: GPU acceleration for proving on phones. Benchmarked GPU algorithms and tuned low-level Metal APIs on iOS.
  - role: Software Engineer Intern
    org: Nethermind
    url: https://www.nethermind.io
    when: Jul 2024 – Oct 2024
    points:
      - Built a GPU backend for ZK compute and checked it against CPU baselines for correctness and speed.
      - Wrote low-level Rust bindings to Apple Metal; about 2.6x faster than the CPU on an M1 Pro.
  - role: Software Developer Intern
    org: Create Intelligence Inc.
    url: https://pavilion.taicca.tw/company/create-intelligence-inc/
    when: 2023 · 6 months
    about: Built a monitoring system for an e-commerce backend, checking that transactions really reached the server and keeping watch on the servers.
  - role: Technical Writer
    org: SWF Lab
    url: https://medium.com/swf-lab
    when: 2022 – 2023
    about: Wrote about Ethereum, zero-knowledge proofs and cross-chain protocols while still a student.

# Education, newest first (same fields as Experience: role is the degree).
education:
  - role: MSc Software Development
    org: University of Glasgow
    when: Sep 2023 – Sep 2024
    about: "Thesis: zkVM-based privacy-preserving encryption."
  - role: BSc Plant Pathology and Microbiology
    org: National Taiwan University
    when: Sep 2019 – Jun 2023

# Talks, newest first.
#   - title: Talk title
#     event: Conference or meetup
#     date: 2026-08-09            # or just 2026-08
#     url: https://...            # the talk page (optional; else the title links to the video)
#     slides: https://...         # optional
#     video: https://...          # optional
#     about: One sentence on what the talk covers.   # optional
talks:
  - title: Light Client Backfill in Prysm
    event: Devcon 8, Mumbai
    date: Nov 2026
    video: https://streameth.org/devcon/devcon-8?tab=live&v=yt-2zRHfKYbGAs
  - title: My Experience Contributing to Flyte
    event: Open Source AI & Data Infra Meetup (Opensource4You campus tour), National Cheng Kung University
    date: Oct 2026
    video: https://www.youtube.com/live/VhKcBsLfpLM
    slides: https://docs.google.com/presentation/d/1g-IVB_vnHSDwwnFupKNTRTRw3Vs5S5XgX9cxvoqCrdQ/view
    about: How I started contributing to Flyte, what Flyte is and how Spotify uses it, and my work on CloudEvents egress to Kubernetes Events.
  - title: Intro of EIP-7702
    event: Taipei Ethereum Meetup
    date: Early 2025
    video: https://www.youtube.com/watch?v=pwPuqbcJG6U

# Articles written elsewhere (e.g. Medium), newest first.
#   - title: Article title
#     url: https://medium.com/...
#     date: 2025-03-14            # or just 2025-03
#     where: Medium               # optional
#     lang: zh                    # only for a Chinese article (optional)
#     about: One sentence on what it covers.   # optional
articles:
  - title: EIP-7702 Introduction
    url: https://medium.com/taipei-ethereum-meetup/eip-7702-introduction-11ac6195573f
    date: 2025-03-21
    where: Medium · Taipei Ethereum Meetup
  - title: How to use DappChef to enhance Solidity Skill?
    url: https://medium.com/swf-lab/how-to-use-dappchef-to-enhance-solidity-skill-e7f07591a2a5
    date: 2023-04-08
    where: Medium · SWF Lab
  - title: ZKPlayground Project Introduction
    url: https://medium.com/swf-lab/zkplayground-project-introduction-89634fe478b1
    date: 2023-02-08
    where: Medium · SWF Lab
  - title: ZKP — MACI
    url: https://medium.com/swf-lab/zkp-maci-990c530e6bb
    date: 2023-02-04
    where: Medium · SWF Lab
  - title: Cross-chain Transaction — HTLC
    url: https://medium.com/swf-lab/cross-chain-transaction-htlc-ba4f4342c67f
    date: 2022-12-01
    where: Medium · SWF Lab
  - title: Cross-chain Transaction — XY Protocol
    url: https://medium.com/swf-lab/cross-chain-transaction-xy-protocol-584cda0985b
    date: 2022-11-19
    where: Medium · SWF Lab
  - title: 初探 Ethereum
    url: https://medium.com/swf-lab/%E5%88%9D%E6%8E%A2-ethereum-80b2778b1eb2
    date: 2022-07-25
    where: Medium · SWF Lab
    lang: zh

# Projects, newest first.
#   - name: Project name
#     url: https://github.com/jeffoodchain/...
#     when: 2025 – 2026           # free text
#     role: Author / Maintainer   # optional
#     about: One or two sentences on what it is and what you did.
#     tags: [Rust, ZK]            # optional
projects:
  - name: techku
    url: https://techku-web.vercel.app
    role: Solo developer
    about: A daily-routine web app for habits and food logging that AI assistants can use.
    points:
      - An MCP server (JSON-RPC over Streamable HTTP, 14 tools) with scoped tokens, stored only as SHA-256 hashes.
      - Saw that users connect from chat assistants rather than IDEs, so added OAuth 2.1 sign-in with dynamic client registration and PKCE.
      - Designed and built solo with AI coding agents in a test-first loop, covered by 100+ Vitest and Playwright test files.
    tags: [Next.js, PostgreSQL, Claude API, Vercel, MCP]
  - name: Spill It
    url: https://spillit.club
    role: Co-founder
    about: A private newsletter platform.
    points:
      - Idempotent billing webhooks (Lemon Squeezy), applied inside PostgreSQL transactions, with recovery for unfinished checkouts.
      - Clerk sign-in and sign-up, kept in sync with the database through verified webhooks.
      - Club-settings APIs and forms, with validation, ownership checks and tests.
    tags: [PostgreSQL, Clerk, Lemon Squeezy]

---
