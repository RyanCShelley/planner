"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { ProjectWorkspace } from "@/components/projects/project-workspace";
import { useAreas, useGoals, useItems, useMilestones, useProjects } from "@/lib/data";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const { areas } = useAreas();
  const { projects, loading } = useProjects();
  const { goals } = useGoals();
  const { items: allItems, loading: itemsLoading } = useItems({ open: false, ideas: true });
  const { milestones } = useMilestones();

  const project = projects.find((x) => x.id === id);
  const goal = goals.find((g) => g.project_id === id);
  const projectItems = useMemo(() => allItems.filter((i) => i.project_id === id), [allItems, id]);
  const projectMilestones = useMemo(
    () => (goal ? milestones.filter((m) => m.goal_id === goal.id) : []),
    [milestones, goal],
  );

  if (!project) {
    return loading ? null : (
      <p className="text-sm text-muted">
        Project not found.{" "}
        <Link href="/projects" className="underline">
          All projects
        </Link>
      </p>
    );
  }

  return (
    <ProjectWorkspace
      project={project}
      goal={goal}
      areas={areas}
      items={projectItems}
      milestones={projectMilestones}
      itemsLoading={itemsLoading}
    />
  );
}
