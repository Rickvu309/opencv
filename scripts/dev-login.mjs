const email = process.argv[2]

if (!email?.includes("@")) {
  console.error("usage: pnpm dev-login <email>")
  process.exit(2)
}

console.error("log-in does not exist yet: it arrives with the log-in PR")
process.exit(1)
