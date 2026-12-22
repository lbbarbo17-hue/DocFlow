import {
  BarChart3,
  ClipboardCheck,
  FileSignature,
  FileText,
  HardDrive,
  History,
  LayoutGrid,
  Shield,
  UploadCloud,
  User,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { UserRole } from '@/lib/types';

export const PUBLIC_AUTH_ROUTES = new Set<string>([
  '/',
  '/landing',
  '/login',
  '/esqueceu-senha',
  '/esqueci-senha',
  '/recuperar-senha',
]);

export function isPublicAuthRoute(pathname: string): boolean {
  return PUBLIC_AUTH_ROUTES.has(pathname);
}

export interface NavItemConfig {
  label: string;
  href: string;
  icon: LucideIcon;
  hasAlert?: boolean;
  isHome?: boolean;
}

export function getHomeRouteForRole(role: UserRole): string {
  if (role === 'ESTUDANTE') return '/estudante';
  if (role === 'COORDENADOR') return '/coordenador';
  return '/admin';
}

export function getHeaderNavItems(role: UserRole, pendingDocsCount: number): NavItemConfig[] {
  if (role === 'COORDENADOR') {
    return [
      { label: 'Dashboard', href: '/coordenador', icon: LayoutGrid, isHome: true },
      { label: 'Aprendizes/Estagiários', href: '/coordenador/dossies', icon: FileText },
      { label: 'Solicitações', href: '/coordenador/solicitacoes', icon: ClipboardCheck },
      { label: 'Contratos', href: '/coordenador/contratos', icon: FileSignature },
      { label: 'Turmas', href: '/analytics', icon: BarChart3 },
      { label: 'Cadastro', href: '/coordenador/cadastro', icon: UserPlus },
    ];
  }
  if (role === 'SUPERADMIN') {
    return [
      { label: 'Controle Global', href: '/admin', icon: Shield, isHome: true },
      { label: 'Coordenadores', href: '/admin/coordenadores', icon: UserPlus },
      { label: 'Arquivos', href: '/admin/arquivos', icon: HardDrive },
      { label: 'Auditoria', href: '/auditoria', icon: History },
    ];
  }
  return [
    { label: 'Dashboard', href: '/estudante', icon: LayoutGrid, isHome: true },
    {
      label: 'Documentos',
      href: '/estudante/checklist',
      icon: FileText,
      hasAlert: pendingDocsCount > 0,
    },
    { label: 'Solicitações', href: '/estudante/solicitacoes', icon: ClipboardCheck },
    { label: 'Enviar Solicitados', href: '/estudante/enviar', icon: UploadCloud },
  ];
}

export function getBottomNavItems(role: UserRole, pendingDocsCount: number): NavItemConfig[] {
  if (role === 'COORDENADOR') {
    return [
      { label: 'Início', href: '/coordenador', icon: LayoutGrid, isHome: true },
      { label: 'Aprendizes', href: '/coordenador/dossies', icon: FileText },
      { label: 'Contratos', href: '/coordenador/contratos', icon: FileSignature },
      { label: 'Cadastro', href: '/coordenador/cadastro', icon: UploadCloud },
    ];
  }
  if (role === 'SUPERADMIN') {
    return [
      { label: 'Início', href: '/admin', icon: LayoutGrid, isHome: true },
      { label: 'Documentos', href: '/admin/arquivos', icon: FileText },
      { label: 'Equipe', href: '/admin/coordenadores', icon: UserPlus },
      { label: 'Perfil', href: '/perfil', icon: User },
    ];
  }
  return [
    { label: 'Início', href: '/estudante', icon: LayoutGrid, isHome: true },
    {
      label: 'Documentos',
      href: '/estudante/checklist',
      icon: FileText,
      hasAlert: pendingDocsCount > 0,
    },
    { label: 'Solicitações', href: '/estudante/solicitacoes', icon: ClipboardCheck },
    { label: 'Enviar', href: '/estudante/enviar', icon: UploadCloud },
  ];
}
