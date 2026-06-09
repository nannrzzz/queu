import type { ReactNode } from 'react';
import Spinner from './Spinner';

type DataStateProps = {
  isLoaded: boolean;
  isEmpty: boolean;
  loading?: ReactNode;
  empty: ReactNode;
  children: ReactNode;
};

export function DataState({ isLoaded, isEmpty, loading, empty, children }: DataStateProps) {
  const content = !isLoaded ? (loading ?? <Spinner size="md" />) : isEmpty ? empty : children;
  return <div className={`w-full ${!isLoaded ? 'flex justify-center' : ''}`.trim()}>{content}</div>;
}
