import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import { createBinding, For } from "ags"
import { execAsync } from "ags/process"
import { createPoll } from "ags/time"
import GLib from "gi://GLib?version=2.0"
import Hyprland from "gi://AstalHyprland"

const USAGE_POLL_INTERVAL_MS = 5 * 60 * 1000
const AGY_BIN =
  GLib.find_program_in_path("agy") ??
  GLib.build_filenamev([GLib.get_home_dir(), ".local", "bin", "agy"])

type UsageBucket = {
  id?: string
  remaining_fraction?: number
}

type UsagePayload = {
  command?: {
    data?: {
      groups?: Array<{
        buckets?: UsageBucket[]
      }>
    }
  }
}

function parseGeminiWeeklyUsage(stdout: string): string | null {
  const payload = JSON.parse(stdout) as UsagePayload
  const groups = payload.command?.data?.groups ?? []
  for (const group of groups) {
    const bucket = group.buckets?.find((b) => b.id === "gemini-weekly")
    if (typeof bucket?.remaining_fraction === "number") {
      const percent = Math.round(
        Math.min(1, Math.max(0, bucket.remaining_fraction)) * 100,
      )
      return `${percent}%`
    }
  }
  return null
}

let usageFetchInFlight = false

async function fetchGeminiWeeklyUsage(prev: string): Promise<string> {
  if (usageFetchInFlight) return prev
  usageFetchInFlight = true
  try {
    const stdout = await execAsync([AGY_BIN, "usage", "--json"])
    return parseGeminiWeeklyUsage(stdout) ?? prev
  } catch (error) {
    console.error(error)
    return prev
  } finally {
    usageFetchInFlight = false
  }
}

const geminiWeeklyUsage = createPoll(
  "",
  USAGE_POLL_INTERVAL_MS,
  fetchGeminiWeeklyUsage,
)

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

function formatDate() {
  const now = new Date()
  return `${WEEKDAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]}`
}

function formatTime() {
  const now = new Date()
  const hours = String(now.getHours()).padStart(2, "0")
  const minutes = String(now.getMinutes()).padStart(2, "0")
  return `${hours}:${minutes}`
}

function Workspaces() {
  const hypr = Hyprland.get_default()

  if (!hypr) {
    return (
      <box
        class="Workspaces"
        orientation={Gtk.Orientation.HORIZONTAL}
        valign={Gtk.Align.CENTER}
      />
    )
  }

  const workspaces = createBinding(
    hypr,
    "workspaces",
  )((list) => list.filter((ws) => ws.id > 0).sort((a, b) => a.id - b.id))
  const focusedId = createBinding(hypr, "focusedWorkspace", "id")

  return (
    <box
      class="Workspaces"
      orientation={Gtk.Orientation.HORIZONTAL}
      valign={Gtk.Align.CENTER}
    >
      <For each={workspaces} id={(ws) => ws.id}>
        {(ws) => (
          <button
            class={focusedId((id) => (id === ws.id ? "current" : ""))}
            canFocus={false}
            focusOnClick={false}
            valign={Gtk.Align.CENTER}
            onClicked={() =>
              execAsync([
                "hyprctl",
                "dispatch",
                `hl.dsp.focus({ workspace = ${ws.id} })`,
              ]).catch(console.error)
            }
          >
            <label label={String(ws.id)} />
          </button>
        )}
      </For>
    </box>
  )
}

function GeminiUsage() {
  return (
    <label
      class="Usage"
      label={geminiWeeklyUsage}
      visible={geminiWeeklyUsage((value) => value.length > 0)}
      valign={Gtk.Align.CENTER}
    />
  )
}

function Clock() {
  const date = createPoll(formatDate(), 1000, formatDate)
  const time = createPoll(formatTime(), 1000, formatTime)

  return (
    <box
      class="Clock"
      orientation={Gtk.Orientation.HORIZONTAL}
      spacing={8}
      valign={Gtk.Align.CENTER}
    >
      <label class="Date" label={date} valign={Gtk.Align.CENTER} />
      <label class="Time" label={time} valign={Gtk.Align.CENTER} />
    </box>
  )
}

export default function Bar(gdkmonitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor

  return (
    <window
      visible
      name="bar"
      class="Bar"
      namespace="bar"
      gdkmonitor={gdkmonitor}
      exclusivity={Astal.Exclusivity.EXCLUSIVE}
      anchor={TOP | LEFT | RIGHT}
      application={app}
    >
      <centerbox
        class="Panel"
        orientation={Gtk.Orientation.HORIZONTAL}
        cssName="centerbox"
      >
        <box
          $type="start"
          class="Start"
          orientation={Gtk.Orientation.HORIZONTAL}
          valign={Gtk.Align.CENTER}
        >
          <Workspaces />
        </box>
        <box $type="center" hexpand />
        <box
          $type="end"
          class="End"
          orientation={Gtk.Orientation.HORIZONTAL}
          spacing={8}
          valign={Gtk.Align.CENTER}
        >
          <GeminiUsage />
          <Clock />
        </box>
      </centerbox>
    </window>
  )
}
