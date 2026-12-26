// The public tracker supplies explicit next actions, never the job description.
export function jobTodos(state) {
  return state.jobs
    .filter(
      (j) =>
        !j.is_archived &&
        j.next_action?.trim() &&
        !["abandoned", "rejected", "offer"].includes(j.status),
    )
    .map((j) => ({
      id: j.id,
      action: j.next_action,
      title: [j.next_action, j.company, j.role].filter(Boolean).join(" · "),
      deadline: [
        "applied",
        "waiting_for_response",
        "assessment",
        "interviewing",
      ].includes(j.status)
        ? ""
        : j.deadline,
    }));
}
