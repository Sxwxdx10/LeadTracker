'use client';

import React, { useState } from 'react';
import { PlusIcon } from '@heroicons/react/24/outline';
import { Page } from '@/components/layout/Page';
import TasksList from './components/TasksList';
import { TaskFormModal } from '@/components/tasks/TaskFormModal';
import { DeleteConfirmationModal } from '@/components/ui/confirmation-modal';
import { SimpleToastContainer, useSimpleToast } from '@/components/ui/simple-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useTasks } from '@/hooks/useTasks';
import type { Task, CreateTaskDto } from '@/types/task';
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
  const [taskToDelete, setTaskToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Handler: Open create modal
  const handleOpenCreateModal = () => {
    setSelectedTask(null);
    setIsFormModalOpen(true);
  };

  // Handler: Open edit modal
  const handleOpenEditModal = (task: Task) => {
    setSelectedTask(task);
    setIsFormModalOpen(true);
  };

  // Handler: Close form modal
  const handleCloseFormModal = () => {
    setIsFormModalOpen(false);
    setSelectedTask(null);
  };

  // Handler: Submit form (create or edit). It rejects when nothing was saved, so that the form stays open.
  const handleSubmitForm = async (data: CreateTaskDto) => {
    const saved = await (selectedTask ? updateTask(selectedTask.id, data) : createTask(data));
    if (!saved) throw new Error('The task was not saved');
    toast.success(selectedTask ? t('common.tacheModifiee') : t('common.tacheCreee'));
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
