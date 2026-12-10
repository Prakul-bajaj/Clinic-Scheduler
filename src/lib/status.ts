import type { AppointmentStatus } from "@/types/database";

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  checked_in: "Checked in",
  completed: "Completed",
  no_show: "No show",
  cancelled: "Cancelled",
};

/** Semantic status colours, shared by tables, dashboard, timeline and charts. */
export const STATUS_TONE: Record<AppointmentStatus, "slate" | "blue" | "green" | "amber" | "red" | "teal"> = {
  requested: "amber",
  confirmed: "blue",
  checked_in: "teal",
  completed: "green",
  no_show: "red",
  cancelled: "slate",
};

/** Single-hue-per-status palette for charts (kept in step with the badge tones). */
export const STATUS_COLOR: Record<AppointmentStatus, string> = {
  requested: "#f59e0b",
  confirmed: "#3b82f6",
  checked_in: "#14b8a6",
  completed: "#22c55e",
  no_show: "#ef4444",
  cancelled: "#94a3b8",
};

export const ALL_STATUSES = Object.keys(STATUS_LABEL) as AppointmentStatus[];
