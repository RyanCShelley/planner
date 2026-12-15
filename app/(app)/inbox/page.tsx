import { redirect } from "next/navigation";

// There is no Inbox any more (Ryan, 2026-12-15): Helm is the hub, and a task with no date is in Tasks under No date.
export default function InboxPage() {
  redirect("/helm");
}
