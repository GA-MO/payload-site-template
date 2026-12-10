# Figma cache (untracked)

Everything else in this folder is a local cache pulled from Figma via the
`framelink-figma` MCP server (see `.mcp.json`): raw node JSON, token dumps,
screenshots, exported assets. It is large and regenerable, so `.gitignore`
excludes `design/figma/*` — this README is the one tracked file.

**The design system document itself lives one level up, at
`design/DESIGN-SYSTEM.md`, and IS tracked.** Keep it that way. Ignoring the whole
`design/` folder to keep a multi-hundred-megabyte cache out of git also throws
away the only written record of the design system — it then exists on exactly one
laptop.

Suggested layout:

```
design/figma/
  tokens.raw.json        # variable/style dump
  *.metadata.md          # node ids per screen or component
  screenshots/           # reference renders
  raw/                   # raw node JSON
  incoming/              # new exports from the designer, before triage
```
