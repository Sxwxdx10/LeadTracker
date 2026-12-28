'use client';

import React, { useState } from 'react';
import { PlusIcon } from '@heroicons/react/24/outline';
import { Page } from '@/components/layout/Page';
import TasksList from './components/TasksList';
import TaskFormModal from './components/TaskFormModal';
import { DeleteConfirmationModal } from '@/components/ui/confirmation-modal';
import { SimpleToastContainer, useSimpleToast } from '@/components/ui/simple-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useTasks } from '@/hooks/useTasks';
import { Task, CreateTaskDto, UpdateTaskDto } from '@/types/task';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18nScreens';

export default function TasksPage() {
  const {
    tasks,
    loading,
    error,
    createTask,
    updateTask,
    deleteTask,
    completeTask,
    refreshTasks,
  } = useTasks({ autoLoad: true });

  const { user } = useAuth();
  const toast = useSimpleToast();

  // Modal states
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [taskToDelete, setTaskToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Handler: Open create modal
  const handleOpenCreateModal = () => {
    setSelectedTask(null);
    setModalMode('create');
    setIsFormModalOpen(true);
  };

  // Handler: Open edit modal
  const handleOpenEditModal = (task: Task) => {
    setSelectedTask(task);
    setModalMode('edit');
    setIsFormModalOpen(true);
  };

  // Handler: Close form modal
  const handleCloseFormModal = () => {
    setIsFormModalOpen(false);
    setSelectedTask(null);
  };

  // Handler: Submit form (create or edit)
  const handleSubmitForm = async (data: CreateTaskDto | UpdateTaskDto) => {
    try {
      if (modalMode === 'create') {
        const newTask = await createTask(data as CreateTaskDto);
        if (newTask) {
          toast.success(t('common.tacheCreee'), t('tasks.tacheEteCreeeSucces'));
          handleCloseFormModal();
        } else {
          toast.error(t('common.error'), t('tasks.impossibleCreerTache'));
        }
      } else if (modalMode === 'edit' && selectedTask) {
        const updatedTask = await updateTask(selectedTask.id, data as UpdateTaskDto);
        if (updatedTask) {
          toast.success(t('common.tacheModifiee'), t('tasks.tacheEteMiseJourSucces'));
          handleCloseFormModal();
        } else {
          toast.error(t('common.error'), t('tasks.impossibleModifierTache'));
        }
      }
    } catch (err) {
      console.error('Error submitting task form:', err);
      toast.error(t('common.error'), t('tasks.erreurSurvenueLorsEnregistrement'));
    }
  };

  // Handler: Open delete confirmation modal
  const handleOpenDeleteModal = (taskId: string) => {
    setTaskToDelete(taskId);
    setIsDeleteModalOpen(true);
  };

  // Handler: Confirm delete
  const handleConfirmDelete = async () => {
    if (!taskToDelete) return;

    setIsDeleting(true);
    try {
      const success = await deleteTask(taskToDelete);
      if (success) {
        toast.success(t('common.tacheSupprimee'), t('tasks.tacheEteSupprimeeSucces'));
        setIsDeleteModalOpen(false);
        setTaskToDelete(null);
      } else {
        toast.error(t('common.error'), t('tasks.impossibleSupprimerTache'));
      }
    } catch (err) {
      console.error('Error deleting task:', err);
      toast.error(t('common.error'), t('tasks.erreurSurvenueLorsSuppression'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Handler: Complete task
  const handleCompleteTask = async (taskId: string) => {
    try {
      const completedTask = await completeTask(taskId);
      if (completedTask) {
        toast.success(t('tasks.tacheTerminee'), t('tasks.tacheEteMarqueeCommeTerminee'));
      } else {
        toast.error(t('common.error'), t('tasks.impossibleTerminerTache'));
      }
    } catch (err) {
      console.error('Error completing task:', err);
      toast.error(t('common.error'), t('tasks.erreurSurvenue'));
    }
  };

  return (
    <Page
      title={t('common.taches')}
      actions={
        <Button onClick={handleOpenCreateModal}>
          <PlusIcon className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('common.nouvelleTache')}
        </Button>
      }
    >
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
          <Button type="button" size="sm" variant="outline" onClick={refreshTasks}>{t('app.reessayer')}</Button>
        </div>
      ) : (
        <TasksList
          tasks={tasks}
          loading={loading}
          currentUserId={user?.id}
          onEdit={handleOpenEditModal}
          onDelete={handleOpenDeleteModal}
          onComplete={handleCompleteTask}
        />
      )}

      {/* Task Form Modal */}
      <TaskFormModal
        isOpen={isFormModalOpen}
        onClose={handleCloseFormModal}
        onSubmit={handleSubmitForm}
        task={selectedTask}
        mode={modalMode}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setTaskToDelete(null);
        }}
        onConfirm={handleConfirmDelete}
        title={t('tasks.supprimerTache')}
        message={t('tasks.etesVouloirSupprimerTacheAction')}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        isLoading={isDeleting}
      />

      {/* Toast Container */}
      <SimpleToastContainer />
    </Page>
  );
}
