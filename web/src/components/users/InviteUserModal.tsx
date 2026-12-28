import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, MoreFields, NativeSelect } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Textarea } from '@/components/ui/textarea';
import { t } from '@/lib/i18nScreens';
import type { InviteUserDto, Role } from '@/types/user';

interface InviteUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Rejects when the invitation was not sent: the form stays open and says why */
  onInvite: (data: InviteUserDto) => Promise<void>;
  roles: Role[];
}

const EMPTY = { firstName: '', lastName: '', email: '', jobTitle: '', message: '', role: 'User' };

function InviteForm({ onClose, onInvite, roles }: Omit<InviteUserModalProps, 'isOpen'>) {
  const [values, setValues] = useState(EMPTY);
  const [isChecked, setIsChecked] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [failure, setFailure] = useState('');

  const email = values.email.trim().toLowerCase();
  const missing = {
    firstName: !values.firstName.trim() && t('common.prenomRequis'),
    lastName: !values.lastName.trim() && t('common.nomRequis'),
    email: !email ? t('common.emailRequis') : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && t('users.formatEmailInvalide'),
  };
  const errorOf = (field: string) => (isChecked && missing[field as keyof typeof missing]) || undefined;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    if (Object.values(missing).some(Boolean)) return;
    setIsSending(true);
    setFailure('');
    try {
      await onInvite({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        email,
        role: values.role,
        ...(values.jobTitle.trim() && { jobTitle: values.jobTitle.trim() }),
        ...(values.message.trim() && { message: values.message.trim() }),
      });
      onClose();
    } catch (error) {
      setFailure((error instanceof Error && error.message) || t('common.erreurLorsInvitation'));
      setIsSending(false);
    }
  };

  const text = (name: 'firstName' | 'lastName' | 'email' | 'jobTitle', label: string, type = 'text', className = '') => (
    <Field id={name} label={label} error={errorOf(name)} className={className}>
      <Input id={name} type={type} value={values[name]} error={Boolean(errorOf(name))} disabled={isSending} onChange={(event) => setValues({ ...values, [name]: event.target.value })} />
    </Field>
  );

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        {text('firstName', t('common.prenom2'))}
        {text('lastName', t('common.nom'))}
        {text('email', t('common.email2'), 'email', 'col-span-2')}
        <Field id="role" label={t('users.role')} className="col-span-2">
          <NativeSelect id="role" value={values.role} disabled={isSending} onChange={(event) => setValues({ ...values, role: event.target.value })}>
            {roles.map(({ name, displayName }) => <option key={name} value={name}>{displayName}</option>)}
          </NativeSelect>
        </Field>
      </div>
      <MoreFields label={t('leads.plusDetails')}>
        {text('jobTitle', t('common.poste'))}
        <Field id="message" label={t('users.message')}>
          <Textarea id="message" rows={2} maxLength={500} value={values.message} disabled={isSending} onChange={(event) => setValues({ ...values, message: event.target.value })} />
        </Field>
      </MoreFields>
      {failure && <p role="alert" className="text-sm text-red-600">{failure}</p>}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onClose} disabled={isSending}>{t('common.cancel')}</Button>
        <Button type="submit" loading={isSending}>{t('common.envoyerInvitation')}</Button>
      </div>
    </form>
  );
}

export function InviteUserModal({ isOpen, onClose, ...props }: InviteUserModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('users.inviterUtilisateur')}>
      <InviteForm onClose={onClose} {...props} />
    </Modal>
  );
}
