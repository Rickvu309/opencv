const fixture = process.argv[2]

if (!fixture) {
  console.error("usage: pnpm seed <fixture>")
  process.exit(2)
}

console.error(`no fixture "${fixture}": fixtures arrive with the first PR that needs data`)
process.exit(1)
