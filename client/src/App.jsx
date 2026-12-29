import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import LoginScreen from './components/LoginScreen';
import Layout from './components/Layout';
import DashboardPage from './pages/DashboardPage';
import ProgressPage from './pages/ProgressPage';
import HistoryPage from './pages/HistoryPage';
import StudyHubPage from './pages/StudyHubPage';
import GamesPage from './pages/GamesPage';
import MockQuizPage from './pages/MockQuizPage';
import QuestionSetsPage from './pages/QuestionSetsPage';
import QuotingSessionPage from './pages/QuotingSessionPage';
import ChannelsPage from './pages/ChannelsPage';
import SchedulePage from './pages/SchedulePage';
import RuleManualPage from './pages/RuleManualPage';
import UpciLivePage from './pages/UpciLivePage';

function AppShell() {
  const { currentUser, authLoading, activeTab } = useApp();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center text-slate-400 text-sm font-semibold">
        Restoring Sword Drills session...
      </div>
    );
  }

  if (!currentUser) {
    return <LoginScreen />;
  }

  const isCoachRestrictedTab =
    currentUser.role === 'coach' && (activeTab === 'study' || activeTab === 'games');

  return (
    <Layout>
      {(activeTab === 'dashboard' || isCoachRestrictedTab) && <DashboardPage />}
      {activeTab === 'progress' && <ProgressPage />}
      {activeTab === 'history' && ['parent', 'coach'].includes(currentUser.role) && <HistoryPage />}
      {activeTab === 'study' && currentUser.role !== 'coach' && <StudyHubPage />}
      {activeTab === 'games' && currentUser.role !== 'coach' && <GamesPage />}
      {activeTab === 'questionsets' && <QuestionSetsPage />}
      {activeTab === 'mockquiz' && <MockQuizPage />}
      {activeTab === 'quoting' && <QuotingSessionPage />}
      {activeTab === 'channels' && <ChannelsPage />}
      {activeTab === 'upcilive' && <UpciLivePage />}
      {activeTab === 'schedule' && <SchedulePage />}
      {activeTab === 'rules' && <RuleManualPage />}
    </Layout>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
