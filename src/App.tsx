import { Workspace } from './components/layout/Workspace';
import { LoginScreen } from './components/auth/LoginScreen';
import { BrandMark } from './components/ui/BrandMark';
import { useAuth } from './hooks/useAuth';

export default function App() {
  const {
    authStatus,
    isLoading,
    isSubmitting,
    error,
    clearError,
    login,
    register,
    setupEvaluator,
    logout,
    markUnauthenticated,
  } = useAuth();

  if (isLoading && !authStatus) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center gap-3 bg-[#06070B] text-[#8E98AC]">
        <BrandMark size={28} />
        <p className="text-xs tracking-wide">Verifying studio session…</p>
      </div>
    );
  }

  if (!authStatus?.authenticated || !authStatus.user) {
    return (
      <LoginScreen
        setupRequired={Boolean(authStatus?.setupRequired)}
        isSubmitting={isSubmitting}
        error={error}
        onClearError={clearError}
        onLogin={login}
        onRegister={register}
        onSetup={setupEvaluator}
      />
    );
  }

  return (
    <Workspace
      user={authStatus.user}
      onLogout={logout}
      onUnauthorized={markUnauthenticated}
    />
  );
}

