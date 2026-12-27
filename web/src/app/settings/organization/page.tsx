'use client';

import React, { useState, useEffect } from 'react';
import { useOrganization } from '@/hooks/useOrganization';
import { useToast } from '@/hooks/useToast';
import { useAuth } from '@/contexts/AuthContext';
import { timeZoneChoices } from '@/lib/timeZones';
import { usersApi } from '@/lib/users-api';
import { User, UserInvitation, InviteUserDto, USER_ROLES, ROLE_DISPLAY_NAMES } from '@/types/user';
import { Building2, Globe, Settings, Save, Upload, AlertCircle, Mail, Phone, MapPin, Users, UserPlus, X, RefreshCw, Copy, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { DeleteAccountSection } from '@/components/users/DeleteAccountSection';
import { getLocale, t } from '@/lib/i18nScreens';

export default function OrganizationSettingsPage() {
  const [activeTab, setActiveTab] = useState<'info' | 'members'>('info');
  const [isEditing, setIsEditing] = useState(false);
  const { organization, isLoading, error, fetchOrganization, updateOrganization, uploadLogo } = useOrganization();
  const { user } = useAuth();
  const toast = useToast();
  
  // Invitations state
  const [pendingInvitations, setPendingInvitations] = useState<UserInvitation[]>([]);
  const [isLoadingInvitations, setIsLoadingInvitations] = useState(false);
  const [isSendingInvitation, setIsSendingInvitation] = useState(false);
  const [invitationForm, setInvitationForm] = useState<InviteUserDto>({
    firstName: '',
    lastName: '',
    email: '',
    jobTitle: '',
    role: USER_ROLES.VIEWER,
    message: ''
  });

  // Members state
  const [members, setMembers] = useState<User[]>([]);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    contactEmail: '',
    contactPhone: '',
    website: '',
    timeZone: '',
    currency: '',
    address: {
      street: '',
      city: '',
      state: '',
      postalCode: '',
      country: ''
    },
    primaryColor: '',
    secondaryColor: ''
  });

  // Check if user is admin
  const isAdmin = user?.roles?.includes('admin') || user?.roles?.includes('Admin') || false;
  const canEditOrganization = isAdmin;

  // Load organization data on mount (only once)
  useEffect(() => {
    let isMounted = true;
    if (isMounted) {
      fetchOrganization();
    }
    return () => {
      isMounted = false;
    };
  }, []); // Remove fetchOrganization from dependencies to avoid infinite loops

  // Load pending invitations and members when members tab is active
  useEffect(() => {
    if (activeTab === 'members' && isAdmin) {
      loadPendingInvitations();
      loadMembers();
    }
  }, [activeTab, isAdmin]);

  const loadMembers = async () => {
    try {
      setIsLoadingMembers(true);
      const response = await usersApi.getUsers({ page: 1, pageSize: 100 });
      setMembers(response.data || []);
    } catch (err: any) {
      toast.error(err.message || t('organization.erreurLorsChargementMembres'));
    } finally {
      setIsLoadingMembers(false);
    }
  };

  const handleMakeAdmin = async (member: User) => {
    const name = `${member.firstName} ${member.lastName}`;
    if (!window.confirm(t('organization.makeAdminQuestion', { name }))) {
      return;
    }
    try {
      await usersApi.updateUserRoles(member.id, ['Admin']);
      toast.success(t('organization.makeAdminDone', { name }));
      await loadMembers();
    } catch {
      toast.error(t('organization.makeAdminFailure'));
    }
  };

  const loadPendingInvitations = async () => {
    try {
      setIsLoadingInvitations(true);
      const invitations = await usersApi.getPendingInvitations();
      setPendingInvitations(invitations);
    } catch (err: any) {
      toast.error(err.message || t('organization.erreurLorsChargementInvitations'));
    } finally {
      setIsLoadingInvitations(false);
    }
  };

  const handleSendInvitation = async () => {
    if (!invitationForm.email || !invitationForm.firstName || !invitationForm.lastName) {
      toast.error(t('organization.veuillezRemplirTousChampsObligatoires'));
      return;
    }

    try {
      setIsSendingInvitation(true);
      const response = await usersApi.inviteUser(invitationForm);
      
      if (response.success) {
        toast.success(response.message || t('organization.invitationEnvoyeeSucces'));
        setInvitationForm({
          firstName: '',
          lastName: '',
          email: '',
          jobTitle: '',
          role: USER_ROLES.VIEWER,
          message: ''
        });
        await loadPendingInvitations();
      } else {
        toast.error(response.message || t('organization.erreurLorsEnvoiInvitation'));
      }
    } catch (err: any) {
      // Extraire le message d'erreur le plus détaillé possible
      const errorMessage = err.response?.data?.message || 
                          err.response?.data?.error || 
                          err.message || 
                          t('organization.erreurLorsEnvoiInvitation');
      console.error('Erreur lors de l\'envoi de l\'invitation:', err);
      toast.error(errorMessage);
    } finally {
      setIsSendingInvitation(false);
    }
  };

  const handleCancelInvitation = async (invitationId: string) => {
    if (!confirm(t('organization.etesVouloirAnnulerInvitation'))) {
      return;
    }

    try {
      await usersApi.cancelInvitation(invitationId);
      toast.success(t('organization.invitationAnnuleeSucces'));
      await loadPendingInvitations();
    } catch (err: any) {
      toast.error(err.message || t('organization.erreurLorsAnnulationInvitation'));
    }
  };

  const handleResendInvitation = async (invitationId: string) => {
    try {
      await usersApi.resendInvitation(invitationId);
      toast.success(t('organization.invitationRenvoyeeSucces'));
      await loadPendingInvitations();
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || t('common.erreurLorsRenvoiInvitation'));
    }
  };

  const getInvitationUrl = (token: string) => {
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    return `${baseUrl}/register?token=${token}`;
  };

  const handleCopyInvitationUrl = (token: string) => {
    const url = getInvitationUrl(token);
    navigator.clipboard.writeText(url);
    toast.success(t('organization.lienInvitationCopiePressePapiers'));
  };

  // Populate form when organization loads
  useEffect(() => {
    if (organization) {
      setFormData({
        name: organization.name || '',
        description: organization.description || '',
        contactEmail: organization.contactEmail || '',
        contactPhone: organization.contactPhone || '',
        website: organization.website || '',
        timeZone: organization.timeZone || 'UTC',
        currency: organization.currency || 'CAD',
        address: {
          street: organization.address?.street || organization.addressStreet || '',
          city: organization.address?.city || organization.addressCity || '',
          state: organization.address?.state || organization.addressState || '',
          postalCode: organization.address?.postalCode || organization.addressPostalCode || '',
          country: organization.address?.country || organization.addressCountry || ''
        },
        primaryColor: organization.primaryColor || '',
        secondaryColor: organization.secondaryColor || ''
      });
    }
  }, [organization]);

  const tabs = [
    { id: 'info', label: t('organization.informations'), icon: Building2 },
    { id: 'members', label: t('organization.membres'), icon: Users, adminOnly: true }
  ];

  const handleEdit = () => {
    if (!canEditOrganization) {
      toast.error(t('organization.seulsAdministrateursPeuventModifierParametres'));
      return;
    }
    setIsEditing(true);
  };
  const handleCancel = () => {
    setIsEditing(false);
    // Reset form to original values
    if (organization) {
      setFormData({
        name: organization.name || '',
        description: organization.description || '',
        contactEmail: organization.contactEmail || '',
        contactPhone: organization.contactPhone || '',
        website: organization.website || '',
        timeZone: organization.timeZone || 'UTC',
        currency: organization.currency || 'CAD',
        address: {
          street: organization.address?.street || organization.addressStreet || '',
          city: organization.address?.city || organization.addressCity || '',
          state: organization.address?.state || organization.addressState || '',
          postalCode: organization.address?.postalCode || organization.addressPostalCode || '',
          country: organization.address?.country || organization.addressCountry || ''
        },
        primaryColor: organization.primaryColor || '',
        secondaryColor: organization.secondaryColor || ''
      });
    }
  };

  const handleSave = async () => {
    if (!canEditOrganization) {
      toast.error(t('organization.seulsAdministrateursPeuventEnregistrerParametres'));
      return;
    }
    try {
      await updateOrganization({
        name: formData.name,
        description: formData.description,
        contactEmail: formData.contactEmail,
        contactPhone: formData.contactPhone,
        website: formData.website,
        timeZone: formData.timeZone,
        currency: formData.currency,
        address: formData.address,
        primaryColor: formData.primaryColor,
        secondaryColor: formData.secondaryColor
      });
      setIsEditing(false);
      toast.success(t('organization.parametresSauvegardesSucces'));
    } catch (err: any) {
      toast.error(err.message || t('organization.erreurLorsSauvegarde'));
    }
  };

  const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!canEditOrganization) {
      toast.error(t('organization.seulsAdministrateursPeuventModifierLogo'));
      return;
    }
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file
    if (file.size > 2 * 1024 * 1024) {
      toast.error(t('organization.fichierTropVolumineuxMax2mb'));
      return;
    }

    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg'];
    if (!allowedTypes.includes(file.type)) {
      toast.error(t('organization.formatNonSupporteUtilisezPng'));
      return;
    }

    try {
      await uploadLogo(file);
      toast.success(t('organization.logoMisJourSucces'));
      await fetchOrganization(); // Refresh to get new logo URL
    } catch (err: any) {
      toast.error(err.message || t('organization.erreurLorsTelechargementLogo'));
    }
  };

  if (isLoading && !organization) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">{t('organization.chargementParametres')}</p>
        </div>
      </div>
    );
  }

  if (error && !organization) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-red-500 mx-auto" />
          <p className="mt-4 text-red-600">{error}</p>
          <Button onClick={() => fetchOrganization()} className="mt-4">
            {t('app.reessayer')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow-sm border-b">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">
                {t('common.parametresOrganisation')}
              </h1>
              <p className="text-gray-600 mt-1">
                {t('organization.gerezInformationsParametresOrganisation')}
              </p>
            </div>
            <div className="flex items-center space-x-3">
              <a href="/settings/stages" className="text-sm font-medium text-brand-700 underline">{t('common.etapesPipeline')}</a>
              <Settings className="h-8 w-8 text-gray-400" />
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Navigation par onglets */}
        <div className="bg-white rounded-lg shadow mb-8">
          <div className="border-b border-gray-200">
            <nav className="flex space-x-8 px-6">
              {tabs.map((tab) => {
                if (tab.adminOnly && !isAdmin) {
                  return null;
                }
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`flex items-center space-x-2 py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                      activeTab === tab.id
                        ? 'border-brand-500 text-brand-600'
                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="p-6">
            {/* Section Informations */}
            {activeTab === 'info' && (
              <div className="space-y-8">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-semibold text-gray-900">
                    {t('common.informationsOrganisation')}
                  </h2>
                  {canEditOrganization ? (
                    !isEditing ? (
                      <Button onClick={handleEdit} variant="outline">
                        {t('common.edit')}
                      </Button>
                    ) : (
                      <div className="flex space-x-3">
                        <Button onClick={handleCancel} variant="outline">
                          {t('common.cancel')}
                        </Button>
                        <Button onClick={handleSave}>
                          <Save className="h-4 w-4 mr-2" />
                          {t('common.save')}
                        </Button>
                      </div>
                    )
                  ) : (
                    <Badge variant="secondary" className="bg-gray-100 text-gray-600">
                      {t('organization.lectureSeuleAdminRequis')}
                    </Badge>
                  )}
                </div>

                {!canEditOrganization && (
                  <div className="bg-amber-50 border border-amber-200 rounded-md p-4">
                    <p className="text-sm text-amber-800">
                      {t('organization.pouvezConsulterInformationsMaisSeules')}
                    </p>
                  </div>
                )}

                {/* Logo */}
                <div className="flex items-center space-x-6">
                  <div className="relative">
                    {organization?.logoUrl ? (
                      <img 
                        src={organization.logoUrl} 
                        alt={t('organization.logo')} 
                        className="w-24 h-24 rounded-lg border-2 border-gray-200 object-cover"
                      />
                    ) : (
                      <div className="w-24 h-24 rounded-lg bg-brand-100 border-2 border-gray-200 flex items-center justify-center">
                        <Building2 className="h-8 w-8 text-brand-600" />
                      </div>
                    )}
                    {isEditing && (
                      <label className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50 text-white rounded-lg cursor-pointer opacity-0 hover:opacity-100 transition-opacity">
                        <Upload className="h-5 w-5" />
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/jpg"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-gray-900">{t('organization.logoOrganisation')}</h3>
                    <p className="text-sm text-gray-500">
                      {t('organization.formatRecommandePngOuJpg')}
                    </p>
                  </div>
                </div>

                {/* Informations générales */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      {t('organization.nomOrganisation')}
                    </label>
                    {isEditing ? (
                      <Input
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder={t('common.nomOrganisation')}
                      />
                    ) : (
                      <p className="text-gray-900">{organization?.name || ''}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      {t('login.identifiantOrganisation2')}
                    </label>
                    <p className="text-gray-900">{organization?.domain || ''}</p>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      {t('common.description')}
                    </label>
                    {isEditing ? (
                      <textarea
                        value={formData.description}
                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                        rows={3}
                        className="flex w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-gray-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
                        placeholder={t('common.descriptionOrganisation')}
                      />
                    ) : (
                      <p className="text-gray-900">{organization?.description || ''}</p>
                    )}
                  </div>
                </div>

                {/* Fuseau horaire */}
                <div>
                  <label htmlFor="organizationTimeZone" className="block text-sm font-medium text-gray-700 mb-2">
                    <Clock className="inline h-4 w-4 mr-1" />
                    {t('organization.fuseauHoraire')}
                  </label>
                  {isEditing ? (
                    <select
                      id="organizationTimeZone"
                      value={formData.timeZone}
                      onChange={(e) => setFormData({ ...formData, timeZone: e.target.value })}
                      className="flex w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
                    >
                      {timeZoneChoices(formData.timeZone).map((timeZone) => (
                        <option key={timeZone} value={timeZone}>{timeZone.replaceAll('_', ' ')}</option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-gray-900">{(organization?.timeZone || 'UTC').replaceAll('_', ' ')}</p>
                  )}
                  <p className="mt-1 text-xs text-gray-500">
                    {t('organization.resumeJourPart7H')}
                  </p>
                </div>

                {/* Contact */}
                <div>
                  <h3 className="text-lg font-medium text-gray-900 mb-4">{t('common.informationsContact')}</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        <Mail className="inline h-4 w-4 mr-1" />
                        {t('organization.emailContact')}
                      </label>
                      {isEditing ? (
                        <Input
                          type="email"
                          value={formData.contactEmail}
                          onChange={(e) => setFormData({ ...formData, contactEmail: e.target.value })}
                          placeholder={t('organization.contactOrganizationCom')}
                        />
                      ) : (
                        <p className="text-gray-900">{organization?.contactEmail || '-'}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        <Phone className="inline h-4 w-4 mr-1" />
                        {t('common.telephone')}
                      </label>
                      {isEditing ? (
                        <Input
                          value={formData.contactPhone}
                          onChange={(e) => setFormData({ ...formData, contactPhone: e.target.value })}
                          placeholder="+1 (555) 123-4567"
                        />
                      ) : (
                        <p className="text-gray-900">{organization?.contactPhone || '-'}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        <Globe className="inline h-4 w-4 mr-1" />
                        {t('common.siteWeb')}
                      </label>
                      {isEditing ? (
                        <Input
                          type="url"
                          value={formData.website}
                          onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                          placeholder={t('organization.httpsOrganizationCom')}
                        />
                      ) : (
                        <p className="text-gray-900">
                          {organization?.website ? (
                            <a href={organization.website} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline">
                              {organization.website}
                            </a>
                          ) : (
                            '-'
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Adresse */}
                <div>
                  <h3 className="text-lg font-medium text-gray-900 mb-4">
                    <MapPin className="inline h-5 w-5 mr-1" />
                    {t('organization.adresse')}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="md:col-span-2">
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('organization.rue')}
                      </label>
                      {isEditing ? (
                        <Input
                          value={formData.address.street}
                          onChange={(e) => setFormData({ 
                            ...formData, 
                            address: { ...formData.address, street: e.target.value } 
                          })}
                          placeholder={t('organization.n123RuePrincipale')}
                        />
                      ) : (
                        <p className="text-gray-900">{organization?.address?.street || organization?.addressStreet || '-'}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('organization.ville')}
                      </label>
                      {isEditing ? (
                        <Input
                          value={formData.address.city}
                          onChange={(e) => setFormData({ 
                            ...formData, 
                            address: { ...formData.address, city: e.target.value } 
                          })}
                          placeholder={t('organization.sherbrooke')}
                        />
                      ) : (
                        <p className="text-gray-900">{organization?.address?.city || organization?.addressCity || '-'}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('organization.provinceEtat')}
                      </label>
                      {isEditing ? (
                        <Input
                          value={formData.address.state}
                          onChange={(e) => setFormData({ 
                            ...formData, 
                            address: { ...formData.address, state: e.target.value } 
                          })}
                          placeholder={t('organization.qc')}
                        />
                      ) : (
                        <p className="text-gray-900">{organization?.address?.state || organization?.addressState || '-'}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Section Membres */}
            {activeTab === 'members' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-semibold text-gray-900">
                    {t('organization.gestionMembres')}
                  </h2>
                </div>

                {/* Formulaire d'invitation */}
                <div className="bg-white border border-gray-200 rounded-lg p-6">
                  <h3 className="text-lg font-medium text-gray-900 mb-4 flex items-center">
                    <UserPlus className="h-5 w-5 mr-2" />
                    {t('organization.inviterNouveauMembre')}
                  </h3>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('common.prenom')}
                      </label>
                      <Input
                        value={invitationForm.firstName}
                        onChange={(e) => setInvitationForm({ ...invitationForm, firstName: e.target.value })}
                        placeholder={t('common.prenom2')}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('common.nom2')}
                      </label>
                      <Input
                        value={invitationForm.lastName}
                        onChange={(e) => setInvitationForm({ ...invitationForm, lastName: e.target.value })}
                        placeholder={t('common.nom')}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('common.email')}
                      </label>
                      <Input
                        type="email"
                        value={invitationForm.email}
                        onChange={(e) => setInvitationForm({ ...invitationForm, email: e.target.value })}
                        placeholder={t('organization.emailExampleCom')}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('common.poste')}
                      </label>
                      <Input
                        value={invitationForm.jobTitle}
                        onChange={(e) => setInvitationForm({ ...invitationForm, jobTitle: e.target.value })}
                        placeholder={t('common.posteOptionnel')}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('organization.role')}
                      </label>
                      <select
                        value={invitationForm.role}
                        onChange={(e) => setInvitationForm({ ...invitationForm, role: e.target.value })}
                        className="flex w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-gray-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
                      >
                        <option value={USER_ROLES.VIEWER}>{ROLE_DISPLAY_NAMES[USER_ROLES.VIEWER]}</option>
                        <option value={USER_ROLES.SALES_REP}>{ROLE_DISPLAY_NAMES[USER_ROLES.SALES_REP]}</option>
                        <option value={USER_ROLES.MANAGER}>{ROLE_DISPLAY_NAMES[USER_ROLES.MANAGER]}</option>
                        <option value={USER_ROLES.ADMIN}>{ROLE_DISPLAY_NAMES[USER_ROLES.ADMIN]}</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('organization.messagePersonnaliseOptionnel')}
                      </label>
                      <textarea
                        value={invitationForm.message}
                        onChange={(e) => setInvitationForm({ ...invitationForm, message: e.target.value })}
                        rows={3}
                        className="flex w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-gray-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
                        placeholder={t('organization.messagePersonnaliseInvitation')}
                      />
                    </div>
                  </div>

                  <div className="mt-4">
                    <Button 
                      onClick={handleSendInvitation}
                      disabled={isSendingInvitation}
                    >
                      {isSendingInvitation ? (
                        <>
                          <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                          {t('common.envoiCours')}
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-4 w-4 mr-2" />
                          {t('common.envoyerInvitation')}
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                {/* Liste des invitations en attente */}
                <div className="bg-white border border-gray-200 rounded-lg p-6">
                  <h3 className="text-lg font-medium text-gray-900 mb-4 flex items-center">
                    <Clock className="h-5 w-5 mr-2" />
                    {t('organization.invitationsAttente')}
                  </h3>

                  {isLoadingInvitations ? (
                    <div className="text-center py-8">
                      <RefreshCw className="h-8 w-8 text-gray-400 mx-auto animate-spin" />
                      <p className="mt-2 text-sm text-gray-500">{t('organization.chargementInvitations')}</p>
                    </div>
                  ) : pendingInvitations.length === 0 ? (
                    <div className="text-center py-8">
                      <Users className="h-12 w-12 text-gray-400 mx-auto" />
                      <p className="mt-2 text-sm text-gray-500">{t('organization.aucuneInvitationAttente')}</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {pendingInvitations.map((invitation) => (
                        <div
                          key={invitation.id}
                          className="flex items-center justify-between p-4 border border-gray-200 rounded-lg hover:bg-gray-50"
                        >
                          <div className="flex-1">
                            <div className="flex items-center space-x-3">
                              <div>
                                <p className="font-medium text-gray-900">
                                  {invitation.firstName} {invitation.lastName}
                                </p>
                                <p className="text-sm text-gray-500">{invitation.email}</p>
                              </div>
                              {invitation.jobTitle && (
                                <Badge variant="outline">{invitation.jobTitle}</Badge>
                              )}
                              <Badge variant={invitation.role === 'Admin' ? 'default' : 'secondary'}>
                                {invitation.role}
                              </Badge>
                            </div>
                            <div className="mt-2 flex items-center space-x-4 text-xs text-gray-500">
                              <span>
                                {t('organization.expire', { toLocaleDateString: new Date(invitation.expiresAt).toLocaleDateString(getLocale()) })}
                              </span>
                              {invitation.isExpired && (
                                <Badge variant="destructive" className="text-xs">{t('organization.expiree')}</Badge>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center space-x-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleCopyInvitationUrl(invitation.invitationToken)}
                              title={t('organization.copierLienInvitation')}
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleResendInvitation(invitation.id)}
                              title={t('common.renvoyerInvitation')}
                            >
                              <RefreshCw className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleCancelInvitation(invitation.id)}
                              title={t('organization.annulerInvitation')}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Liste des membres de l'organisation */}
                <div className="bg-white border border-gray-200 rounded-lg p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-medium text-gray-900 flex items-center">
                      <Users className="h-5 w-5 mr-2" />
                      {t('organization.membresOrganisation', { count: members.length })}
                    </h3>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={loadMembers}
                      disabled={isLoadingMembers}
                    >
                      <RefreshCw className={`h-4 w-4 mr-2 ${isLoadingMembers ? 'animate-spin' : ''}`} />
                      {t('organization.actualiser')}
                    </Button>
                  </div>

                  {isLoadingMembers ? (
                    <div className="text-center py-8">
                      <RefreshCw className="h-8 w-8 text-gray-400 mx-auto animate-spin" />
                      <p className="mt-2 text-sm text-gray-500">{t('organization.chargementMembres')}</p>
                    </div>
                  ) : members.length === 0 ? (
                    <div className="text-center py-8">
                      <Users className="h-12 w-12 text-gray-400 mx-auto" />
                      <p className="mt-2 text-sm text-gray-500">{t('organization.aucunMembreOrganisation')}</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {members.map((member) => (
                        <div
                          key={member.id}
                          className="flex items-center justify-between p-4 border border-gray-200 rounded-lg hover:bg-gray-50"
                        >
                          <div className="flex-1">
                            <div className="flex items-center space-x-3">
                              <div className="w-10 h-10 bg-brand-100 rounded-full flex items-center justify-center">
                                <span className="text-brand-600 font-medium">
                                  {member.firstName.charAt(0)}{member.lastName.charAt(0)}
                                </span>
                              </div>
                              <div>
                                <div className="flex items-center space-x-2">
                                  <p className="font-medium text-gray-900">
                                    {member.firstName} {member.lastName}
                                  </p>
                                  {(member.roles.includes('admin') || member.roles.includes('Admin')) && (
                                    <Badge variant="default" className="bg-brand-100 text-brand-800">{t('common.admin')}</Badge>
                                  )}
                                  {!member.isActive && (
                                    <Badge variant="secondary" className="bg-gray-100 text-gray-600">{t('organization.inactif')}</Badge>
                                  )}
                                </div>
                                <p className="text-sm text-gray-500">{member.email}</p>
                                {member.jobTitle && (
                                  <p className="text-xs text-gray-400 mt-1">{member.jobTitle}</p>
                                )}
                              </div>
                            </div>
                            <div className="mt-2 flex items-center space-x-4 text-xs text-gray-500">
                              {member.lastLoginAt && (
                                <span>
                                  {t('organization.derniereConnexion', { toLocaleDateString: new Date(member.lastLoginAt).toLocaleDateString(getLocale()) })}
                                </span>
                              )}
                              <span>
                                {t('organization.membreDepuis', { toLocaleDateString: new Date(member.createdAt).toLocaleDateString(getLocale()) })}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center space-x-2">
                            {member.isActive && !member.roles.some((role) => role.toLowerCase() === 'admin') && (
                              <Button variant="outline" size="sm" onClick={() => handleMakeAdmin(member)}>
                                {t('organization.makeAdmin')}
                              </Button>
                            )}
                            {member.roles.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {member.roles.map((role: string) => (
                                  <Badge 
                                    key={role} 
                                    variant={role === 'Admin' || role === 'admin' ? 'default' : 'secondary'}
                                    className="text-xs"
                                  >
                                    {role === 'Admin' || role === 'admin' ? 'Admin' : role}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {activeTab === 'info' && isAdmin && organization && (
          <DeleteAccountSection target="organization" organizationName={organization.name} />
        )}
      </div>
    </div>
  );
}