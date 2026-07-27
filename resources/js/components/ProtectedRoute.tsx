import { ReactNode, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';

interface ProtectedRouteProps {
  children: ReactNode;
  requiredPermission?: string;
}

const ProtectedRoute = ({ children, requiredPermission }: ProtectedRouteProps) => {
  const { user, loading, hasPermission } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const forbidden = !!user && !!requiredPermission && !hasPermission(requiredPermission);
  const setupDone = !!user?.organization?.onboarding_completed_at;
  const onSetupPage = window.location.pathname === '/setup';
  const needsSetupRedirect = !!user && !setupDone && !onSetupPage;
  const shouldLeaveSetupPage = !!user && setupDone && onSetupPage;

  useEffect(() => {
    if (!loading && !user) {
      navigate('/auth');
      return;
    }
    if (!loading && forbidden) {
      toast({
        title: "Access denied",
        description: "You don't have permission to view this page.",
        variant: "destructive",
      });
      navigate('/');
      return;
    }
    if (!loading && needsSetupRedirect) {
      navigate('/setup');
      return;
    }
    if (!loading && shouldLeaveSetupPage) {
      navigate('/');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, loading, forbidden, needsSetupRedirect, shouldLeaveSetupPage, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!user || forbidden || needsSetupRedirect || shouldLeaveSetupPage) {
    return null;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
