import { assert, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { STORAGE_KEYS } from "./lib/storage-keys";
import { renderSlot } from "./test-slot";
import { renderReadyInbox, defaultSidebarSettings, thread, loadInboxApp, sidebarSettings } from "./test-inbox";

await loadInboxApp();

function card(title: string) {
  const row = screen.getByText(title).closest<HTMLElement>("[data-parent-card]");
  assert(row);
  return row;
}

describe("Compact project display", () => {
  it("switches compact rows on this device without changing full cards or shared settings", async () => {
    const title = "A long thread title that should have its own line even with child controls";
    const settings = { ...defaultSidebarSettings, threadDisplay: "compact-all", keepPinnedThreadsFull: true };
    const rpc = {
      getSidebarSettings: () => settings,
      listProjectIconSettings: () => ({ projects: [] }),
    };
    renderReadyInbox({
      threads: [
        thread({ id: "parent", title }),
        thread({ id: "child", title: "Child thread", parentThreadId: "parent" }),
        thread({ id: "full", title: "Full card", isPinned: true }),
        thread({ id: "parked", title: "Parked thread" }),
      ],
      rpc: { ...rpc, listLifecycle: () => ({ rows: [{ threadId: "parked", parkedAt: Date.now() }] }) },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Parked (1)" }));
    const project = (name: string) => within(card(name)).getByText("bb");
    const view = renderSlot(sidebarSettings, {}, { rpc });
    const picker = await screen.findByRole<HTMLButtonElement>("combobox", { name: "Compact row layout" });
    function choose(name: string) {
      fireEvent.keyDown(picker, { key: "Enter" });
      fireEvent.click(screen.getByRole("option", { name }));
    }
    const key = STORAGE_KEYS.compactLayout.key;
    expect(localStorage.getItem(key)).toBeNull();
    expect(picker.value).toBe("shared");
    choose("Icons only");
    expect(localStorage.getItem(key)).toBe("icons");
    for (const name of [title, "Parked thread"]) {
      expect(card(name).classList.contains("h-8")).toBe(true);
      expect(card(name).querySelector("[data-letter]")).not.toBeNull();
      expect(project(name).className).toContain("sr-only");
      expect(within(card(name)).queryByText("·")).toBeNull();
    }
    expect(project("Full card").className).not.toContain("sr-only");

    choose("Two lines");
    expect(localStorage.getItem(key)).toBe("two-lines");
    for (const name of [title, "Parked thread"]) {
      const heading = within(card(name)).getByText(name);
      expect(card(name).className).toContain("grid-rows-2");
      expect(heading.className).toContain("truncate");
      expect(heading.parentElement).not.toBe(project(name).parentElement);
      expect(project(name).className).not.toContain("sr-only");
    }
    const toggle = within(card(title)).getByRole("button", { name: /^1 child thread/ });
    expect(project(title).parentElement?.contains(toggle)).toBe(true);
    fireEvent.click(toggle);
    expect(await screen.findByText("Child thread")).toBeDefined();
    expect(card("Full card").className).not.toContain("grid-rows-2");

    choose("Shared setting");
    expect(localStorage.getItem(key)).toBe("");
    expect(within(card(title)).getByText("·")).toBeDefined();
    view.lifecycle.unmount();
    expect(view.rpcCalls.some((call) => call.method === "updateSidebarSettings")).toBe(false);
  });

  it("restores two lines over a shared icon preference and respects a reset from another tab", async () => {
    const key = STORAGE_KEYS.compactLayout.key;
    localStorage.setItem(key, "two-lines");
    renderReadyInbox({
      threads: [thread({ title: "Pinned work", isPinned: true })],
      rpc: {
        getSidebarSettings: () => ({
          ...defaultSidebarSettings,
          threadDisplay: "compact-all",
          keepPinnedThreadsFull: false,
          compactProjectIconOnly: true,
        }),
      },
    });
    await waitFor(() => expect(card("Pinned work").className).toContain("grid-rows-2"));
    const row = card("Pinned work");
    const unpin = within(row).getByRole("button", { name: "Unpin Pinned work" });
    const project = () => within(row).getByText("bb");
    expect(project().parentElement?.contains(unpin)).toBe(true);
    localStorage.removeItem(key);
    fireEvent(window, new StorageEvent("storage", { key }));
    expect(row.className).toContain("h-8");
    expect(project().className).toContain("sr-only");
  });

  it.each(["full", "compact-working", "compact-all", "working-shelf"])(
    "updates project names without hiding icons or changing full cards (%s)",
    async (display) => {
      let settings = {
        ...defaultSidebarSettings,
        inactiveThreadsEnabled: false,
        threadDisplay: display === "working-shelf" ? "full" : display,
        workingShelf: display === "working-shelf",
        keepPinnedThreadsFull: true,
      };
      const view = renderReadyInbox({
        threads: [
          thread({ id: "working", title: "Working thread", indicator: "runtime", indicatorLabel: "Working" }),
          thread({ id: "pinned", title: "Full pinned thread", isPinned: true }),
          thread({ id: "parked", title: "Parked thread" }),
        ],
        projects: [{ id: "proj_1", name: "Sidebar project", isPersonal: false, href: "", settingsHref: "" }],
        rpc: {
          getSidebarSettings: () => settings,
          listLifecycle: () => ({ rows: [{ threadId: "parked", parkedAt: Date.now() }] }),
        },
      });
      fireEvent.click(await screen.findByRole("button", { name: "Parked (1)" }));
      const row = (title: string) => screen.getByText(title).closest("li")!;
      await waitFor(() => {
        expect(row("Working thread").querySelector(".h-8") !== null).toBe(display !== "full");
        expect(screen.getByText("Parked thread")).toBeDefined();
      });

      for (const compactProjectIconOnly of [true, false]) {
        settings = { ...settings, compactProjectIconOnly };
        await view.experimental_invalidateRpc(["sidebar-settings"]);
        await waitFor(() => {
          for (const title of ["Working thread", "Full pinned thread", "Parked thread"]) {
            const card = row(title);
            const iconOnly = compactProjectIconOnly && title === "Working thread" && display !== "full";
            expect(within(card).getByText("Sidebar project").classList.contains("sr-only")).toBe(iconOnly);
            expect(card.querySelector("[data-letter]")).not.toBeNull();
            if (iconOnly) expect(within(card).queryByText("·")).toBeNull();
            else if (title === "Parked thread") expect(within(card).getByText("·")).toBeDefined();
          }
        });
      }
    },
  );

  it("limits icon-only projects to Active, Pinned, and Working when all cards are compact", async () => {
    const now = Date.now();
    renderReadyInbox({
      threads: [
        thread({ id: "active", title: "Active thread", updatedAt: now }),
        thread({ id: "pinned", title: "Pinned thread", isPinned: true, updatedAt: now }),
        thread({ id: "working", title: "Working thread", indicator: "runtime", updatedAt: now }),
        thread({ id: "inactive", title: "Inactive thread", updatedAt: now - 7 * 60 * 60_000 }),
        thread({ id: "parked", title: "Parked thread", updatedAt: now }),
        thread({ id: "snoozed", title: "Snoozed thread", updatedAt: now }),
        thread({ id: "settled", title: "Settled thread", updatedAt: now }),
      ],
      projects: [{ id: "proj_1", name: "Sidebar project", isPersonal: false, href: "", settingsHref: "" }],
      rpc: {
        getSidebarSettings: () => ({
          ...defaultSidebarSettings,
          inactiveThreadsEnabled: true,
          threadDisplay: "compact-all",
          compactProjectIconOnly: true,
          workingShelf: true,
        }),
        listLifecycle: () => ({
          rows: [
            { threadId: "parked", parkedAt: now, settledAt: null, snoozedAt: null, snoozedUntil: null },
            { threadId: "snoozed", settledAt: null, snoozedAt: now, snoozedUntil: now + 86_400_000 },
            { threadId: "settled", settledAt: now, snoozedAt: null, snoozedUntil: null },
          ],
        }),
      },
    });
    for (const shelf of ["Inactive", "Parked", "Snoozed", "Settled"]) {
      const region = await screen.findByRole("region", { name: shelf });
      const collapsed = within(region).queryByRole("button", { expanded: false });
      if (collapsed) fireEvent.click(collapsed);
    }
    await waitFor(() => {
      for (const shelf of ["Active", "Pinned", "Working", "Inactive", "Parked", "Snoozed", "Settled"]) {
        const region = screen.getByRole("region", { name: shelf });
        const row = within(region).getByText(`${shelf} thread`).closest("li")!;
        const iconOnly = ["Active", "Pinned", "Working"].includes(shelf);
        expect(row.querySelector(".h-8")).not.toBeNull();
        expect(row.querySelector("[data-letter]")).not.toBeNull();
        expect(within(row).getByText("Sidebar project").classList.contains("sr-only")).toBe(iconOnly);
        expect(within(row).queryByText("·") !== null).toBe(!iconOnly);
      }
    });
  });
});
