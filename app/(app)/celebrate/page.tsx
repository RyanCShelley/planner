import { redirect } from "next/navigation";

// Celebrate is gone (Ryan, 2026-12-25). Old bookmarks and Home Screen links land on Today.
export default function CelebratePage() {
  redirect("/helm");
}
