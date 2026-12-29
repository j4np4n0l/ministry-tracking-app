export type FollowUpColor = "blue" | "green" | "yellow" | "orange" | "red" | "gray";

export type FollowUpStatus = {
  color: FollowUpColor;
  label: string;
  isOverdue: boolean;
};

export type FollowUpPerson = {
  bible_study: boolean;
  interest_status?: string | null;
  created_at: string;
  date_recorded?: string | null;
  last_visited: string | null;
};

function isAtLeastMonthsAgo(dateValue: string, months: number) {
  const [year, month, day] = dateValue.slice(0, 10).split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cutoff = new Date(today.getFullYear(), today.getMonth() - months, 1);
  const lastDayOfCutoffMonth = new Date(
    cutoff.getFullYear(),
    cutoff.getMonth() + 1,
    0
  ).getDate();
  cutoff.setDate(Math.min(today.getDate(), lastDayOfCutoffMonth));

  return date <= cutoff;
}

export function getFollowUpStatus(person: FollowUpPerson): FollowUpStatus {
  if (person.interest_status === "not_interested") {
    return { color: "gray", label: "Not Interested", isOverdue: false };
  }

  const referenceDate = person.last_visited ?? person.date_recorded ?? person.created_at;
  if (isAtLeastMonthsAgo(referenceDate, 12)) {
    return { color: "red", label: "Follow-up: 1+ year", isOverdue: true };
  }

  if (isAtLeastMonthsAgo(referenceDate, 6)) {
    return { color: "orange", label: "Follow-up: 6+ months", isOverdue: true };
  }

  if (isAtLeastMonthsAgo(referenceDate, 2)) {
    return { color: "yellow", label: "Follow-up: 2+ months", isOverdue: true };
  }

  if (!person.bible_study) {
    return { color: "blue", label: "Regular", isOverdue: false };
  }

  return {
    color: "green",
    label: person.last_visited ? "Bible study" : "Bible study: no visits yet",
    isOverdue: false,
  };
}

export const followUpColorHex: Record<FollowUpColor, string> = {
  blue: "#2563eb",
  green: "#16a34a",
  yellow: "#ca8a04",
  orange: "#ea580c",
  red: "#dc2626",
  gray: "#64748b",
};

export const followUpColorClasses: Record<FollowUpColor, string> = {
  blue: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  green: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  yellow: "bg-yellow-100 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-300",
  orange: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  red: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  gray: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};
