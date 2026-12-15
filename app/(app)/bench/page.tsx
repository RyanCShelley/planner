import { redirect } from "next/navigation";

// Notes became Notebooks (Phase 5, 2026-12-15).
export default function BenchPage() {
  redirect("/notebooks");
}
