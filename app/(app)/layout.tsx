import { AppGuard } from "@/components/app-guard";
import { HelmHeader } from "@/components/helm-header";
import { MenuDrawer, Sidebar } from "@/components/nav";
import { OfflineBanner } from "@/components/offline-banner";
import { PhoneAskBar } from "@/components/ask-helm";
import { ReturnToToday } from "@/components/return-to-today";
import { Toast } from "@/components/toast";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppGuard>
      <div className="flex min-h-dvh bg-bg text-text overflow-x-clip">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <HelmHeader />
          <OfflineBanner />
          <main className="min-w-0 flex-1 p-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))] md:p-8">{children}</main>
        </div>
        <PhoneAskBar />
        <MenuDrawer />
        <Toast />
        <ReturnToToday />
      </div>
    </AppGuard>
  );
}
