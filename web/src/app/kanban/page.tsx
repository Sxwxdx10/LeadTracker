import { redirect } from 'next/navigation';

/** The board is the first view of the leads page. The old address still works. */
export default function KanbanPage() {
  redirect('/leads');
}
