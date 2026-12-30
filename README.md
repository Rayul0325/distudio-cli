# distudio-cli

**Zero-dependency Discord server management CLI, local socket API, MCP server, and self-hosted bot tool** — Open-Core release from [DIStudio](https://distudio.xyz).

외부 npm 의존성 없이 **Node.js 22.13+**만으로 동작하는 디스코드 서버 설계·관리 도구입니다.
`distudio.xyz`에 연결해 쓸 수도 있고, **내 디스코드 봇 토큰만으로 완전 자체 호스팅(standalone)**으로 서버를 설계·적용·되돌리기·관리할 수도 있습니다.

---

## Features / 주요 기능

- **Zero dependencies**: Runs directly on Node.js 22.13+ (`node program/distudio.mjs`), no `npm install` required.
- **Self-hosted standalone mode (`connect --bot`)**: Manage Discord servers directly with your own bot token — no external SaaS required. Tokens are stored in your OS credential vault (macOS Keychain / Windows Credential Manager), never in plaintext JSON.
- **Per-server safety levels (`allow`)**: Gate each guild individually (`off | read | draft | apply | risky`). Risky changes ask the server owner for a `✅` approval message in Discord before executing.
- **Three surfaces from one core (`core/`)**:
  - **CLI**: `distudio <group> <action> --flags` (JSON stdout/stderr)
  - **Local Socket API**: `distudio serve`
  - **MCP over stdio**: `distudio mcp` (compatible with Claude, Codex, ChatGPT, and other MCP clients; agent guide in `skills/distudio/SKILL.md`)
- **20+ command groups**: `server`, `design`, `backup`, `apply` (`plan`/`run`/`status`/`history`/`undo`), `archive`, `permission` (`explain`), `member`, `bot`, `settings`, `automod`, `welcome`, `invite`, `webhook`, `event`, `emoji`, `stats`, `log`, `template`, `hub`, `market`, `community`.

---

## Quickstart / 빠른 시작

### Requirements
- Node.js `>= 22.13.0`

### Run directly / 바로 실행
```bash
git clone https://github.com/Rayul0325/distudio-cli.git
cd distudio-cli
node program/distudio.mjs help
```

Or link globally as `distudio`:
```bash
npm link
distudio help
```

### 1) Self-hosted mode with your own Discord bot (내 봇으로 혼자 쓰기)
```bash
# Store your Discord bot token in the OS vault (Keychain / Credential Manager)
distudio connect --bot

# Enable a specific Discord server and set its permission level
distudio allow --server <GUILD_ID> --level apply
# Levels: off | read | draft | apply | risky

# Check status and list servers
distudio status
distudio server list

# Read, plan, apply, or undo server designs
distudio design read --server <GUILD_ID>
distudio apply plan --server <GUILD_ID> --draft <DRAFT_ID>
distudio apply run --server <GUILD_ID> --plan <PLAN_ID>
distudio apply undo --server <GUILD_ID> --apply <APPLY_ID>
```

### 2) Connected mode with DIStudio (distudio.xyz 연결)
```bash
distudio connect --site https://distudio.xyz
distudio status
```

### 3) Local Socket API & MCP Server
```bash
# Start local socket API
distudio serve

# Start MCP server over stdio (for AI coding agents)
distudio mcp
```

See [`skills/distudio/SKILL.md`](skills/distudio/SKILL.md) for AI agent instructions and [`program/작업-폴더.md`](program/작업-폴더.md) for local workspace & vault details.

---

## Repository Layout / 구조

```
.
├── core/                  # Pure domain rules (zero external imports, ports.d.ts)
│   └── features/          # Single source of truth for all CLI / API / MCP actions
├── program/               # CLI, local socket API, MCP stdio server, OS vault
│   └── distudio.mjs       # Main executable entrypoint
├── skills/distudio/       # Agent skill guide (SKILL.md)
└── scripts/core/          # Standalone core self-test (alone.mjs)
```

Verify the standalone core self-test:
```bash
npm test
# or: node scripts/core/alone.mjs
```

---

## License

Licensed under the [Apache License 2.0](LICENSE).
