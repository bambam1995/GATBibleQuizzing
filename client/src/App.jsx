import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import LoginScreen from './components/LoginScreen';
import Layout from './components/Layout';
import DashboardPage from './pages/DashboardPage';
import ProgressPage from './pages/ProgressPage';
import StudyHubPage from './pages/StudyHubPage';
import GamesPage from './pages/GamesPage';
import MockQuizPage from './pages/MockQuizPage';
import QuestionSetsPage from './pages/QuestionSetsPage';
import QuotingSessionPage from './pages/QuotingSessionPage';
import ChannelsPage from './pages/ChannelsPage';
import SchedulePage from './pages/SchedulePage';
import RuleManualPage from './pages/RuleManualPage';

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

  return (
    <Layout>
      {activeTab === 'dashboard' && <DashboardPage />}
      {activeTab === 'progress' && <ProgressPage />}
      {activeTab === 'study' && <StudyHubPage />}
      {activeTab === 'games' && <GamesPage />}
      {activeTab === 'questionsets' && <QuestionSetsPage />}
      {activeTab === 'mockquiz' && <MockQuizPage />}
      {activeTab === 'quoting' && <QuotingSessionPage />}
      {activeTab === 'channels' && <ChannelsPage />}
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
