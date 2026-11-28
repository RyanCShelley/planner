import { HelmHeader } from "@/components/helm-header";
import { Sidebar, TabBar } from "@/components/nav";
import { Toast } from "@/components/toast";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-bg text-text">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <HelmHeader />
        <main className="min-w-0 flex-1 p-5 pb-28 md:p-8">{children}</main>
      </div>
      <TabBar />
      <Toast />
    </div>
  );
}
