// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, test } from "vitest"
import { Button } from "./button.tsx"
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "./menu.tsx"

afterEach(cleanup)

function JobMenu() {
  return (
    <Menu>
      <MenuTrigger render={<Button>Job menu</Button>} />
      <MenuPopup>
        <MenuItem>Open</MenuItem>
        <MenuItem>Move to</MenuItem>
        <MenuItem>Pin to bottom bar</MenuItem>
        <MenuItem>Copy link</MenuItem>
        <MenuSeparator />
        <MenuItem>Not now</MenuItem>
        <MenuItem>Delete</MenuItem>
      </MenuPopup>
    </Menu>
  )
}

async function openWithKeyboard() {
  const user = userEvent.setup()
  render(<JobMenu />)
  const trigger = screen.getByRole("button", { name: "Job menu" })
  await user.tab()
  expect(document.activeElement).toBe(trigger)
  await user.keyboard("{ArrowDown}")
  await screen.findByRole("menu")
  return { user, trigger }
}

const item = (name: string) => screen.getByRole("menuitem", { name })
const focused = (name: string) => waitFor(() => expect(document.activeElement).toBe(item(name)))

describe("Menu", () => {
  test("arrow keys move through the items and wrap", async () => {
    const { user } = await openWithKeyboard()
    await focused("Open")

    await user.keyboard("{ArrowDown}")
    await focused("Move to")
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}")
    await focused("Not now")
    await user.keyboard("{ArrowUp}")
    await focused("Copy link")
    await user.keyboard("{End}")
    await focused("Delete")
    await user.keyboard("{ArrowDown}")
    await focused("Open")
  })

  test("typing a letter jumps to the matching item", async () => {
    const { user } = await openWithKeyboard()
    await focused("Open")

    await user.keyboard("co")
    await focused("Copy link")
  })

  test("Escape closes the menu and returns focus to the trigger", async () => {
    const { user, trigger } = await openWithKeyboard()
    await focused("Open")

    await user.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull())
    expect(document.activeElement).toBe(trigger)
  })
})
