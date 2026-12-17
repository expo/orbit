import { InternalError } from 'common-types';

/** The alert title for an error: a known InternalError gets its own title, others the fallback. */
export function getErrorAlertTitle(error: unknown, fallback = 'Something went wrong'): string {
  if (!(error instanceof InternalError)) {
    return fallback;
  }
  switch (error.code) {
    case 'SIMULATOR_RUNTIME_NOT_AVAILABLE':
      return 'Simulator runtime not available';
    default:
      return fallback;
  }
}
