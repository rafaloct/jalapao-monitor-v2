'use client';

import { useState } from 'react';
import { TopBar } from '@/components/TopBar';
import { PlacesTab } from '@/components/PlacesTab';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { BackupModal } from '@/components/BackupModal';

export default function DashboardPage() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [showBackup, setShowBackup] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-jalapao-ground text-jalapao-text">
      <TopBar
        onRefresh={() => setRefreshKey((k) => k + 1)}
        onOpenBackup={() => setShowBackup(true)}
        refreshing={refreshing}
      />

      <main
        id="conteudo-principal"
        className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 min-h-[calc(100vh-4rem)]"
      >
        <PlacesTab key={refreshKey} onRefreshingChange={setRefreshing} />
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />

      {showBackup && <BackupModal onClose={() => setShowBackup(false)} />}
    </div>
  );
}
