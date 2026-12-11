---
# The Resume page (/resume.html). Everything here is in English.
# Experience, Education, Talks, Writing and Projects come from the lists below;
# Writing also lists this blog's tech posts on its own. An empty list hides
# its tab. Contributions is a link to the PR Wall.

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
#     about: One or two sentences on what you did there.   # optional
experience:
  - role: Protocol Fellow, Prysm consensus client
    org: Ethereum Protocol Fellowship (Cohort 7)
    url: https://github.com/eth-protocol-fellows/cohort-seven
    when: Jun 2026 – Nov 2026
    about: Built light-client backfill for Prysm in Go. Replayed 409,600 mainnet epochs of light-client data, cut full-history collection from about 300 h to 29 h, and served the data over REST and libp2p.
  - role: Open-source contributor
    org: Lodestar, Apache datasketches-rust, zeam, Flyte
    url: pr-wall.html
    when: Jan 2026 – Nov 2026
    about: Native N-API bindings and fuzzing for Lodestar’s Zig library, KLL and REQ sketch fixes in Rust, and a code-bundle caching fix in Flyte’s Python workflows.
  - role: Software Engineer
    org: Tokamak Network
    url: https://tokamak.network
    when: Jul 2025 – Jan 2026
    about: Built sybil-resistant backend defences with Circom and snarkjs, test suites with Mocha and fast-check, and Rust caching that made the zk-SNARK system twice as fast.
  - role: Contributor, Ethereum Foundation grant
    org: zkmopro
    url: https://github.com/zkmopro
    when: 2024 – 2025
    about: GPU acceleration for proving on phones. Benchmarked GPU algorithms and tuned low-level Metal APIs on iOS.
  - role: Software Engineer Intern
    org: Nethermind
    url: https://www.nethermind.io
    when: Jul 2024 – Oct 2024
    about: Wrote a GPU backend for ZK compute with Rust bindings to Apple Metal, about 2.6x faster than the CPU on an M1 Pro.
  - role: Software Developer Intern
    org: Create Intelligens Inc.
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
    about: Took Operating Systems and Cryptography along the way.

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
  - name: Spill It
    url: https://spillit.club
    role: Co-founder
    about: A private newsletter platform. Built idempotent billing webhooks inside PostgreSQL transactions, Clerk sign-in kept in sync with the database, and the club-settings APIs and forms.
    tags: [PostgreSQL, Clerk, Lemon Squeezy]

---
