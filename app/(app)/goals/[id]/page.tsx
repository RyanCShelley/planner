"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useGoals } from "@/lib/data";

/** Goals live on their project now. Old goal links land on the project, or on Projects. */
export default function GoalRedirect() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { goals, loading } = useGoals();
  const goal = goals.find((g) => g.id === id);
  useEffect(() => {
    if (loading) return;
    router.replace(goal?.project_id ? `/projects/${goal.project_id}` : "/projects");
  }, [goal, loading, router]);
  return null;
}
