import type { ComponentProps } from 'react';
import { CalendarView as CalendarScreen } from './calendar/CalendarView';
import { DataState } from './ui/DataState';
import Spinner from './ui/Spinner';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';

type CalendarViewProps = ComponentProps<typeof CalendarScreen>;

export function CalendarView(props: CalendarViewProps) {
  const meetingsLoaded = useMeetingStore((state) => state.isLoaded);
  const tasksLoaded = useTaskStore((state) => state.isLoaded);

  return (
    <DataState
      isLoaded={meetingsLoaded && tasksLoaded}
      isEmpty={false}
      loading={<Spinner className="py-16" label="Loading calendar" />}
      empty={null}
    >
      <CalendarScreen {...props} />
    </DataState>
  );
}
