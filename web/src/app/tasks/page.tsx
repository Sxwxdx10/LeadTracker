'use client';

import React, { useState } from 'react';
import { PlusIcon } from '@heroicons/react/24/outline';
import TasksDashboard from './components/TasksDashboard';
import TasksList from './components/TasksList';
import TaskFormModal from './components/TaskFormModal';
import { DeleteConfirmationModal } from '@/components/ui/confirmation-modal';
import { SimpleToastContainer, useSimpleToast } from '@/components/ui/simple-toast';
import { useTasks } from '@/hooks/useTasks';
import { Task, CreateTaskDto, UpdateTaskDto } from '@/types/task';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18nScreens';

export default function TasksPage() {
  const {
    tasks,
    stats,
    loading,
    error,
    createTask,
    updateTask,
    deleteTask,
    completeTask,
    refreshTasks,
  } = useTasks({ autoLoad: true });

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

  // Error handling
  if (error) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-gray-900">{t('tasks.gestionTaches')}</h1>
            <p className="mt-1 text-sm text-gray-600">
              {t('tasks.organisezSuivezTachesQuotidiennes')}
            </p>
          </div>
          <div className="bg-red-50 border border-red-200 rounded-lg p-6">
            <h3 className="text-lg font-medium text-red-800">{t('common.erreurChargement')}</h3>
            <p className="mt-2 text-red-700">{error}</p>
            <Button
              onClick={refreshTasks}
              variant="outline"
              className="mt-4"
            >
              {t('app.reessayer')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Page Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{t('tasks.gestionTaches')}</h1>
              <p className="mt-1 text-sm text-gray-600">
                {t('tasks.organisezSuivezTachesQuotidiennes')}
              </p>
            </div>
            <Button
              onClick={handleOpenCreateModal}
              className="flex items-center gap-2"
            >
              <PlusIcon className="h-4 w-4" />
              {t('common.nouvelleTache')}
            </Button>
          </div>
        </div>
        {/* Dashboard Stats */}
        <TasksDashboard stats={stats} loading={loading} />

        {/* Tasks List */}
        <div className="mt-8">
          <TasksList
            tasks={tasks}
            loading={loading}
            onEdit={handleOpenEditModal}
            onDelete={handleOpenDeleteModal}
            onComplete={handleCompleteTask}
          />
        </div>
      </div>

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
    </div>
  );
}
