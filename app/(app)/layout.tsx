import { HelmHeader } from "@/components/helm-header";
import { Sidebar, TabBar } from "@/components/nav";
import { Toast } from "@/components/toast";
import { CelebrateHost } from "@/components/celebrate-host";
import { ResetsSheet } from "@/components/resets-sheet";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-bg text-text overflow-x-clip">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <HelmHeader />
        <main className="min-w-0 flex-1 p-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))] md:p-8">{children}</main>
      </div>
      <TabBar />
      <Toast />
      <CelebrateHost />
      <ResetsSheet />
    </div>
  );
}
