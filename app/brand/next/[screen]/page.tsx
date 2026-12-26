"use client";
// Prototype only (not for merge): clickable mockups of the simplified Helm with sample content.
import { use } from "react";
import { ProjectPage, Projects, WeeklyCheck } from "./projects";
import { useRouter } from "next/navigation";
import { LifePlan } from "./cards";
import { Decks } from "./decks";
import { SettingsScreen, Skipper, Today } from "./rest";
import { DEVOTIONAL, Talk } from "./talk";
import { Tasks } from "./tasks";

export default function Page({ params }: { params: Promise<{ screen: string }> }) {
  switch (use(params).screen) {
    case "tasks": return <Tasks />;
    case "projects": return <Projects />;
    case "project": return <ProjectPage />;
    case "project-discipline": return <ProjectPage preset="Lead family worship every day" />;
    case "check": return <WeeklyCheck />;
    case "check-next": return <WeeklyCheck at={2} />;
    case "skipper": return <Skipper />;
    case "decks": return <Decks />;
    case "life-plan": return <LifePlan />;
    case "life-plan-edit": return <LifePlan editing="l0" />;
    case "settings": return <SettingsScreen />;
    case "talk": return <TalkScreen />;
    default: return <Today />;
  }
}

function TalkScreen() {
  const router = useRouter();
  const back = () => router.push("/brand/next/skipper");
  return <Talk title="Skipper" lines={DEVOTIONAL} onClose={back} onDone={back} />;
}
