'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '@/context/AppContext';
import { UserRole } from '@/lib/types';
import { ApiError, authApi, empresasApi, getTenantId } from '@/lib/api';
import PageBanner from '@/components/layout/PageBanner';
import EnterpriseSelect, { EnterpriseSelectOption } from '@/components/common/EnterpriseSelect';
import {
  UserPlus,
  Building2,
  ShieldCheck,
  Check,
  KeyRound,
  Eye,
  EyeOff,
  Briefcase,
  Mail,
  Shield,
  Search,
  Pencil,
  Trash2,
  X,
  Loader2,
} from 'lucide-react';

const defaultInstitutions = [
  'ETEC Politécnica de São Paulo',
  'FATEC São Paulo - Bom Retiro',
  'SENAI Roberto Simonsen',
  'IFSP - Instituto Federal de São Paulo',
];

export default function CadastrarCoordenadorPage() {
  const {
    availableInstitutions,
    instituicoes,
    empresas,
    systemUsers,
    createEmpresaInline,
    refreshBackendData,
    setToastMessage,
    setSystemUsers,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'COORDENADORES' | 'EMPRESAS'>('COORDENADORES');

  const institutionsList =
    availableInstitutions.length > 0 ? availableInstitutions : defaultInstitutions;

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [showSenha, setShowSenha] = useState(false);
  const [cargo, setCargo] = useState('Coordenador Acadêmico de Estágios');
  const [role, setRole] = useState<UserRole>('COORDENADOR');
  const [entitySelect, setEntitySelect] = useState('ETEC Politécnica de São Paulo');
  const [customEntity, setCustomEntity] = useState('');
  const [status, setStatus] = useState<'ATIVO' | 'INATIVO'>('ATIVO');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const roleOptions = useMemo<EnterpriseSelectOption[]>(
    () => [
      { value: 'COORDENADOR', label: 'Coordenador / RH' },
      { value: 'SUPERADMIN', label: 'Super Admin (Global)' },
    ],
    []
  );

  const statusOptions = useMemo<EnterpriseSelectOption[]>(
    () => [
      { value: 'ATIVO', label: 'Ativo' },
      { value: 'INATIVO', label: 'Inativo' },
    ],
    []
  );

  const entityOptions = useMemo<EnterpriseSelectOption[]>(
    () => [
      ...institutionsList.map((inst) => ({
        value: inst,
        label: inst,
        group: 'Instituições de Ensino / Polos',
      })),
      ...empresas.map((emp) => ({
        value: emp.razaoSocial,
        label: emp.nomeFantasia || emp.razaoSocial,
        keywords: `${emp.razaoSocial} ${emp.cnpj || ''}`,
        group: 'Empresas Parceiras (RH Concedente)',
      })),
      {
        value: '__CUSTOM__',
        label: '+ Digitar Outra Instituição ou Empresa...',
        group: 'Nova Entidade',
      },
    ],
    [institutionsList, empresas]
  );

  useEffect(() => {
    let isMounted = true;
    async function loadCoordinators() {
      try {
        const users = await authApi.listUsers();
        if (!isMounted) return;
        setSystemUsers((prev) => {
          const newUsers: typeof prev = [];
          users.forEach((u) => {
            if (u.perfil === 'COORDENADOR' && !prev.some((su) => su.email === u.email)) {
              newUsers.push({
                id: u.id,
                nome: u.nome,
                email: u.email,
                role: 'COORDENADOR',
                cargo: 'Coordenador Acadêmico de Estágios',
                instituicao: 'ETEC Politécnica de São Paulo',
                status: u.ativo ? 'ATIVO' : 'INATIVO',
                ultimoAcesso: 'Recentemente',
              });
            }
          });
          if (newUsers.length === 0) return prev;
          return [...prev, ...newUsers];
        });
      } catch {
      }
    }
    loadCoordinators();
    return () => {
      isMounted = false;
    };
  }, [setSystemUsers]);

  const [searchTerm, setSearchTerm] = useState('');

  const [razaoSocial, setRazaoSocial] = useState('');
  const [nomeFantasia, setNomeFantasia] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [ramoAtuacao, setRamoAtuacao] = useState('Tecnologia da Informação & Software');
  const [contatoRh, setContatoRh] = useState('');
  const [emailRh, setEmailRh] = useState('');
  const [telefone, setTelefone] = useState('');
  const [cidadeUf, setCidadeUf] = useState('São Paulo / SP');
  const [isSubmittingEmpresa, setIsSubmittingEmpresa] = useState(false);

  const [empresaSearchTerm, setEmpresaSearchTerm] = useState('');

  const [editingUser, setEditingUser] = useState<typeof systemUsers[number] | null>(null);
  const [editUserNome, setEditUserNome] = useState('');
  const [editUserRole, setEditUserRole] = useState<'COORDENADOR' | 'RH' | 'ADMIN'>('COORDENADOR');
  const [isSavingUser, setIsSavingUser] = useState(false);

  const [editingEmpresa, setEditingEmpresa] = useState<typeof empresas[number] | null>(null);
  const [editEmpRazao, setEditEmpRazao] = useState('');
  const [editEmpFantasia, setEditEmpFantasia] = useState('');
  const [editEmpCnpj, setEditEmpCnpj] = useState('');
  const [editEmpCidade, setEditEmpCidade] = useState('');
  const [isSavingEmp, setIsSavingEmp] = useState(false);

  const coordinators = systemUsers.filter((u) => u.role === 'COORDENADOR');

  const filteredCoordinators = coordinators.filter(
    (u) =>
      u.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.cargo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (u.instituicao && u.instituicao.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (u.empresa && u.empresa.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const filteredEmpresas = empresas.filter(
    (emp) =>
      emp.razaoSocial.toLowerCase().includes(empresaSearchTerm.toLowerCase()) ||
      emp.nomeFantasia.toLowerCase().includes(empresaSearchTerm.toLowerCase()) ||
      emp.cnpj.toLowerCase().includes(empresaSearchTerm.toLowerCase()) ||
      emp.contatoRh.toLowerCase().includes(empresaSearchTerm.toLowerCase()) ||
      (emp.cidadeUf && emp.cidadeUf.toLowerCase().includes(empresaSearchTerm.toLowerCase()))
  );

  const handleCoordinatorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim() || !email.trim()) {
      setToastMessage({
        title: 'Campos Obrigatórios',
        desc: 'Preencha o Nome Completo e o E-mail de Acesso.',
        type: 'error',
      });
      return;
    }

    if (!senha.trim() || senha.length < 6) {
      setToastMessage({
        title: 'Senha Obrigatória',
        desc: 'Defina uma senha com no mínimo 6 caracteres para o usuário.',
        type: 'error',
      });
      return;
    }

    setIsSubmitting(true);

    const finalEntity =
      role === 'SUPERADMIN'
        ? 'Todas as Instituições (Global)'
        : entitySelect === '__CUSTOM__'
        ? customEntity.trim() || 'Instituição Conveniada'
        : entitySelect;

    const tenantId = getTenantId() || '6a7eb67b-bddc-4ad1-8898-0106ff268ed5';
    const isUuid = (v?: string | null) =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
    const matchedInst = instituicoes.find((i) => i.razaoSocial === finalEntity);
    const matchedEmp = empresas.find((emp) => emp.razaoSocial === finalEntity);
    const perfilApi =
      role === 'SUPERADMIN' ? 'ADMIN' : matchedEmp && !matchedInst ? 'RH' : 'COORDENADOR';

    try {
      const created = await authApi.register({
        tenant_id: tenantId,
        email: email.trim(),
        nome: nome.trim(),
        perfil: perfilApi,
        senha: senha.trim(),
        instituicao_id: isUuid(matchedInst?.id) ? matchedInst?.id : undefined,
        empresa_id: isUuid(matchedEmp?.id) ? matchedEmp?.id : undefined,
      });

      setSystemUsers((prev) => [
        ...prev.filter((u) => u.id !== created.id),
        {
          id: created.id,
          nome: created.nome,
          email: created.email,
          cargo: cargo.trim() || (perfilApi === 'RH' ? 'Analista de RH' : 'Coordenador Pedagógico'),
          role: role,
          status: created.ativo ? 'ATIVO' : 'INATIVO',
          ultimoAcesso: 'Recente',
          affiliationType: created.empresa_id ? 'EMPRESA' : 'INSTITUICAO',
          instituicao: matchedInst?.razaoSocial,
          instituicaoId: created.instituicao_id || undefined,
          empresa: matchedEmp?.razaoSocial,
          empresaId: created.empresa_id || undefined,
        },
      ]);

      setToastMessage({
        title: 'Operador Cadastrado!',
        desc: `${created.nome} foi credenciado(a) como ${role === 'SUPERADMIN' ? 'Super Admin' : 'Coordenador(a)'}.`,
        type: 'success',
      });

      setNome('');
      setEmail('');
      setSenha('');
      setCargo('Coordenador Acadêmico de Estágios');
      setRole('COORDENADOR');
      setEntitySelect(institutionsList[0] || '');
      setCustomEntity('');
    } catch (err) {
      setToastMessage({
        title: 'Erro ao cadastrar operador',
        desc: err instanceof ApiError ? err.message : 'Não foi possível criar o operador no servidor.',
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = async (u: typeof systemUsers[number]) => {
    if (!window.confirm(`Remover o operador "${u.nome}" (${u.email})?`)) return;
    try {
      await authApi.deleteUser(u.id);
      setSystemUsers((prev) => prev.filter((item) => item.id !== u.id));
      setToastMessage({
        title: 'Operador removido',
        desc: `${u.nome} foi desativado e removido do acesso.`,
        type: 'success',
      });
    } catch (err) {
      setToastMessage({
        title: 'Erro ao remover operador',
        desc: err instanceof ApiError ? err.message : 'Não foi possível remover o operador.',
        type: 'error',
      });
    }
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !editUserNome.trim()) return;
    setIsSavingUser(true);
    try {
      await authApi.updateUser(editingUser.id, {
        nome: editUserNome.trim(),
        perfil: editUserRole,
      });
      setEditingUser(null);
      refreshBackendData();
      setToastMessage({
        title: 'Operador atualizado',
        desc: `Dados de ${editUserNome.trim()} salvos com sucesso.`,
        type: 'success',
      });
    } catch (err) {
      setToastMessage({
        title: 'Erro ao atualizar operador',
        desc: err instanceof ApiError ? err.message : 'Não foi possível salvar as alterações.',
        type: 'error',
      });
    } finally {
      setIsSavingUser(false);
    }
  };

  const handleEmpresaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!razaoSocial.trim() || !cnpj.trim()) {
      setToastMessage({
        title: 'Campos Obrigatórios',
        desc: 'Preencha a Razão Social e o CNPJ da Empresa.',
        type: 'error',
      });
      return;
    }

    setIsSubmittingEmpresa(true);
    try {
      const created = await createEmpresaInline({
        razaoSocial: razaoSocial.trim(),
        nomeFantasia: nomeFantasia.trim() || razaoSocial.trim(),
        cnpj: cnpj.trim(),
        cidade: cidadeUf.trim() || undefined,
      });

      setToastMessage({
        title: 'Empresa Concedente Cadastrada!',
        desc: `${created.razaoSocial} foi salva no servidor.`,
        type: 'success',
      });

      setRazaoSocial('');
      setNomeFantasia('');
      setCnpj('');
      setRamoAtuacao('Tecnologia da Informação & Software');
      setContatoRh('');
      setEmailRh('');
      setTelefone('');
      setCidadeUf('São Paulo / SP');
    } catch (err) {
      setToastMessage({
        title: 'Erro ao cadastrar empresa',
        desc: err instanceof ApiError ? err.message : 'Não foi possível salvar a empresa no servidor.',
        type: 'error',
      });
    } finally {
      setIsSubmittingEmpresa(false);
    }
  };

  const handleSaveEditEmpresa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmpresa || !editEmpRazao.trim() || !editEmpCnpj.trim()) return;
    setIsSavingEmp(true);
    try {
      await empresasApi.update(editingEmpresa.id, {
        razao_social: editEmpRazao.trim(),
        nome_fantasia: editEmpFantasia.trim() || undefined,
        cnpj: editEmpCnpj.trim(),
        cidade: editEmpCidade.trim() || undefined,
      });
      setEditingEmpresa(null);
      refreshBackendData();
      setToastMessage({
        title: 'Empresa atualizada',
        desc: `${editEmpRazao.trim()} salva com sucesso.`,
        type: 'success',
      });
    } catch (err) {
      setToastMessage({
        title: 'Erro ao atualizar empresa',
        desc: err instanceof ApiError ? err.message : 'Não foi possível salvar a empresa.',
        type: 'error',
      });
    } finally {
      setIsSavingEmp(false);
    }
  };

  const handleDeleteEmpresa = async (emp: typeof empresas[number]) => {
    if (!window.confirm(`Remover a empresa "${emp.razaoSocial}"?`)) return;
    try {
      await empresasApi.delete(emp.id);
      refreshBackendData();
      setToastMessage({
        title: 'Empresa removida',
        desc: `${emp.razaoSocial} foi removida do catálogo.`,
        type: 'success',
      });
    } catch (err) {
      setToastMessage({
        title: 'Erro ao remover empresa',
        desc: err instanceof ApiError ? err.message : 'Não foi possível remover a empresa.',
        type: 'error',
      });
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      <PageBanner
        title="Gestão de Coordenadores & Empresas"
        icon={Building2}
        backHref="/admin"
        backLabel="Voltar ao Painel Principal"
        badge={{
          label: 'Super Administrador',
          icon: ShieldCheck,
        }}
      />

      <div className="flex bg-slate-100 dark:bg-slate-800/60 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm max-w-xl">
        <button
          type="button"
          onClick={() => setActiveTab('COORDENADORES')}
          className={`flex-1 py-2.5 px-4 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'COORDENADORES'
              ? 'bg-white dark:bg-slate-900 text-[#0284c7] dark:text-[#00b4d8] shadow-xs border border-slate-200 dark:border-slate-700'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          <UserPlus className="w-4 h-4 text-[#0284c7] dark:text-[#00b4d8]" />
          <span>Coordenadores & RH ({coordinators.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('EMPRESAS')}
          className={`flex-1 py-2.5 px-4 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'EMPRESAS'
              ? 'bg-white dark:bg-slate-900 text-[#0284c7] dark:text-[#00b4d8] shadow-xs border border-slate-200 dark:border-slate-700'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          <Building2 className="w-4 h-4 text-[#0284c7] dark:text-[#00b4d8]" />
          <span>Empresas Concedentes ({empresas.length})</span>
        </button>
      </div>

      {activeTab === 'COORDENADORES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-fadeIn">
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  Novo Coordenador ou RH
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Credencie um gestor pedagógico ou operador de RH
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-800/60">
                <Check className="w-3 h-3" />
                <span>Gestão</span>
              </span>
            </div>

            <form onSubmit={handleCoordinatorSubmit}>
              <div className="p-6 space-y-6">
                <div className="space-y-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    1. Dados de Acesso
                  </span>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Nome Completo <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Profª. Mariana Alcantara ou Camila Peixoto"
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      className="w-full h-10 px-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400 focus:bg-white dark:focus:bg-slate-900 transition-all"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      E-mail Institucional <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        placeholder="coordenacao@etec.sp.gov.br ou rh@empresa.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400 focus:bg-white dark:focus:bg-slate-900 transition-all"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Senha de Acesso <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowSenha(!showSenha)}
                        className="text-[11px] text-[#065373] dark:text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        {showSenha ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{showSenha ? 'Ocultar' : 'Exibir'}</span>
                      </button>
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showSenha ? 'text' : 'password'}
                        required
                        minLength={6}
                        placeholder="Mínimo 6 caracteres (Ex: Coord@2026)"
                        value={senha}
                        onChange={(e) => setSenha(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400 focus:bg-white dark:focus:bg-slate-900 transition-all font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* Seção 2: Cargo & Instituição */}
                <div className="space-y-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    2. Atribuição & Vínculo
                  </span>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Cargo / Função <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Briefcase className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        placeholder="Ex: Coordenador Pedagógico, Gestor de RH"
                        value={cargo}
                        onChange={(e) => setCargo(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400 focus:bg-white dark:focus:bg-slate-900 transition-all"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Perfil de Acesso
                      </label>
                      <EnterpriseSelect
                        ariaLabel="Perfil de Acesso"
                        options={roleOptions}
                        value={role}
                        onChange={(val) => setRole(val as UserRole)}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Status da Conta
                      </label>
                      <EnterpriseSelect
                        ariaLabel="Status da Conta"
                        options={statusOptions}
                        value={status}
                        onChange={(val) => setStatus(val as 'ATIVO' | 'INATIVO')}
                      />
                    </div>
                  </div>

                  {role !== 'SUPERADMIN' ? (
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Instituição ou Empresa Vinculada
                      </label>
                      <EnterpriseSelect
                        ariaLabel="Instituição ou Empresa Vinculada"
                        options={entityOptions}
                        value={entitySelect}
                        onChange={setEntitySelect}
                        searchable
                        searchPlaceholder="Buscar instituição ou empresa..."
                      />

                      {entitySelect === '__CUSTOM__' && (
                        <input
                          type="text"
                          required
                          placeholder="Digite o nome da nova instituição..."
                          value={customEntity}
                          onChange={(e) => setCustomEntity(e.target.value)}
                          className="w-full h-10 px-3 text-xs bg-white dark:bg-slate-900 border border-[#065373] dark:border-cyan-400 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#065373]"
                        />
                      )}
                    </div>
                  ) : (
                    <div className="p-3 rounded-lg bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 text-xs text-purple-900 dark:text-purple-200">
                      <span className="font-bold flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5" />
                        <span>Acesso Global</span>
                      </span>
                      <p className="text-[11px] text-purple-700 dark:text-purple-300 mt-0.5">
                        Super administradores possuem visibilidade irrestrita sobre todas as entidades.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setNome('');
                    setEmail('');
                    setSenha('');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  Limpar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Cadastrando...' : 'Salvar Operador'}
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  Operadores Cadastrados
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Lista de coordenadores e operadores de RH ativos
                </p>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar operador..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 pl-8 pr-3 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[560px] overflow-y-auto">
              {filteredCoordinators.length === 0 ? (
                <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nenhum coordenador encontrado.
                </div>
              ) : (
                filteredCoordinators.map((u) => (
                  <div
                    key={u.id}
                    className="p-4 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {u.nome}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            u.status === 'ATIVO'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60'
                              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60'
                          }`}
                        >
                          {u.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {u.email}
                      </p>
                      <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                        <span>{u.cargo}</span>
                        <span>•</span>
                        <span className="truncate">
                          {u.affiliationType === 'EMPRESA'
                            ? u.empresa || 'Empresa não vinculada'
                            : u.instituicao || 'Instituição não vinculada'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUser(u);
                          setEditUserNome(u.nome);
                          setEditUserRole(
                            u.role === 'SUPERADMIN'
                              ? 'ADMIN'
                              : u.affiliationType === 'EMPRESA'
                              ? 'RH'
                              : 'COORDENADOR'
                          );
                        }}
                        className="p-2 rounded-lg text-slate-400 hover:text-[#085078] dark:hover:text-cyan-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        title="Editar operador"
                        aria-label="Editar operador"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Remover operador"
                        aria-label="Remover operador"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'EMPRESAS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-fadeIn">
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  Nova Empresa Concedente
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Cadastre empresas parceiras e concedentes de vagas
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
                <Check className="w-3 h-3" />
                <span>Parceiro</span>
              </span>
            </div>

            <form onSubmit={handleEmpresaSubmit}>
              <div className="p-6 space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Razão Social <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: TechCorp Soluções Digitais S.A."
                    value={razaoSocial}
                    onChange={(e) => setRazaoSocial(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Nome Fantasia
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: TechCorp"
                      value={nomeFantasia}
                      onChange={(e) => setNomeFantasia(e.target.value)}
                      className="w-full h-10 px-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      CNPJ <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="00.000.000/0000-00"
                      value={cnpj}
                      onChange={(e) => setCnpj(e.target.value)}
                      className="w-full h-10 px-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Ramo de Atuação
                  </label>
                  <input
                    type="text"
                    value={ramoAtuacao}
                    onChange={(e) => setRamoAtuacao(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Contato RH
                    </label>
                    <input
                      type="text"
                      placeholder="Nome do contato"
                      value={contatoRh}
                      onChange={(e) => setContatoRh(e.target.value)}
                      className="w-full h-10 px-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      E-mail RH
                    </label>
                    <input
                      type="email"
                      placeholder="rh@empresa.com"
                      value={emailRh}
                      onChange={(e) => setEmailRh(e.target.value)}
                      className="w-full h-10 px-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Telefone
                    </label>
                    <input
                      type="text"
                      placeholder="(11) 90000-0000"
                      value={telefone}
                      onChange={(e) => setTelefone(e.target.value)}
                      className="w-full h-10 px-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Cidade / UF
                    </label>
                    <input
                      type="text"
                      placeholder="São Paulo / SP"
                      value={cidadeUf}
                      onChange={(e) => setCidadeUf(e.target.value)}
                      className="w-full h-10 px-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400"
                    />
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setRazaoSocial('');
                    setNomeFantasia('');
                    setCnpj('');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  Limpar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEmpresa}
                  className="px-5 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 rounded-lg shadow-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingEmpresa ? 'Cadastrando...' : 'Salvar Empresa'}
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  Empresas Cadastradas
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Rede de empresas conveniadas para estágio e aprendizagem
                </p>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar empresa..."
                  value={empresaSearchTerm}
                  onChange={(e) => setEmpresaSearchTerm(e.target.value)}
                  className="h-9 pl-8 pr-3 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065373] dark:focus:ring-cyan-400"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[560px] overflow-y-auto">
              {filteredEmpresas.length === 0 ? (
                <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nenhuma empresa cadastrada.
                </div>
              ) : (
                filteredEmpresas.map((emp) => (
                  <div
                    key={emp.id}
                    className="p-4 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {emp.nomeFantasia || emp.razaoSocial}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {emp.cnpj}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {emp.razaoSocial}
                      </p>
                      <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                        <span>{emp.ramoAtuacao}</span>
                        <span>•</span>
                        <span>{emp.cidadeUf}</span>
                        {emp.contatoRh && (
                          <>
                            <span>•</span>
                            <span>RH: {emp.contatoRh}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEmpresa(emp);
                          setEditEmpRazao(emp.razaoSocial);
                          setEditEmpFantasia(emp.nomeFantasia || '');
                          setEditEmpCnpj(emp.cnpj);
                          setEditEmpCidade(emp.cidade || emp.cidadeUf || '');
                        }}
                        className="p-2 rounded-lg text-slate-400 hover:text-[#085078] dark:hover:text-cyan-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        title="Editar empresa"
                        aria-label="Editar empresa"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteEmpresa(emp)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Remover empresa"
                        aria-label="Remover empresa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Editar Operador</h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditUser} className="p-5 space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300 block">Nome</label>
                <input
                  type="text"
                  required
                  value={editUserNome}
                  onChange={(e) => setEditUserNome(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300 block">Perfil</label>
                <EnterpriseSelect
                  ariaLabel="Perfil do operador"
                  value={editUserRole}
                  onChange={(val) => setEditUserRole(val as 'COORDENADOR' | 'RH' | 'ADMIN')}
                  options={[
                    { value: 'COORDENADOR', label: 'Coordenador (Instituição)' },
                    { value: 'RH', label: 'RH (Empresa Concedente)' },
                    { value: 'ADMIN', label: 'Super Administrador' },
                  ]}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingUser}
                  className="px-4 py-2 rounded-lg bg-[#085078] hover:bg-[#063f60] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSavingUser && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Salvar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingEmpresa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Editar Empresa</h3>
              <button
                type="button"
                onClick={() => setEditingEmpresa(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditEmpresa} className="p-5 space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300 block">Razão Social</label>
                <input
                  type="text"
                  required
                  value={editEmpRazao}
                  onChange={(e) => setEditEmpRazao(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300 block">Nome Fantasia</label>
                <input
                  type="text"
                  value={editEmpFantasia}
                  onChange={(e) => setEditEmpFantasia(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300 block">CNPJ</label>
                <input
                  type="text"
                  required
                  value={editEmpCnpj}
                  onChange={(e) => setEditEmpCnpj(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300 block">Cidade / UF</label>
                <input
                  type="text"
                  value={editEmpCidade}
                  onChange={(e) => setEditEmpCidade(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingEmpresa(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingEmp}
                  className="px-4 py-2 rounded-lg bg-[#085078] hover:bg-[#063f60] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSavingEmp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Salvar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
