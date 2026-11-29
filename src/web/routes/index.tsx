import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/")({
  component: () => (
    <main>
      <h1>opencv</h1>
    </main>
  ),
})
