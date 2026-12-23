'use client';

import React, { useRef, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import Header from '@/components/layout/Header';
import BottomNav from '@/components/layout/BottomNav';
import AccessDenied from '@/components/common/AccessDenied';
import { isPublicAuthRoute } from '@/shared/config/navigation';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { currentRole, isAuthReady, isAuthenticated } = useApp();
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const isAuthPage = isPublicAuthRoute(pathname);

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);

  useEffect(() => {
    if (!isAuthPage && isAuthReady && !isAuthenticated) {
      router.replace('/login');
    }
  }, [isAuthPage, isAuthReady, isAuthenticated, router]);

  if (isAuthPage) {
    return <main className="min-h-screen w-full">{children}</main>;
  }

  if (!isAuthReady || !isAuthenticated) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
        <Loader2 className="w-6 h-6 animate-spin text-[#085078] dark:text-cyan-400" />
        <p className="text-xs font-medium">
          {!isAuthReady ? 'Verificando sessão...' : 'Redirecionando para o login...'}
        </p>
      </div>
    );
  }

  const isEstudanteRoute = pathname.startsWith('/estudante');
  const isCoordenadorRoute = pathname.startsWith('/coordenador') || pathname.startsWith('/analytics');
  const isAdminRoute = pathname.startsWith('/admin') || pathname.startsWith('/auditoria');

  const isDenied =
    (isEstudanteRoute && currentRole !== 'ESTUDANTE' && currentRole !== 'SUPERADMIN') ||
    (isCoordenadorRoute && currentRole !== 'COORDENADOR' && currentRole !== 'SUPERADMIN') ||
    (isAdminRoute && currentRole !== 'SUPERADMIN');

  const requiredRoleLabel = isEstudanteRoute
    ? 'Aprendiz / Estudante'
    : isCoordenadorRoute
    ? 'Coordenador de Curso / RH'
    : 'Super Administrador';

  return (
    <div
      id="main-scroll-container"
      ref={scrollContainerRef}
      className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 transition-colors duration-200"
    >
      <Header />
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 md:px-8 py-6 pb-24 md:pb-8">
        {isDenied ? <AccessDenied requiredRoleName={requiredRoleLabel} /> : children}
      </main>
      <BottomNav />
    </div>
  );
}
