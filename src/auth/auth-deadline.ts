import { ApiError } from '../api/client';

/** A stalled native store or session validation must not lock the screen forever. */
export async function withAuthDeadline<T>(operation: () => Promise<T>, onTimeout: () => void, timeoutMs = 45000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        onTimeout();
        reject(new ApiError('Não foi possível confirmar sua sessão a tempo. Verifique a conexão e tente novamente.', 408, 'timeout'));
      }, timeoutMs);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}

export function isAuthRejection(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}
