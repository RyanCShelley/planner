import { redirect } from "next/navigation";

// Tasks is the page at /actions (Today is its default filter).
export default function TasksPage() {
  redirect("/actions");
}
